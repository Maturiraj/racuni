// Zajednička pravila preusmjeravanja nakon prijave (klijent i server).

export const DEFAULT_HOME = '/dashboard'
export const PARENT_HOME = '/roditelji/pregled'
export const INVITE_PREFIX = '/obitelj/poziv/'

/** Dopušta samo relativne, same-origin putanje. */
export function safeRedirect(raw, fallback = DEFAULT_HOME) {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return fallback
  // Obrnuta kosa crta i kontrolni znakovi: preglednik ih normalizira u '//' .
  if (/[\\\u0000-\u001f]/.test(raw)) return fallback
  return raw
}

export function isInvitePath(path) {
  return typeof path === 'string' && path.startsWith(INVITE_PREFIX)
}

/** Ruta koja nakon prijave odlučuje kamo korisnik ide (uloga, poziv, redirect). */
export function continueUrl(redirect) {
  return `/auth/nastavi?redirect=${encodeURIComponent(safeRedirect(redirect))}`
}
