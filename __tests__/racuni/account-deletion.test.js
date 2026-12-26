import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ server: vi.fn(), admin: vi.fn(), stripe: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.server }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.admin }))
vi.mock('@/lib/stripe', () => ({ getStripe: mocks.stripe }))

import { POST } from '@/app/api/account/delete/route'
import { GET as callback } from '@/app/auth/callback/route'
import { recentlyAuthenticated, recentlyLinkedIdentity, willRenew } from '@/lib/auth/accountDeletion'

const ID = '00000000-0000-4000-8000-000000000001'
const user = { id: ID, email: 'ana@x.hr' }
const now = () => Math.floor(Date.now() / 1000)
const fresh = () => [{ method: 'password', timestamp: now() - 30 }]
const missing = Object.assign(new Error('No such'), { code: 'resource_missing' })

let deleteUser, getUserById, signOut, expire
function session({ who = user, sub = ID, amr = fresh() } = {}) {
  signOut = vi.fn().mockResolvedValue({ error: null })
  mocks.server.mockResolvedValue({ auth: {
    getUser: async () => ({ data: { user: who } }), getClaims: async () => ({ data: { claims: { sub, amr } } }), signOut,
  } })
}
function database(rows = [], error = null) {
  mocks.admin.mockReturnValue({
    from: () => ({ select: () => ({ eq: async (_, id) => ({ data: id === ID ? rows : [], error }) }) }),
    auth: { admin: { deleteUser, getUserById } },
  })
}
// subs: pretplate po kupcu; customers: kupci s istim emailom
function stripe({ subs = {}, customers = [], retrieve, open = [], stuck = false } = {}) {
  expire = vi.fn(async () => { if (stuck) throw new Error('x') })
  const list = async function* (items) { yield* items }
  mocks.stripe.mockReturnValue({
    customers: { list: () => list(customers) },
    checkout: { sessions: { list: () => list(open), expire, retrieve: async () => ({ status: stuck || 'expired' }) } },
    subscriptions: { list: ({ customer }) => list(subs[customer] || []), retrieve: retrieve || vi.fn().mockRejectedValue(missing) },
  })
}
const post = async (body = { user_id: ID, confirm: true }, headers = {}) => {
  const res = await POST(new Request('http://x/api/account/delete', { method: 'POST', headers, body: JSON.stringify(body) }))
  return { status: res.status, ...(await res.json()) }
}
const row = (status = 'active') => ({ status, stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' })
const active = { id: 'sub_1', status: 'active', cancel_at_period_end: false }

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.stubEnv('STRIPE_SECRET_KEY', 'test')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  deleteUser = vi.fn().mockResolvedValue({ data: {}, error: null })
  getUserById = vi.fn()
  session(); database(); stripe()
})

describe('tko smije obrisati račun', () => {
  it.each([
    ['bez prijave', { who: null }, undefined, 401, 'UNAUTHENTICATED'],
    ['bez potvrde', {}, { user_id: ID }, 400, 'NOT_CONFIRMED'],
    ['za drugi račun', {}, { user_id: 'drugi', confirm: true }, 409, 'ACCOUNT_MISMATCH'],
    ['uz staru prijavu', { amr: [{ method: 'password', timestamp: now() - 3600 }] }, undefined, 403, 'REAUTH_REQUIRED'],
    ['uz samo osvježen token', { amr: [{ method: 'token_refresh', timestamp: now() }] }, undefined, 403, 'REAUTH_REQUIRED'],
    ['bez podatka o prijavi', { amr: null }, undefined, 403, 'REAUTH_REQUIRED'],
    ['s tuđim tokenom', { sub: 'drugi' }, undefined, 403, 'REAUTH_REQUIRED'],
  ])('odbija %s', async (_, who, body, status, code) => {
    session(who)
    expect(await post(body)).toMatchObject({ status, code })
    expect(deleteUser).not.toHaveBeenCalled()
  })
  it('odbija zahtjev s druge stranice', async () => {
    expect(await post(undefined, { 'sec-fetch-site': 'cross-site' })).toMatchObject({ status: 403 })
    expect(deleteUser).not.toHaveBeenCalled()
  })
  it('tek povezana prijava ne potvrđuje identitet', async () => {
    const ago = h => new Date(Date.now() - h * 3600_000).toISOString()
    const linked = (h, account = 1000) => ({ ...user, created_at: ago(account), identities: [{ created_at: ago(account) }, { created_at: ago(h) }] })
    session({ who: linked(1), amr: [{ method: 'oauth', timestamp: now() }] })
    expect(await post()).toMatchObject({ status: 403, code: 'LINK_TOO_RECENT' })
    expect(deleteUser).not.toHaveBeenCalled()
    expect(recentlyLinkedIdentity(linked(25))).toBe(false)
    // Tek otvoren račun smije se odmah obrisati.
    expect(recentlyLinkedIdentity(linked(1, 1))).toBe(false)
  })
  it('nedavna prijava vrijedi 10 minuta', () => {
    const at = (method, ago) => recentlyAuthenticated({ amr: [{ method, timestamp: now() - ago }] })
    expect(at('oauth', 599)).toBe(true)
    expect(at('oauth', 700)).toBe(false)
    expect(at('password', -3600)).toBe(false)
  })
})

