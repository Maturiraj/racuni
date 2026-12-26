import { familyJson } from '@/lib/family/api'
import { REAUTH_MAX_AGE_SEC, fail, guardDeletion } from '@/lib/auth/accountDeletion'
import { codeReady, hashCode, newCode, sendDeletionCode } from '@/lib/auth/deletionCode'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// POST /api/account/delete/kod { user_id, confirm: true } — šalje jednokratni kod na email računa.
export async function POST(request) {
  const { response, db, user } = await guardDeletion(request, REAUTH_MAX_AGE_SEC)
  if (response) return response
  if (!user.email || !codeReady()) {
    return fail(503, 'CODE_UNAVAILABLE', 'Kod trenutačno nije moguće poslati. Ništa nije obrisano.')
  }

  const code = newCode()
  const { data: status, error } = await db.rpc('issue_account_deletion_code', { p_user_id: user.id, p_code_hash: hashCode(user.id, code) })
  if (error) {
    console.error('[account] kod:', error.message)
    return fail(500, 'ERROR', 'Kod nije moguće izdati. Pokušaj ponovno.')
  }
  if (status === 'email_changed') {
    return fail(403, 'EMAIL_CHANGED', 'Email računa promijenjen je u zadnja 24 sata. Radi sigurnosti brisanje je moguće tek nakon toga. Ništa nije obrisano.')
  }
  if (status !== 'send') return fail(429, 'CODE_LIMITED', 'Kod je već poslan. Novi možeš zatražiti nakon minute, najviše pet puta dnevno.')
  if (!await sendDeletionCode(user.email, code)) {
    return fail(502, 'CODE_NOT_SENT', 'Slanje koda nije potvrđeno. Provjeri email ili zatraži novi kod za minutu.')
  }
  return familyJson({ data: { sent: true } })
}
