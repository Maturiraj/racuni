import { familyJson } from '@/lib/family/api'
import { DELETE_MAX_AGE_SEC, deleteAccount, fail, guardDeletion } from '@/lib/auth/accountDeletion'
import { codeReady, hashCode, isCode } from '@/lib/auth/deletionCode'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// POST /api/account/delete { user_id, confirm: true, code } — trajno briše račun iz sesije.
export async function POST(request) {
  const { response, supabase, db, user, body } = await guardDeletion(request, DELETE_MAX_AGE_SEC)
  if (response) return response
  if (!isCode(body.code)) return fail(400, 'CODE_WRONG', 'Upiši šesteroznamenkasti kod iz emaila. Ništa nije obrisano.')
  if (!codeReady()) return fail(503, 'CODE_UNAVAILABLE', 'Kod trenutačno nije moguće provjeriti. Ništa nije obrisano.')

  // Zadnja provjera prije brisanja: uspjeh troši kod.
  const { data: checked, error } = await db.rpc('use_account_deletion_code', { p_user_id: user.id, p_code_hash: hashCode(user.id, body.code) })
  if (error) {
    console.error('[account] provjera koda:', error.message)
    return fail(500, 'ERROR', 'Kod nije moguće provjeriti. Ništa nije obrisano.')
  }
  if (checked === 'wrong') return fail(403, 'CODE_WRONG', 'Kod nije točan. Ništa nije obrisano.')
  if (checked !== 'ok') return fail(403, 'CODE_INVALID', 'Kod je istekao ili više ne vrijedi. Zatraži novi. Ništa nije obrisano.')

  const outcome = await deleteAccount(db, user.id)
  if (outcome === 'kept') return fail(500, 'NOT_DELETED', 'Brisanje nije uspjelo i ništa nije obrisano. Zatraži novi kod i pokušaj ponovno.')
  if (outcome === 'unknown') {
    return fail(502, 'OUTCOME_UNKNOWN', 'Ne možemo potvrditi je li račun obrisan. Odjavi se i pokušaj se prijaviti: ako prijava ne uspije, račun je obrisan.')
  }

  // Račun više ne postoji; kvar pri čišćenju kolačića ne mijenja ishod.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  return familyJson({ data: { deleted: true } })
}
