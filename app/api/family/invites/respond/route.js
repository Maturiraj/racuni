import { callFamilyRpc, familyJson, readBody } from '@/lib/family/api'

const TOKEN = /^[0-9a-f]{64}$/

// POST /api/family/invites/respond { token, decision: 'preview' | 'accept' | 'decline' }
export async function POST(request) {
  const { token, decision } = await readBody(request)
  if (typeof token !== 'string' || !TOKEN.test(token)) {
    return familyJson({ error: 'Poziv ne vrijedi, istekao je ili je već iskorišten.', code: 'FAMILY_INVITE_INVALID' }, 404)
  }
  if (decision === 'preview') return callFamilyRpc('preview_family_invite', { p_token: token })
  if (decision !== 'accept' && decision !== 'decline') {
    return familyJson({ error: 'Neispravna odluka.' }, 400)
  }
  return callFamilyRpc('respond_to_family_invite', { p_token: token, p_decision: decision })
}
