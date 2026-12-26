import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ server: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.server }))
vi.mock('@/lib/email/familyInvite', () => ({ sendFamilyInvite: vi.fn() }))

import { GET as nastavi } from '@/app/auth/nastavi/route'
import { GET as callback } from '@/app/auth/callback/route'

const env = (url, old) => { vi.stubEnv('NEXT_PUBLIC_URL', url); vi.stubEnv('NEXT_PUBLIC_APP_URL', old) }
beforeEach(() => mocks.server.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: null } }) } }))
afterEach(() => vi.unstubAllEnvs())

const base = async (route, path) => new URL((await route(new Request('http://interno:3000' + path))).headers.get('location')).origin

describe('adresa nakon prijave', () => {
  it.each([['nastavi', nastavi, '/auth/nastavi'], ['callback', callback, '/auth/callback']])('%s koristi istu varijablu kao slanje emaila', async (_, route, path) => {
    env('https://glavna.hr/', 'https://stara.hr')
    expect(await base(route, path)).toBe('https://glavna.hr')
    env('', 'https://stara.hr')
    expect(await base(route, path)).toBe('https://stara.hr')
    env('', '')
    expect(await base(route, path)).toBe('http://interno:3000')
  })

  it.each(['app/prijava/page.js', 'app/zaboravljena-lozinka/page.js', 'app/api/family/invites/route.js'])('%s ne čita varijable izravno', file => {
    const source = readFileSync(file, 'utf8')
    expect(source).toContain('appUrl(')
    expect(source).not.toMatch(/process\.env\.NEXT_PUBLIC_(APP_)?URL/)
  })
})
