import 'server-only'
import { getStripe } from '@/lib/stripe'

export const REAUTH_MAX_AGE_SEC = 10 * 60
const LOGIN_METHODS = new Set(['password', 'oauth', 'otp', 'magiclink'])

/**
 * Je li se korisnik nedavno stvarno prijavio. `amr` je dio potpisanog tokena i
 * osvježavanje sesije ga ne pomlađuje.
 */
export function recentlyAuthenticated(claims, now = Date.now()) {
  const amr = Array.isArray(claims?.amr) ? claims.amr : []
  const last = Math.max(0, ...amr.filter(a => LOGIN_METHODS.has(a?.method)).map(a => Number(a.timestamp) || 0))
  const age = now / 1000 - last
  return age <= REAUTH_MAX_AGE_SEC && age > -60
}

const LINK_WAIT_MS = 24 * 60 * 60 * 1000

/**
 * Povezivanje nove prijave izdaje svježu sesiju, a može ga napraviti i netko
 * tko je samo zatekao otvoren račun. Takva prijava zato ne potvrđuje identitet
 * prvih 24 sata. Prva prijava, nastala s računom, se ne računa.
 */
export function recentlyLinkedIdentity(user, now = Date.now()) {
  const created = new Date(user.created_at).getTime()
  return (user.identities || []).some(i => {
    const linked = new Date(i.created_at).getTime()
    return now - linked < LINK_WAIT_MS && !(linked - created < 60_000)
  })
}

const ENDED = new Set(['canceled', 'incomplete_expired'])

/** Hoće li Stripe za ovu pretplatu još pokušati nešto naplatiti. */
export function willRenew(sub) {
  if (ENDED.has(sub.status)) return false
  // Neplaćeni račun Stripe pokušava naplatiti i nakon otkazivanja.
  if (sub.status === 'past_due' || sub.status === 'unpaid') return true
  if (sub.cancel_at_period_end) return false
  const periodEnd = sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end
  return !(sub.cancel_at && periodEnd && sub.cancel_at <= periodEnd)
}

// Otvorena kupnja mogla bi se platiti i nakon brisanja, pa se prvo gasi.
async function expireOpenCheckouts(stripe, customer) {
  for await (const session of stripe.checkout.sessions.list({ customer, status: 'open', limit: 100 })) {
    try { await stripe.checkout.sessions.expire(session.id) } catch (error) {
      // Upravo plaćenu hvata provjera pretplata; samo još otvorena je prepreka.
      if ((await stripe.checkout.sessions.retrieve(session.id)).status === 'open') throw error
    }
  }
}

/**
 * Gasi otvorene kupnje i provjerava ima li korisnik pretplatu koja se obnavlja. Odluku donosi Stripe, jer naša
 * baza ne zna za otkazivanje na kraju razdoblja. Svaka nejasnoća baca grešku:
 * bez potvrde se račun ne briše.
 */
export async function hasRenewingSubscription(db, user) {
  const { data: rows, error } = await db
    .from('subscriptions').select('status, stripe_customer_id, stripe_subscription_id').eq('user_id', user.id)
  if (error) throw new Error(`subscriptions: ${error.message}`)

  const customers = new Set(rows.map(r => r.stripe_customer_id).filter(Boolean))
  const pending = new Map(rows.filter(r => r.stripe_subscription_id).map(r => [r.stripe_subscription_id, r.status]))
  // Bez ključa i bez Stripe zapisa naplate nikad nije bilo.
  if (!customers.size && !pending.size && !process.env.STRIPE_SECRET_KEY) return false

  const stripe = getStripe()
  // Kupnja čiji webhook još nije stigao nema redak u bazi.
  if (user.email) {
    for await (const c of stripe.customers.list({ email: user.email, limit: 100 })) {
      if (c.metadata?.user_id === user.id) customers.add(c.id)
    }
  }
  for (const customer of customers) {
    try {
      await expireOpenCheckouts(stripe, customer)
      for await (const sub of stripe.subscriptions.list({ customer, status: 'all', limit: 100 })) {
        pending.delete(sub.id)
        if (willRenew(sub)) return true
      }
    } catch (e) { if (e?.code !== 'resource_missing') throw e }
  }
  for (const [id, status] of pending) {
    try {
      if (willRenew(await stripe.subscriptions.retrieve(id))) return true
    } catch (e) {
      // Baza kaže da pretplata traje, a Stripe je ne poznaje: ne nagađaj.
      if (e?.code !== 'resource_missing' || ['active', 'trialing', 'past_due', 'incomplete'].includes(status)) throw e
    }
  }
  return false
}

/**
 * Briše račun. Baza sve radi u jednoj transakciji (migracija
 * 20261226000000_account_deletion), pa djelomičnog brisanja nema; nejasan može
 * biti samo odgovor.
 * @returns {Promise<'deleted'|'kept'|'unknown'>}
 */
export async function deleteAccount(db, userId) {
  const attempt = async fn => { try { return await fn() } catch (error) { return { error } } }
  const { error } = await attempt(() => db.auth.admin.deleteUser(userId))
  if (!error) return 'deleted'
  console.error('[account] brisanje:', error.message)

  const check = await attempt(() => db.auth.admin.getUserById(userId))
  if (check.data?.user) return 'kept'
  return check.error?.status === 404 ? 'deleted' : 'unknown'
}
