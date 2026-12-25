import { callFamilyRpc, readBody } from '@/lib/family/api'

// POST /api/account/role { role: 'student' | 'parent' }
export async function POST(request) {
  const { role } = await readBody(request)
  return callFamilyRpc('set_account_role', { p_role: String(role ?? '') })
}
