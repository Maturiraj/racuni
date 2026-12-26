import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AdminLogin from '@/components/auth/AdminLogin'
import { ADMIN_HOME, isAdminPath, memberLoginUrl, safeRedirect } from '@/lib/auth/redirects'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Admin prijava', robots: { index: false } }

// /login je prijava administratora. Stare poveznice iz aplikacije dovode ovamo i
// učenike, uvijek s ?redirect= na svoju stranicu: oni idu na /prijava.
export default async function LoginPage({ searchParams }) {
  const { redirect: raw } = await searchParams
  const destination = raw === undefined ? ADMIN_HOME : safeRedirect(raw)
  if (!isAdminPath(destination)) redirect(memberLoginUrl(destination))

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
    redirect(profile?.role === 'admin' ? destination : memberLoginUrl())
  }

  return <AdminLogin destination={destination} />
}
