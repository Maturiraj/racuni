import { callFamilyRpc, familyJson, readBody } from '@/lib/family/api'
import { sendFamilyInvite } from '@/lib/email/familyInvite'
import { INVITE_PREFIX } from '@/lib/auth/redirects'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/

// POST /api/family/invites { email? } — novi poziv; token se vraća samo u ovom
// odgovoru. Adresa služi samo za slanje: ne sprema se i ne ograničava tko može
// prihvatiti. Broj poziva po korisniku dnevno ograničava SQL.
export async function POST(request) {
  const { email } = await readBody(request)
  const to = typeof email === 'string' ? email.trim() : ''
  if (to && (to.length > 254 || !EMAIL.test(to))) return familyJson({ error: 'Neispravna email adresa.' }, 400)

  const response = await callFamilyRpc('create_family_invite')
  if (!to || !response.ok) return response

  const { data } = await response.json()
  // Ne gradi link iz Host headera; to je adresa koju šaljemo trećoj osobi.
  const base = process.env.NEXT_PUBLIC_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://maturiraj.hr'
  const emailed = await sendFamilyInvite({
    to, inviterName: data.inviter_name, role: data.role, url: `${base}${INVITE_PREFIX}${data.token}`,
  })
  return familyJson({ data: { ...data, emailed } })
}

// DELETE /api/family/invites?id=
export async function DELETE(request) {
  const id = new URL(request.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return familyJson({ error: 'Neispravan poziv.' }, 400)
  return callFamilyRpc('cancel_family_invite', { p_invite_id: id })
}
