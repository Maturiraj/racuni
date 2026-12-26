// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ server: vi.fn(), otp: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: path => { throw Object.assign(new Error('REDIRECT'), { path }) } }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.server }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { signInWithOtp: mocks.otp } }) }))

import LoginPage from '@/app/login/page'

const session = (user, role) => {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: role ? { role } : null }) }
  mocks.server.mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }) }, from: () => query })
}
const visit = async (params = {}) => {
  try { return { page: await LoginPage({ searchParams: Promise.resolve(params) }) } } catch (e) {
    if (e.message !== 'REDIRECT') throw e
    return { to: e.path }
  }
}
const prijava = path => '/prijava?redirect=' + encodeURIComponent(path)

beforeEach(() => { vi.clearAllMocks(); session(null) })
afterEach(cleanup)

describe('/login', () => {
  it.each(['/prijemni', '/medicinar/mef_zg__medicina', '/administracija-skola'])('učenika s %s šalje na /prijava uz povratak', async path => {
    expect((await visit({ redirect: path })).to).toBe(prijava(path))
  })
  it.each(['https://evil.hr', '//evil.hr', '/\\evil.hr', '/login', '/login?redirect=/login', '/prijava', ['/a', '/b'], ''])('nesiguran povratak %j vodi na početnu', async path => {
    expect((await visit({ redirect: path })).to).toBe(prijava('/dashboard'))
  })
  it('prijavljenog učenika ne zadržava na admin prijavi', async () => {
    session({ id: 'u1' }, 'user')
    expect((await visit()).to).toBe(prijava('/dashboard'))
    expect((await visit({ redirect: '/admin/ab' })).to).toBe(prijava('/dashboard'))
    session({ id: 'u1' })
    expect((await visit()).to).toBe(prijava('/dashboard'))
  })
  it('prijavljenog admina pušta dalje', async () => {
    session({ id: 'a1' }, 'admin')
    expect((await visit()).to).toBe('/admin-pragovi')
    expect((await visit({ redirect: '/admin/ab' })).to).toBe('/admin/ab')
  })
  it('admin dobiva poveznicu koja otvara sesiju, a novi račun ne nastaje', async () => {
    mocks.otp.mockResolvedValue({ error: null })
    render((await visit()).page)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'admin@test.hr' } })
    fireEvent.click(screen.getByRole('button'))
    const sent = await screen.findByText(/Ako račun postoji/)
    expect(mocks.otp).toHaveBeenCalledWith({
      email: 'admin@test.hr',
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?redirect=%2Fadmin-pragovi`, shouldCreateUser: false },
    })
    cleanup()
    mocks.otp.mockResolvedValue({ error: { code: 'otp_disabled', message: 'Signups not allowed for otp' } })
    render((await visit()).page)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x@test.hr' } })
    fireEvent.click(screen.getByRole('button'))
    expect((await screen.findByText(/Ako račun postoji/)).textContent).toBe(sent.textContent)
  })
})
