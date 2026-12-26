// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ familyFetch: vi.fn() }))
vi.mock('@/lib/family/client', () => ({ familyFetch: mocks.familyFetch }))

import RoleSettings from '@/components/obitelj/RoleSettings'

beforeEach(() => {
  vi.stubEnv('PARENT_PORTAL_ENABLED', 'true')
  vi.stubEnv('PARENT_LINKING_V2_ENABLED', 'true')
  vi.stubGlobal('confirm', () => true)
  mocks.familyFetch.mockReset()
})
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('uloga računa na /racun', () => {
  it('nepovezan račun može promijeniti ulogu', async () => {
    mocks.familyFetch.mockResolvedValueOnce({ role: 'student', members: [] }).mockResolvedValue('parent')
    render(<RoleSettings />)
    fireEvent.click(await screen.findByRole('button', { name: /Promijeni u: Roditelj/ }))
    expect(mocks.familyFetch).toHaveBeenLastCalledWith('/api/account/role', { method: 'POST', body: { role: 'parent' } })
  })

  it('povezan račun dobiva objašnjenje umjesto gumba', async () => {
    mocks.familyFetch.mockResolvedValue({ role: 'parent', members: [{ is_me: true }] })
    render(<RoleSettings />)
    expect(await screen.findByText(/dok si član obitelji/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('prikazuje grešku poslužitelja', async () => {
    mocks.familyFetch.mockResolvedValueOnce({ role: 'parent', members: [] })
      .mockRejectedValue(new Error('Ulogu ne možeš mijenjati dok si član obitelji.'))
    render(<RoleSettings />)
    fireEvent.click(await screen.findByRole('button'))
    expect((await screen.findByRole('alert')).textContent).toMatch(/član obitelji/)
  })

  it('s isključenim prekidačem ne prikazuje ništa i ne zove API', () => {
    vi.stubEnv('PARENT_LINKING_V2_ENABLED', 'false')
    const { container } = render(<RoleSettings />)
    expect(container.textContent).toBe('')
    expect(mocks.familyFetch).not.toHaveBeenCalled()
  })
})
