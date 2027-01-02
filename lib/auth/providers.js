// Društvene prijave. Prikazuju se samo provideri navedeni u
// NEXT_PUBLIC_AUTH_PROVIDERS (npr. "google,facebook,discord,azure"), da korisnik ne
// klikne na provider koji još nije uključen u Supabaseu. Default: samo Google.

export const SOCIAL_PROVIDERS = Object.freeze([
  { id: 'google', label: 'Google', phrase: 'Googleom' },
  { id: 'facebook', label: 'Facebook', phrase: 'Facebookom' },
  { id: 'discord', label: 'Discord', phrase: 'Discordom' },
  { id: 'azure', label: 'Microsoft', phrase: 'Microsoftom' },
])

export function enabledProviders(raw = process.env.NEXT_PUBLIC_AUTH_PROVIDERS) {
  const wanted = (raw || 'google').split(',').map(s => s.trim().toLowerCase())
  return SOCIAL_PROVIDERS.filter(p => wanted.includes(p.id))
}

// Microsoftov račun u Supabaseu zahtijeva izričitu dozvolu za e-poštu.
export function oauthOptions(provider, redirectTo) {
  return provider === 'azure' ? { redirectTo, scopes: 'email' } : { redirectTo }
}
