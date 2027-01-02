import { callFamilyRpc, familyJson } from '@/lib/family/api'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// GET /api/family/links — roditelji koji imaju uvid u moj napredak.
export async function GET() {
  return callFamilyRpc('get_my_parent_links')
}

// DELETE /api/family/links?id= — učenik povlači pristanak.
export async function DELETE(request) {
  const id = new URL(request.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return familyJson({ error: 'Neispravna veza.' }, 400)
  return callFamilyRpc('leave_parent_link', { p_link_id: id })
}
