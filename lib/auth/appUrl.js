/**
 * Kanonska adresa aplikacije bez završne kose crte. NEXT_PUBLIC_URL je glavna
 * varijabla; NEXT_PUBLIC_APP_URL je stariji naziv iste vrijednosti. Pristup
 * varijablama je doslovan jer ih Next samo tako ugrađuje u klijentski kod.
 */
export function appUrl(fallback = 'https://maturiraj.hr') {
  return (process.env.NEXT_PUBLIC_URL || process.env.NEXT_PUBLIC_APP_URL || fallback).replace(/\/+$/, '')
}
