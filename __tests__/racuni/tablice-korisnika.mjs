// Izvodi iz migracija sve kolone koje vode na korisnika. Bez argumenata, iz
// korijena sastavljene aplikacije: node __tests__/racuni/tablice-korisnika.mjs
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

/** Prazna baza sa svim migracijama. */
export async function migratedDatabase(dir = resolve(process.cwd(), 'supabase/migrations')) {
  const db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz,
      raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $f$ select null::uuid $f$;
    create function auth.role() returns text language sql stable as $f$ select current_user::text $f$;
    create function auth.jwt() returns jsonb language sql stable as $f$ select '{}'::jsonb $f$;
  `)
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    try { await db.exec(readFileSync(resolve(dir, file), 'utf8')) } catch (e) { throw new Error(`${file}: ${e.message}`) }
  }
  return db
}

/**
 * Kolone koje vode na korisnika: strani ključ na auth.users, kolona *user_id bez
 * stranog ključa te tablica koja na korisnika vodi samo preko druge (plan_weeks).
 * `skip` su izravne veze koje nisu podaci osobe, pa se kroz njih ne ide dalje.
 */
export async function userColumns(db, skip = []) {
  const { rows } = await db.query(`
    with fk as (
      select c.conrelid as tbl, c.confrelid as parent, a.attname::text as col
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
      join pg_class t on t.oid = c.conrelid
      where c.contype = 'f' and t.relnamespace = 'public'::regnamespace
    ), direct as (
      select tbl, col from fk where parent = 'auth.users'::regclass
      union
      select t.oid, a.attname::text from pg_class t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
      where t.relkind in ('r', 'p') and t.relnamespace = 'public'::regnamespace and a.attname ~ '(^|_)user_id$'
    ), own as (
      select distinct tbl from direct where not (tbl::regclass::text || '.' || col) = any ($1)
    )
    select tbl::regclass::text as "table", col as column, null as via from direct
    union
    select fk.tbl::regclass::text, fk.col, fk.parent::regclass::text from fk
    where fk.parent in (select tbl from own) and fk.tbl not in (select tbl from direct)
    order by 1, 2`, [skip])
  return rows
}

export async function primaryKeys(db) {
  const { rows } = await db.query(`
    select c.conrelid::regclass::text as "table", array_agg(a.attname::text order by k.n) as key
    from pg_constraint c cross join lateral unnest(c.conkey) with ordinality k(attnum, n)
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.contype = 'p' and c.connamespace = 'public'::regnamespace group by 1`)
  return Object.fromEntries(rows.map(r => [r.table, r.key]))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const db = await migratedDatabase()
  const keys = await primaryKeys(db)
  for (const r of await userColumns(db)) {
    console.log(`${r.table}.${r.column}${r.via ? ` (preko ${r.via})` : ''}  ključ: ${keys[r.table]?.join(', ') ?? 'nema'}`)
  }
  await db.close()
}
