// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ user: { id: 'u1' }, rpc: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: mocks.user } }) }, rpc: mocks.rpc }),
}))

import FamilyManager from '@/components/obitelj/FamilyManager'
import { DELETE, GET } from '@/app/api/family/links/route'

const ID = '10000000-0000-4000-8000-000000000001'
const family = { role: 'student', invites: [], members: [{ user_id: 'u1', role: 'student', is_me: true, name: 'Ana' }] }
let links, calls, fail, invites, stale
beforeEach(() => {
  links = [{ id: ID, name: 'Mama', linked_at: '2026-12-01T10:00:00Z' }, { id: ID.replace(/1$/, '2'), name: 'Tata', linked_at: '2026-12-02T10:00:00Z' }]
  calls = []
  fail = null
  invites = []
  stale = false
  vi.stubGlobal('confirm', vi.fn(() => true))
  vi.stubGlobal('fetch', vi.fn(async (url, init = {}) => {
    calls.push(`${init.method} ${url}`)
    if (fail && calls.at(-1).startsWith(fail)) return Response.json({ error: 'Kvar.' }, { status: 500 })
    if (url === '/api/family/invites') {
      invites = [{ id: 'p', role: 'parent', expires_at: '2027-01-01' }]
      return Response.json({ data: { id: 'p', token: 't' } })
    }
    if (!url.startsWith('/api/family/links')) return Response.json({ data: { ...family, invites } })
    if (init.method === 'DELETE' && stale) return Response.json({ data: false })
    if (init.method === 'DELETE') { links = links.filter(l => !url.endsWith(l.id)); invites = []; return Response.json({ data: true }) }
    return Response.json({ data: links })
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })
const button = name => screen.findByRole('button', { name: `Ukini uvid: ${name}` })

describe('uvid roditelja na /obitelj', () => {
  it('učenik ukida uvid jednom roditelju, uz potvrdu', async () => {
    render(<FamilyManager />)
    window.confirm.mockReturnValueOnce(false)
    fireEvent.click(await button('Mama'))
    expect(calls.some(c => c.startsWith('DELETE'))).toBe(false)
    fireEvent.click(await button('Mama'))
    expect((await screen.findByRole('status')).textContent).toBe('Uvid je ukinut: Mama.')
    expect(calls).toContain(`DELETE /api/family/links?id=${ID}`)
    expect(screen.queryByRole('button', { name: 'Ukini uvid: Mama' })).toBeNull()
    await button('Tata')
  })
  it('ukidanje uvida miče s ekrana pozive koje je baza obrisala', async () => {
    const onChange = vi.fn()
    render(<FamilyManager onChange={onChange} />)
    await button('Mama')
    fireEvent.click(screen.getByRole('button', { name: 'Izradi link za roditelja' }))
    await screen.findByLabelText('Link poziva')
    await screen.findByRole('button', { name: 'Opozovi' })
    onChange.mockClear()
    fireEvent.click(await button('Mama'))
    await waitFor(() => expect(screen.queryByLabelText('Link poziva')).toBeNull())
    await screen.findByText('Ana (ti)')
    expect(screen.queryByRole('button', { name: 'Opozovi' })).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Uvid je ukinut: Mama.')
    expect(onChange).toHaveBeenCalledTimes(1)
  })
  it('neuspjeh ne prikazuje kao ukinut uvid', async () => {
    fail = 'DELETE /api/family/links'
    render(<FamilyManager />)
    fireEvent.click(await button('Mama'))
    expect((await screen.findByRole('alert')).textContent).toBe('Kvar.')
    expect(screen.queryByRole('status')).toBeNull()
    await button('Mama')
  })
  it('zastarjeli popis osvježi, a uvid ne proglasi ukinutim', async () => {
    render(<FamilyManager />)
    await button('Mama')
    links = [{ ...links[0], id: ID.replace(/1$/, '9') }]
    stale = true
    fireEvent.click(await button('Mama'))
    expect((await screen.findByRole('alert')).textContent).toMatch(/promijenio/)
    expect(screen.queryByRole('status')).toBeNull()
    stale = false
    fireEvent.click(await button('Mama'))
    await screen.findByRole('status')
    expect(calls).toContain(`DELETE /api/family/links?id=${ID.replace(/1$/, '9')}`)
  })
  it('bez veza se ne prikazuje, a nedostupan popis javlja', async () => {
    links = []
    render(<FamilyManager />)
    await screen.findByText('Ana (ti)')
    await waitFor(() => expect(calls).toContain('GET /api/family/links'))
    expect(screen.queryByText('Tko vidi moj napredak')).toBeNull()
    cleanup()
    fail = 'GET /api/family/links'
    render(<FamilyManager />)
    expect((await screen.findByRole('alert')).textContent).toMatch(/nije dostupan/)
  })
  it('izlazak iz obitelji osvježava popis', async () => {
    render(<FamilyManager />)
    await button('Mama')
    links = []
    fireEvent.click(screen.getByRole('button', { name: 'Napusti' }))
    await waitFor(() => expect(screen.queryByText('Tko vidi moj napredak')).toBeNull())
  })
})

describe('ruta /api/family/links', () => {
  const del = id => DELETE(new Request('https://test.hr/api/family/links?id=' + id))
  it('poziva funkcije baze samo uz uključen prekidač, prijavu i ispravan id', async () => {
    expect((await GET()).status).toBe(503)
    vi.stubEnv('PARENT_PORTAL_ENABLED', 'true')
    vi.stubEnv('PARENT_LINKING_V2_ENABLED', 'true')
    expect((await del('x')).status).toBe(400)
    mocks.user = null
    expect((await del(ID)).status).toBe(401)
    expect(mocks.rpc).not.toHaveBeenCalled()
    mocks.user = { id: 'u1' }
    mocks.rpc.mockResolvedValue({ data: true, error: null })
    expect(await (await del(ID)).json()).toEqual({ data: true })
    await GET()
    expect(mocks.rpc.mock.calls).toEqual([['leave_parent_link', { p_link_id: ID }], ['get_my_parent_links', undefined]])
  })
})
