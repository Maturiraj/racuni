// Društvene prijave. Prikazuju se samo provideri navedeni u
// NEXT_PUBLIC_AUTH_PROVIDERS (npr. "google,facebook,discord"), da korisnik ne
// klikne na provider koji još nije uključen u Supabaseu. Default: samo Google.

export const SOCIAL_PROVIDERS = Object.freeze([
  { id: 'google', label: 'Google', phrase: 'Googleom' },
  { id: 'facebook', label: 'Facebook', phrase: 'Facebookom' },
  { id: 'discord', label: 'Discord', phrase: 'Discordom' },
])

export function enabledProviders(raw = process.env.NEXT_PUBLIC_AUTH_PROVIDERS) {
  const wanted = (raw || 'google').split(',').map(s => s.trim().toLowerCase())
  return SOCIAL_PROVIDERS.filter(p => wanted.includes(p.id))
}
