import 'server-only'
import { getStripe } from '@/lib/stripe'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { familyJson, readBody } from '@/lib/family/api'

export const REAUTH_MAX_AGE_SEC = 10 * 60
// Kod vrijedi 10 minuta, pa prijava pri samom brisanju smije biti toliko starija.
export const DELETE_MAX_AGE_SEC = 2 * REAUTH_MAX_AGE_SEC
const LOGIN_METHODS = new Set(['password', 'oauth', 'otp', 'magiclink'])

/**
 * Je li se korisnik nedavno stvarno prijavio. `amr` je dio potpisanog tokena i
 * osvježavanje sesije ga ne pomlađuje.
 */
export function recentlyAuthenticated(claims, now = Date.now(), maxAgeSec = REAUTH_MAX_AGE_SEC) {
  const amr = Array.isArray(claims?.amr) ? claims.amr : []
  const last = Math.max(0, ...amr.filter(a => LOGIN_METHODS.has(a?.method)).map(a => Number(a.timestamp) || 0))
  const age = now / 1000 - last
  return age <= maxAgeSec && age > -60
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
      if (e?.code !== 'resource_missing' || ['active', 'trialing', 'past_due', 'incomplete', 'held'].includes(status)) throw e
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

export const fail = (status, code, error) => familyJson({ error, code }, status)

/**
 * Zajedničke provjere za slanje koda i za brisanje.
 * @returns {Promise<{ response: Response } | { supabase: object, db: object, user: object, body: object }>}
 */
export async function guardDeletion(request, maxAgeSec) {
  const no = (...args) => ({ response: fail(...args) })
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return no(403, 'FORBIDDEN', 'Zahtjev nije dopušten.')

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return no(401, 'UNAUTHENTICATED', 'Nisi prijavljen.')

  const body = await readBody(request)
  if (body.confirm !== true) return no(400, 'NOT_CONFIRMED', 'Potvrdi da želiš trajno obrisati račun.')
  // Da se ne obriše drugi račun na koji se korisnik u međuvremenu prijavio.
  if (body.user_id !== user.id) return no(409, 'ACCOUNT_MISMATCH', 'Trenutačno je prijavljen drugi račun. Ništa nije obrisano.')

  const { data: verified } = await supabase.auth.getClaims()
  if (verified?.claims?.sub !== user.id || !recentlyAuthenticated(verified.claims, Date.now(), maxAgeSec)) {
    return no(403, 'REAUTH_REQUIRED', 'Ponovno potvrdi identitet. Ništa nije obrisano.')
  }
  if (recentlyLinkedIdentity(user)) {
    return no(403, 'LINK_TOO_RECENT', 'Uz račun je u zadnja 24 sata povezana nova prijava. Radi sigurnosti brisanje je moguće tek nakon toga. Ništa nije obrisano.')
  }

  try {
    const db = createAdminClient()
    if (await hasRenewingSubscription(db, user)) {
      return no(409, 'SUBSCRIPTION_ACTIVE', 'Imaš pretplatu koja se i dalje naplaćuje ili ima neplaćen račun. Najprije je otkaži, zatim obriši račun. Ništa nije obrisano.')
    }
    return { supabase, db, user, body }
  } catch (error) {
    console.error('[account] provjera pretplate:', error.message)
    return no(503, 'BILLING_UNKNOWN', 'Ne možemo provjeriti stanje pretplate, pa ništa nije obrisano. Pokušaj ponovno kasnije.')
  }
}