describe('pretplata', () => {
  it('odbija dok se pretplata obnavlja', async () => {
    database([row()]); stripe({ subs: { cus_1: [active] } })
    expect(await post()).toMatchObject({ status: 409, code: 'SUBSCRIPTION_ACTIVE' })
    expect(deleteUser).not.toHaveBeenCalled()
  })
  it('odbija i kad je baza zastarjela, pretplata je bez kupca ili redak još ne postoji', async () => {
    database([row('inactive')]); stripe({ subs: { cus_1: [active] } })
    expect((await post()).code).toBe('SUBSCRIPTION_ACTIVE')
    database([{ status: 'active', stripe_subscription_id: 'sub_1' }]); stripe({ retrieve: async () => active })
    expect((await post()).code).toBe('SUBSCRIPTION_ACTIVE')
    database([]); stripe({ customers: [{ id: 'cus_9', metadata: { user_id: ID } }], subs: { cus_9: [active] } })
    expect((await post()).code).toBe('SUBSCRIPTION_ACTIVE')
    expect(deleteUser).not.toHaveBeenCalled()
  })
  it('gasi otvorenu kupnju prije brisanja, a ako ne uspije, ne briše', async () => {
    database([row('inactive')]); stripe({ open: [{ id: 'cs_1' }] })
    expect((await post()).status).toBe(200)
    expect(expire).toHaveBeenCalledWith('cs_1')
    deleteUser.mockClear()
    stripe({ open: [{ id: 'cs_1' }], stuck: 'open' })
    expect((await post()).code).toBe('BILLING_UNKNOWN')
    expect(deleteUser).not.toHaveBeenCalled()
  })
  it('tuđi kupac s istim emailom ne blokira', async () => {
    stripe({ customers: [{ id: 'cus_9', metadata: { user_id: 'drugi' } }], subs: { cus_9: [active] } })
    expect((await post()).status).toBe(200)
  })
  it('dopušta kad je otkazana na kraju razdoblja', async () => {
    database([row()]); stripe({ subs: { cus_1: [{ ...active, cancel_at_period_end: true }] } })
    expect((await post()).status).toBe(200)
    expect(deleteUser).toHaveBeenCalledExactlyOnceWith(ID)
  })
  it.each([
    ['active', {}, true], ['trialing', {}, true], ['past_due', {}, true], ['unpaid', {}, true], ['incomplete', {}, true],
    ['past_due', { cancel_at_period_end: true }, true],
    ['canceled', {}, false], ['incomplete_expired', {}, false],
    ['active', { cancel_at: 100, current_period_end: 100 }, false],
    ['active', { cancel_at: 300, items: { data: [{ current_period_end: 100 }] } }, true],
  ])('%s %j → obnavlja se: %s', (status, extra, expected) => {
    expect(willRenew({ status, ...extra })).toBe(expected)
  })
  it.each([
    ['Stripe ne odgovara', () => { database([row()]); mocks.stripe.mockImplementation(() => { throw new Error('x') }) }],
    ['baza ne odgovara', () => database(null, { message: 'x' })],
    ['Stripe ne poznaje pretplatu koja u bazi traje', () => { database([row()]); stripe() }],
  ])('bez potvrde ne briše: %s', async (_, setup) => {
    setup()
    expect(await post()).toMatchObject({ status: 503, code: 'BILLING_UNKNOWN' })
    expect(deleteUser).not.toHaveBeenCalled()
  })
  it('dok naplata nije postavljena, besplatni račun se može obrisati', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '')
    mocks.stripe.mockImplementation(() => { throw new Error('nema ključa') })
    expect((await post()).status).toBe(200)
    database([row()])
    expect((await post()).code).toBe('BILLING_UNKNOWN')
  })
})

describe('ishod', () => {
  it('uspjeh odjavljuje, a kvar odjave ga ne poništava', async () => {
    signOut.mockRejectedValue(new Error('x'))
    expect(await post()).toMatchObject({ status: 200, data: { deleted: true } })
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
  it.each([
    ['račun postoji', { data: { user }, error: null }, 500, 'NOT_DELETED'],
    ['stanje nije poznato', { data: { user: null }, error: { status: 500 } }, 502, 'OUTCOME_UNKNOWN'],
  ])('kvar, %s', async (_, check, status, code) => {
    deleteUser.mockResolvedValue({ error: { message: 'tajni detalj' } })
    getUserById.mockResolvedValue(check)
    const res = await post()
    expect(res).toMatchObject({ status, code })
    expect(JSON.stringify(res)).not.toContain('tajni')
    expect(signOut).not.toHaveBeenCalled()
  })
  it('izgubljen odgovor nakon stvarnog brisanja je uspjeh', async () => {
    deleteUser.mockRejectedValue(new Error('timeout'))
    getUserById.mockResolvedValue({ data: { user: null }, error: { status: 404 } })
    expect((await post()).status).toBe(200)
  })
})

it('neuspjela potvrda kod pružatelja vraća na /racun', async () => {
  vi.stubEnv('NEXT_PUBLIC_URL', 'https://x.hr')
  const res = await callback(new Request('http://x/auth/callback?redirect=' + encodeURIComponent('/racun?brisanje=' + ID) + '&error_code=access_denied'))
  expect(res.headers.get('location')).toBe('https://x.hr/racun?error=access_denied')
})
