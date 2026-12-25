import { isParentLinkingV2Enabled } from '@/lib/config/featureFlags'
import { DEFAULT_HOME, PARENT_HOME, isInvitePath, safeRedirect } from '@/lib/auth/redirects'

const ROLES = new Set(['student', 'parent'])

/**
 * Odredište nakon prijave bilo kojom metodom. Uloga je ovdje samo odabir sučelja,
 * nikad ovlast: admin se čita isključivo iz profiles.role, a uvid u podatke
 * djeteta provodi RLS.
 *
 * @param {{ supabase: object, user: object, redirect?: string|null, requestedRole?: string|null }} input
 */
export async function resolvePostLoginPath({ supabase, user, redirect, requestedRole }) {
  const target = safeRedirect(redirect)
  // Ekran poziva sam postavlja ulogu prihvaćanjem, pa se ovdje ne pita.
  if (!isParentLinkingV2Enabled() || isInvitePath(target)) return target

  const { data, error } = await supabase
    .from('account_roles').select('role').eq('user_id', user.id).maybeSingle()
  // Greška sheme ili mreže ne smije zaključati korisnika izvan aplikacije.
  if (error) {
    console.error('[auth] account_roles:', error.message)
    return target
  }

  let role = data?.role
  if (!role) {
    const candidate = requestedRole ?? user.user_metadata?.role
    if (ROLES.has(candidate)) {
      const { error: roleError } = await supabase.rpc('set_account_role', { p_role: candidate })
      if (!roleError) role = candidate
    }
    if (!role) return `/odabir-uloge?redirect=${encodeURIComponent(target)}`
  }

  return role === 'parent' && target === DEFAULT_HOME ? PARENT_HOME : target
}
