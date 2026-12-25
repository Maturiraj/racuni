import { callFamilyRpc, familyJson } from '@/lib/family/api'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// GET /api/family — uloga, članovi i moji aktivni pozivi.
export async function GET() {
  return callFamilyRpc('get_my_family')
}

// DELETE /api/family?user_id= — napusti obitelj ili (roditelj) ukloni studenta.
export async function DELETE(request) {
  const id = new URL(request.url).searchParams.get('user_id') || ''
  if (!UUID.test(id)) return familyJson({ error: 'Neispravan član.' }, 400)
  return callFamilyRpc('remove_family_member', { p_user_id: id })
}
