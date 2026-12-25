import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isParentLinkingV2Enabled } from '@/lib/config/featureFlags'

const NO_STORE = { 'Cache-Control': 'no-store' }

// Kodovi koje baca SQL (supabase/migrations/20261225000000_family_accounts.sql).
const ERRORS = {
  FAMILY_INVITE_INVALID: [404, 'Poziv ne vrijedi, istekao je ili je već iskorišten.'],
  FAMILY_ROLE_MISMATCH: [409, 'Poziv je namijenjen drugoj ulozi. Prijavi se odgovarajućim računom ili promijeni ulogu.'],
  FAMILY_ALREADY_MEMBER: [409, 'Već pripadaš jednoj obitelji. Prvo je napusti pa ponovno otvori poziv.'],
  FAMILY_FULL: [409, 'Obitelj je popunjena.'],
  FAMILY_TOO_MANY_INVITES: [429, 'Previše aktivnih poziva. Opozovi neki pa pokušaj ponovno.'],
  FAMILY_ROLE_LOCKED: [409, 'Ulogu ne možeš mijenjati dok si član obitelji.'],
  FAMILY_ROLE_REQUIRED: [409, 'Prvo odaberi ulogu.'],
  FAMILY_ROLE_INVALID: [400, 'Neispravna uloga.'],
  FAMILY_FORBIDDEN: [403, 'Nemaš dozvolu za ovu radnju.'],
}

export function familyJson(body, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE })
}

export async function readBody(request) {
  const body = await request.json().catch(() => null)
  return body && typeof body === 'object' && !Array.isArray(body) ? body : {}
}

/** Flag → prijava → RPC. Autorizaciju provodi SQL preko auth.uid(). */
export async function callFamilyRpc(name, args) {
  if (!isParentLinkingV2Enabled()) {
    return familyJson({ error: 'Obiteljski račun je privremeno nedostupan.', code: 'FEATURE_DISABLED' }, 503)
  }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return familyJson({ error: 'Nisi prijavljen.', code: 'UNAUTHENTICATED' }, 401)

  const { data, error } = await supabase.rpc(name, args)
  if (error) {
    const known = ERRORS[error.message]
    if (known) return familyJson({ error: known[1], code: error.message }, known[0])
    console.error(`[family] ${name}:`, error.message)
    return familyJson({ error: 'Greška. Pokušaj ponovno.' }, 500)
  }
  return familyJson({ data })
}
