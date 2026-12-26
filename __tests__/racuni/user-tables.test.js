import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ server: vi.fn(), admin: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.server }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.admin }))

import { EXPORT_TABLES, NOT_EXPORTED } from '@/lib/auth/userTables'
import { GET } from '@/app/api/account/export/route'
import { migratedDatabase, primaryKeys, userColumns } from './tablice-korisnika.mjs'

const ANA = '00000000-0000-4000-8000-000000000001'
const LUKA = '00000000-0000-4000-8000-000000000002'
const PUSH_KEY = 'B' + 'A'.repeat(86), PUSH_AUTH = 'Q'.repeat(22)
const user = { id: ANA, email: 'Ana@x.hr', email_confirmed_at: '2026-01-01', user_metadata: { full_name: 'Ana' }, identities: [{ provider: 'google', identity_data: { email: 'ana@x.hr' } }] }

let db
let pending = [] // tablice kojih u ovoj bazi još nema
beforeAll(async () => { db = await migratedDatabase() }, 60_000)
afterAll(() => db?.close())

// Kolone koje izvoz pokriva, u obliku tablica.kolona.
const covered = () => new Set([
  ...EXPORT_TABLES.filter(t => !t.byEmail).map(t => `${t.table}.${t.column.split('.')[0]}`), ...Object.keys(NOT_EXPORTED)])

describe('popis tablica za izvoz', () => {
  const missing = async () => (await userColumns(db, Object.keys(NOT_EXPORTED)))
    .map(r => `${r.table}.${r.via ?? r.column}`).filter(c => !covered().has(c))

  it('pokriva svaku kolonu koja u migracijama vodi na korisnika', async () => {
    expect(await missing(), 'dodaj u EXPORT_TABLES ili NOT_EXPORTED (lib/auth/userTables.js)').toEqual([])
  })
  it('nova tablica ne može ostati izostavljena', async () => {
    await db.exec(`begin;
      create table public.nova_a (id int primary key, vlasnik uuid references auth.users(id) on delete cascade);
      create table public.nova_b (id int primary key, user_id uuid);
      create table public.nova_c (id int primary key, plan uuid references public.study_plans(id));`)
    try { expect((await missing()).sort()).toEqual(['nova_a.vlasnik', 'nova_b.user_id', 'nova_c.study_plans']) } finally { await db.exec('rollback') }
  })
  it('nema suvišnih unosa, a straničenje ide po primarnom ključu', async () => {
    const real = new Set((await userColumns(db, Object.keys(NOT_EXPORTED))).map(r => `${r.table}.${r.via ?? r.column}`))
    // Tablica iz novije verzije modula server u ovoj bazi možda još ne postoji.
    const { rows } = await db.query(`select tablename from pg_tables where schemaname = 'public'`)
    const existing = new Set(rows.map(r => r.tablename))
    expect([...covered()].filter(c => existing.has(c.split('.')[0]) && !real.has(c))).toEqual([])
    const keys = await primaryKeys(db)
    for (const { table, key } of EXPORT_TABLES.filter(t => existing.has(t.table))) expect({ table, key }).toEqual({ table, key: keys[table] ?? ['created_at'] })
    pending = EXPORT_TABLES.map(t => t.name || t.table).filter(t => !existing.has(t) && !t.startsWith('parent_children_'))
    expect(pending.filter(t => !['progress_log', 'rank_list_subscriptions'].includes(t))).toEqual([])
  })
})

// PostgREST klijent nad stvarnom shemom, s granicom od 1000 redaka.
function postgrest(broken = {}) {
  return {
    from(table) {
      const q = { order: [] }
      const api = {
        select: s => { q.join = s.match(/(\w+)!inner/)?.[1]; return api },
        eq: (col, value) => { Object.assign(q, { col, value }); return api },
        order: col => { q.order.push(`t.${col}`); return api },
        range: async (from, to) => {
          if (pending.includes(table)) return { data: null, error: { code: 'PGRST205', message: 'nema' } }
          if (broken[table]?.(from)) return { data: null, error: broken[table](from) }
          const join = q.join ? `join public.${q.join} on ${q.join}.id = t.plan_id` : ''
          const extra = q.join ? `, '{}'::jsonb as ${q.join}` : ''
          const { rows } = await db.query(
            `select t.*${extra} from public.${table} t ${join} where ${q.join ? q.col : `t.${q.col}`} = $1
             order by ${q.order.join(', ')} limit ${Math.min(to - from + 1, 1000)} offset ${from}`, [q.value])
          return { data: rows, error: null }
        },
      }
      return api
    },
  }
}

