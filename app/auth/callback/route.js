// app/auth/callback/route.js
// Ovaj endpoint obrađuje OAuth redirect i magic link potvrde

import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { resolvePostLoginPath } from '@/lib/auth/postLogin'
import { safeRedirect } from '@/lib/auth/redirects'

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url)
  const code     = searchParams.get('code')
  // Sigurnost: samo relativne, same-origin putanje (spriječi open redirect)
  const redirect = safeRedirect(searchParams.get('redirect'))
  // Uloga odabrana na registraciji prije OAutha; vrijedi samo ako račun ulogu još nema.
  const requestedRole = searchParams.get('uloga')

  // Sigurnost: ne gradi odredište iz spoofabilnog `x-forwarded-host` headera.
  // U produkciji koristi konfiguriranu kanonsku domenu; lokalno request origin.
  const base = process.env.NODE_ENV === 'development' ? origin : (process.env.NEXT_PUBLIC_URL || origin)

  if (code) {
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll() { return cookieStore.getAll() },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          },
        },
      }
    )

    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error && data?.user) {
      const path = await resolvePostLoginPath({ supabase, user: data.user, redirect, requestedRole })
      return NextResponse.redirect(`${base}${path}`)
    }
  }

  // Neuspjelo povezivanje ili potvrda identiteta: korisnik je i dalje prijavljen.
  if (redirect === '/racun' || redirect.startsWith('/racun?')) {
    const code = encodeURIComponent(searchParams.get('error_code') || 'link_failed')
    return NextResponse.redirect(`${base}/racun?error=${code}`)
  }

  // Greška — na login s porukom
  return NextResponse.redirect(`${base}/prijava?error=auth_callback_failed&redirect=${encodeURIComponent(redirect)}`)
}
