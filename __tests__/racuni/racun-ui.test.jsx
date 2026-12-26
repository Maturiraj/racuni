// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ params: '', auth: {} }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(mocks.params) }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: mocks.auth }) }))

import LinkedLogins from '@/components/obitelj/LinkedLogins'

const user = { id: 'u1', email: 'ana@x.hr', identities: [{ provider: 'google', identity_data: { email: 'ana@gmail.test' } }] }
let reply, calls
beforeEach(() => {
  mocks.params = ''
  Object.assign(mocks.auth, {
    getUser: vi.fn().mockResolvedValue({ data: { user } }),
    signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
    signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
  })
  calls = []
  reply = url => Response.json({ data: url.endsWith('/kod') ? { sent: true } : { deleted: true } })
  vi.stubGlobal('fetch', vi.fn(async (url, init) => { calls.push([url, init?.body && JSON.parse(init.body)]); return reply(url) }))
  window.localStorage.setItem('napredak', '1')
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const click = async name => fireEvent.click(await screen.findByRole('button', { name }))
const submit = () => screen.getByRole('button', { name: /^(Pošalji kod|Trajno obriši račun)$/ })
const KOD = '/api/account/delete/kod', BRISI = '/api/account/delete'
const enterCode = async (code = '123456') => {
  fireEvent.change(await screen.findByLabelText(/Upiši kod/), { target: { value: code } })
  fireEvent.click(submit())
}
const afterCode = answer => url => (url === KOD ? Response.json({ data: { sent: true } }) : answer())
const open = async () => { render(<LinkedLogins />); await click('Obriši račun…') }
const fill = () => {
  fireEvent.click(screen.getByRole('checkbox'))
  const field = screen.queryByLabelText(/upiši lozinku/)
  if (field) fireEvent.change(field, { target: { value: 'lozinka' } })
}

describe('brisanje na /racun', () => {
  it('traži potvrdu, lozinku i kod, briše, odjavljuje i čisti uređaj', async () => {
    await open()
    expect(submit().disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(submit().disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox'))
    fill()
    fireEvent.click(submit())
    await screen.findByLabelText(/Upiši kod/)
    expect(calls).toEqual([[KOD, { user_id: 'u1', confirm: true }]])
    expect(submit().disabled).toBe(true)
    await enterCode()
    await screen.findByText('Račun je obrisan')
    expect(mocks.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'ana@x.hr', password: 'lozinka' })
    expect(calls[1]).toEqual([BRISI, { user_id: 'u1', confirm: true, code: '123456' }])
    expect(mocks.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(window.localStorage.getItem('napredak')).toBeNull()
  })
  it('pogrešna lozinka ne šalje brisanje', async () => {
    mocks.auth.signInWithPassword.mockResolvedValue({ error: { code: 'invalid_credentials' } })
    await open(); fill(); fireEvent.click(submit())
    expect((await screen.findByRole('alert')).textContent).toContain('Pogrešna lozinka')
    expect(calls).toEqual([])
  })
  it('aktivna pretplata daje uputu za otkazivanje, a podaci ostaju', async () => {
    reply = () => Response.json({ error: 'Najprije je otkaži.', code: 'SUBSCRIPTION_ACTIVE' }, { status: 409 })
    await open(); fill(); fireEvent.click(submit())
    expect((await screen.findByRole('link', { name: 'Otkaži pretplatu' })).getAttribute('href')).toBe('/pro')
    expect(window.localStorage.getItem('napredak')).toBe('1')
    expect(mocks.auth.signOut).not.toHaveBeenCalled()
  })
  it('bez odgovora ne tvrdi ni uspjeh ni neuspjeh', async () => {
    reply = afterCode(() => { throw new TypeError('network') })
    await open(); fill(); fireEvent.click(submit()); await enterCode()
    expect((await screen.findByRole('alert')).textContent).toContain('ne znamo je li račun obrisan')
  })
  it('pogrešan kod traži ponovni upis, a potrošen novi kod', async () => {
    let code = 'CODE_WRONG'
    reply = afterCode(() => Response.json({ error: 'Kod nije točan.', code }, { status: 403 }))
    await open(); fill(); fireEvent.click(submit()); await enterCode()
    expect((await screen.findByRole('alert')).textContent).toContain('Kod nije točan')
    expect(screen.getByLabelText(/Upiši kod/).value).toBe('')
    code = 'CODE_INVALID'
    await enterCode('123 456')
    expect(calls.at(-1)[1].code).toBe('123456')
    await screen.findByRole('button', { name: 'Pošalji kod' })
    expect(mocks.auth.signOut).not.toHaveBeenCalled()
  })
  it('potvrda Googleom vraća na zadnji korak istog računa', async () => {
    await open()
    await click('Nemam lozinku, potvrdi Googleom')
    const { options } = mocks.auth.signInWithOAuth.mock.calls[0][0]
    expect(new URL(options.redirectTo).searchParams.get('redirect')).toBe('/racun?brisanje=u1')
    cleanup()

    mocks.params = 'brisanje=u1'
    render(<LinkedLogins />)
    await screen.findByText(/Identitet je potvrđen/)
    expect(submit().disabled).toBe(true)
    reply = () => Response.json({ error: 'Ponovno potvrdi identitet.', code: 'REAUTH_REQUIRED' }, { status: 403 })
    fill(); fireEvent.click(submit())
    await screen.findByLabelText(/upiši lozinku/)
    cleanup()

    mocks.params = 'brisanje=drugi'
    render(<LinkedLogins />)
    expect((await screen.findByRole('alert')).textContent).toContain('drugim računom')
    expect(screen.queryByText(/Identitet je potvrđen/)).toBeNull()
  })
})

describe('preuzimanje podataka', () => {
  it('sprema potpun izvoz, a prekinut odbija', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
    reply = () => new Response('{"podaci":{"a":[')
    render(<LinkedLogins />)
    await click('Preuzmi moje podatke')
    expect((await screen.findByRole('alert')).textContent).toContain('nije uspjelo')
    expect(create).not.toHaveBeenCalled()
    reply = () => new Response('{"podaci":{}}')
    await click('Preuzmi moje podatke')
    await waitFor(() => expect(create).toHaveBeenCalledOnce())
    await screen.findByText('Preuzimanje je pokrenuto.')
  })
})
