import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { resolvePostLoginPath } from '@/lib/auth/postLogin'
import { appUrl } from '@/lib/auth/appUrl'
import { safeRedirect } from '@/lib/auth/redirects'

export const dynamic = 'force-dynamic'

// GET /auth/nastavi?redirect= — jedinstveni nastavak nakon prijave lozinkom.
export async function GET(request) {
  const { searchParams, origin } = new URL(request.url)
  const redirect = safeRedirect(searchParams.get('redirect'))
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const path = user
    ? await resolvePostLoginPath({ supabase, user, redirect })
    : `/prijava?redirect=${encodeURIComponent(redirect)}`
  const base = process.env.NODE_ENV === 'development' ? origin : appUrl(origin)
  return NextResponse.redirect(`${base}${path}`)
}
