import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { familyJson, readBody } from '@/lib/family/api'
import { deleteAccount, hasRenewingSubscription, recentlyAuthenticated, recentlyLinkedIdentity } from '@/lib/auth/accountDeletion'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const fail = (status, code, error) => familyJson({ error, code }, status)

// POST /api/account/delete { user_id, confirm: true } — trajno briše račun iz sesije.
// user_id služi samo da se ne obriše drugi račun na koji se korisnik u međuvremenu prijavio.
export async function POST(request) {
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return fail(403, 'FORBIDDEN', 'Zahtjev nije dopušten.')

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return fail(401, 'UNAUTHENTICATED', 'Nisi prijavljen.')

  const body = await readBody(request)
  if (body.confirm !== true) return fail(400, 'NOT_CONFIRMED', 'Potvrdi da želiš trajno obrisati račun.')
  if (body.user_id !== user.id) {
    return fail(409, 'ACCOUNT_MISMATCH', 'Trenutačno je prijavljen drugi račun. Ništa nije obrisano.')
  }

  const { data: verified } = await supabase.auth.getClaims()
  if (verified?.claims?.sub !== user.id || !recentlyAuthenticated(verified.claims)) {
    return fail(403, 'REAUTH_REQUIRED', 'Ponovno potvrdi identitet. Ništa nije obrisano.')
  }

  if (recentlyLinkedIdentity(user)) {
    return fail(403, 'LINK_TOO_RECENT', 'Uz račun je u zadnja 24 sata povezana nova prijava. Radi sigurnosti brisanje je moguće tek nakon toga. Ništa nije obrisano.')
  }

  let db
  try {
    db = createAdminClient()
    if (await hasRenewingSubscription(db, user)) {
      return fail(409, 'SUBSCRIPTION_ACTIVE', 'Imaš pretplatu koja se i dalje naplaćuje ili ima neplaćen račun. Najprije je otkaži, zatim obriši račun. Ništa nije obrisano.')
    }
  } catch (error) {
    console.error('[account] provjera pretplate:', error.message)
    return fail(503, 'BILLING_UNKNOWN', 'Ne možemo provjeriti stanje pretplate, pa ništa nije obrisano. Pokušaj ponovno kasnije.')
  }

  const outcome = await deleteAccount(db, user.id)
  if (outcome === 'kept') return fail(500, 'NOT_DELETED', 'Brisanje nije uspjelo i ništa nije obrisano. Pokušaj ponovno.')
  if (outcome === 'unknown') {
    return fail(502, 'OUTCOME_UNKNOWN', 'Ne možemo potvrditi je li račun obrisan. Odjavi se i pokušaj se prijaviti: ako prijava ne uspije, račun je obrisan.')
  }

  // Račun više ne postoji; kvar pri čišćenju kolačića ne mijenja ishod.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  return familyJson({ data: { deleted: true } })
}
