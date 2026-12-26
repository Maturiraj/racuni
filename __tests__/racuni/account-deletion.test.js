import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ server: vi.fn(), admin: vi.fn(), stripe: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.server }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.admin }))
vi.mock('@/lib/stripe', () => ({ getStripe: mocks.stripe }))

import { POST } from '@/app/api/account/delete/route'
import { POST as sendCode } from '@/app/api/account/delete/kod/route'
import { hashCode } from '@/lib/auth/deletionCode'
import { GET as callback } from '@/app/auth/callback/route'
import { recentlyAuthenticated, recentlyLinkedIdentity, willRenew } from '@/lib/auth/accountDeletion'

const ID = '00000000-0000-4000-8000-000000000001'
const user = { id: ID, email: 'ana@x.hr' }
const now = () => Math.floor(Date.now() / 1000)
const fresh = () => [{ method: 'password', timestamp: now() - 30 }]
const missing = Object.assign(new Error('No such'), { code: 'resource_missing' })

let deleteUser, getUserById, signOut, expire, rpc, order
function session({ who = user, sub = ID, amr = fresh() } = {}) {
  signOut = vi.fn().mockResolvedValue({ error: null })
  mocks.server.mockResolvedValue({ auth: {
    getUser: async () => ({ data: { user: who } }), getClaims: async () => ({ data: { claims: { sub, amr } } }), signOut,
  } })
}
function database(rows = [], error = null) {
  mocks.admin.mockReturnValue({
    from: () => ({ select: () => ({ eq: async (_, id) => ({ data: id === ID ? rows : [], error }) }) }),
    rpc,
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
const post = async (body = { user_id: ID, confirm: true, code: '123456' }, headers = {}, route = POST) => {
  const res = await route(new Request('http://x/api/account/delete', { method: 'POST', headers, body: JSON.stringify(body) }))
  return { status: res.status, ...(await res.json()) }
}
const row = (status = 'active') => ({ status, stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' })
const active = { id: 'sub_1', status: 'active', cancel_at_period_end: false }

beforeEach(() => {
  vi.unstubAllEnvs()
  for (const [k, v] of Object.entries({ STRIPE_SECRET_KEY: 'test', RESEND_API_KEY: 'k', UNSUBSCRIBE_SECRET: 'u' })) vi.stubEnv(k, v)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  order = []
  rpc = vi.fn(async (name, args) => {
    order.push(name)
    if (name === 'issue_account_deletion_code') return { data: 'send', error: null }
    return { data: args.p_code_hash === hashCode(ID, '123456') && args.p_user_id === ID ? 'ok' : 'wrong', error: null }
  })
  deleteUser = vi.fn(async () => { order.push('delete'); return { data: {}, error: null } })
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

describe('kod s emaila', () => {
  it('provjerava se neposredno prije brisanja', async () => {
    expect((await post()).status).toBe(200)
    expect(order).toEqual(['use_account_deletion_code', 'delete'])
  })
  it.each([undefined, '', '12345', '1234567', 123456, ['123456'], 'abcdef'])('bez ispravnog oblika (%j) ne dira bazu', async code => {
    expect((await post({ user_id: ID, confirm: true, code })).code).toBe('CODE_WRONG')
    expect(order).toEqual([])
  })
  it.each([['wrong', 'CODE_WRONG'], ['invalid', 'CODE_INVALID'], [null, 'CODE_INVALID']])('%s ne briše', async (data, code) => {
    rpc.mockResolvedValue({ data, error: null })
    expect(await post()).toMatchObject({ status: 403, code })
    expect(deleteUser).not.toHaveBeenCalled()
  })
  it('kvar provjere ne briše', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await post()).status).toBe(500)
    vi.stubEnv('UNSUBSCRIBE_SECRET', '')
    expect((await post()).code).toBe('CODE_UNAVAILABLE')
    expect(deleteUser).not.toHaveBeenCalled()
  })
  it('odbijena pretplata ne troši kod', async () => {
    database([row()]); stripe({ subs: { cus_1: [active] } })
    expect((await post()).code).toBe('SUBSCRIPTION_ACTIVE')
    expect(order).toEqual([])
  })
  it('prijava pri brisanju smije biti starija za trajanje koda', async () => {
    session({ amr: [{ method: 'password', timestamp: now() - 900 }] })
    expect((await post()).status).toBe(200)
    expect((await post(undefined, {}, sendCode)).code).toBe('REAUTH_REQUIRED')
  })

  describe('slanje', () => {
    const send = () => post({ user_id: ID, confirm: true }, {}, sendCode)
    let mail
    beforeEach(() => {
      mail = vi.fn(async () => new Response('{}'))
      vi.stubGlobal('fetch', mail)
    })
    afterEach(() => vi.unstubAllGlobals())

    it('šalje na email računa, a u bazu i odgovor ide samo otisak', async () => {
      const res = await send()
      expect(res).toEqual({ status: 200, data: { sent: true } })
      const message = JSON.parse(mail.mock.calls[0][1].body)
      const code = message.text.match(/\b\d{6}\b/)[0]
      expect(message.to).toBe('ana@x.hr')
      expect(message.subject).not.toContain(code)
      expect(rpc).toHaveBeenCalledWith('issue_account_deletion_code', { p_user_id: ID, p_code_hash: hashCode(ID, code) })
      expect(hashCode('drugi', code)).not.toBe(hashCode(ID, code))
    })
    it('ne šalje bez nedavne prijave, uz pretplatu, preko granice ni bez postavki', async () => {
      session({ amr: null })
      expect((await send()).code).toBe('REAUTH_REQUIRED')
      session(); database([row()]); stripe({ subs: { cus_1: [active] } })
      expect((await send()).code).toBe('SUBSCRIPTION_ACTIVE')
      database(); stripe(); rpc.mockResolvedValue({ data: 'limited', error: null })
      expect((await send()).code).toBe('CODE_LIMITED')
      rpc.mockResolvedValue({ data: 'email_changed', error: null })
      expect((await send()).code).toBe('EMAIL_CHANGED')
      rpc.mockResolvedValue({ data: null, error: null })
      expect((await send()).code).toBe('CODE_LIMITED')
      vi.stubEnv('RESEND_API_KEY', '')
      expect((await send()).code).toBe('CODE_UNAVAILABLE')
      expect(mail).not.toHaveBeenCalled()
    })
    it('neuspjelo slanje ne prikazuje kao uspjeh', async () => {
      mail.mockResolvedValue(new Response('{}', { status: 500 }))
      expect((await send()).code).toBe('CODE_NOT_SENT')
    })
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
  it.each(['active', 'held'])('ne briše kad je pretplata u bazi %s, a Stripe je ne poznaje', async status => {
    database([row(status)]); stripe({ subs: { cus_1: [] } })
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