describe('GET /api/account/export', () => {
  beforeAll(async () => {
    await db.exec(`insert into auth.users (id, email) values ('${ANA}', 'ana@x.hr'), ('${LUKA}', 'luka@x.hr');`)
    for (const u of [ANA, LUKA]) await db.exec(`
      insert into push_subscriptions (user_id, endpoint, p256dh, auth_key) values ('${u}', 'https://fcm.googleapis.com/fcm/send/${u}', '${PUSH_KEY}', '${PUSH_AUTH}');
      with f as (insert into family_accounts (created_by) values ('${u}') returning id)
        insert into family_invites (family_id, created_by, role, token_hash) select id, '${u}', 'parent', 'HASH-${u}' from f;
      with p as (insert into study_plans (user_id) values ('${u}') returning id) insert into plan_weeks (plan_id) select id from p;
      insert into checklist_progress (user_id, item_id) select '${u}', 'i' || n from generate_series(1, ${u === ANA ? 2300 : 3}) n;`)
  })
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.server.mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }) } })
    mocks.admin.mockReturnValue(postgrest())
  })

  it('traži prijavu', async () => {
    mocks.admin.mockClear()
    mocks.server.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: null } }) } })
    expect((await GET()).status).toBe(401)
    expect(mocks.admin).not.toHaveBeenCalled()
  })
  it('vraća sve tablice, sve stranice i samo vlastite podatke, bez tajni', async () => {
    const res = await GET()
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    const text = await res.text()
    const { racun, podaci, nedostupno } = JSON.parse(text)
    expect(racun).toMatchObject({ id: ANA, email: 'Ana@x.hr' })
    expect(Object.keys(podaci)).toEqual(EXPORT_TABLES.map(t => t.name || t.table).filter(t => !pending.includes(t)))
    expect(nedostupno).toEqual(pending)
    expect(new Set(podaci.checklist_progress.map(r => r.item_id)).size).toBe(2300)
    expect(podaci.plan_weeks).toHaveLength(1)
    expect(podaci.plan_weeks[0]).not.toHaveProperty('study_plans')
    expect(podaci.push_subscriptions).toHaveLength(1)
    expect(podaci.family_invites).toHaveLength(1)
    for (const secret of [PUSH_KEY, PUSH_AUTH, 'HASH']) expect(text).not.toContain(secret)
    expect(text).not.toContain(LUKA)
  })
  it('prijavu na obavijesti izvozi samo uz potvrđenu adresu računa', async () => {
    const asked = []
    const plain = postgrest()
    mocks.admin.mockReturnValue({ from: table => {
      if (table !== 'rank_list_subscriptions') return plain.from(table)
      const api = { select: () => api, order: () => api, eq: (...args) => { asked.push(args); return api },
        range: async () => ({ data: [{ id: 'r', email: 'ana@x.hr', confirm_token_hash: 'TAJNO' }], error: null }) }
      return api
    } })
    const read = async () => JSON.parse(await (await GET()).text()).podaci.rank_list_subscriptions
    expect(await read()).toEqual([{ id: 'r', email: 'ana@x.hr' }])
    expect(asked).toEqual([['email', 'ana@x.hr']])
    mocks.server.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { ...user, email_confirmed_at: null } } }) } })
    expect(await read()).toEqual([])
    expect(asked).toHaveLength(1)
  })
  it('tablicu koja još ne postoji navodi, a kvar ne prikriva', async () => {
    mocks.admin.mockReturnValue(postgrest({ reminders: () => ({ code: 'PGRST205', message: 'nema' }) }))
    expect(JSON.parse(await (await GET()).text()).nedostupno.sort()).toEqual([...pending, 'reminders'].sort())

    mocks.admin.mockReturnValue(postgrest({ profiles: () => ({ code: '42501', message: 'tajni detalj' }) }))
    const early = await GET()
    expect(early.status).toBe(500)
    expect(await early.text()).not.toContain('tajni')

    mocks.admin.mockReturnValue(postgrest({ checklist_progress: from => from > 0 && { code: '57014', message: 'x' } }))
    await expect((await GET()).text()).rejects.toThrow()
  })
})
