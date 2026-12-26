import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { familyJson } from '@/lib/family/api'
import { EXPORT_TABLES } from '@/lib/auth/userTables'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const PAGE = 1000 // supabase/config.toml: max_rows
// Migracija još nije primijenjena: tablice nema, pa nema ni podataka.
const MISSING_TABLE = new Set(['42P01', 'PGRST205'])

async function readPage(db, { table, select = '*', column, byEmail, key, omit = [] }, user, from) {
  // Nepotvrđena adresa može biti tuđa.
  if (byEmail && !(user.email && user.email_confirmed_at)) return []
  let query = db.from(table).select(select).eq(column, byEmail ? user.email.toLowerCase() : user.id)
  for (const col of key) query = query.order(col)
  const { data, error } = await query.range(from, from + PAGE - 1)
  if (error) throw Object.assign(new Error(`${table}: ${error.message}`), { code: error.code })
  return data.map(row => Object.fromEntries(Object.entries(row).filter(([col]) => !omit.includes(col))))
}

// Tekst JSON-a u dijelovima, da veličina izvoza ne ovisi o memoriji ni o
// granici veličine odgovora.
async function* exportText(db, user) {
  const account = {
    id: user.id, email: user.email, created_at: user.created_at, last_sign_in_at: user.last_sign_in_at,
    user_metadata: user.user_metadata,
    identities: (user.identities || []).map(i => ({ provider: i.provider, created_at: i.created_at, identity_data: i.identity_data })),
  }
  yield `{"format":"maturiraj-izvoz-1","izvezeno":${JSON.stringify(new Date().toISOString())},"racun":${JSON.stringify(account)},"podaci":{`
  const unavailable = []
  let first = true
  for (const entry of EXPORT_TABLES) {
    const name = entry.name || entry.table
    let page
    try { page = await readPage(db, entry, user, 0) } catch (error) {
      if (!MISSING_TABLE.has(error.code)) throw error
      unavailable.push(name)
      continue
    }
    yield `${first ? '' : ','}${JSON.stringify(name)}:[`
    first = false
    for (let from = 0; page.length;) {
      yield (from ? ',' : '') + page.map(row => JSON.stringify(row)).join(',')
      if (page.length < PAGE) break
      from += PAGE
      page = await readPage(db, entry, user, from)
    }
    yield ']'
  }
  yield `},"nedostupno":${JSON.stringify(unavailable)}}`
}

// GET /api/account/export — svi podaci prijavljenog korisnika. Čita service
// role jer dio tablica klijent ne vidi, zato je svaki upit vezan uz id iz sesije.
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return familyJson({ error: 'Nisi prijavljen.', code: 'UNAUTHENTICATED' }, 401)

  const parts = exportText(createAdminClient(), user)
  const encoder = new TextEncoder()
  const failed = error => console.error('[account] izvoz:', error.message)
  let head
  try {
    // Zaglavlje i prvi upit prije odgovora, da se česti kvar vidi kao 500.
    head = (await parts.next()).value + (await parts.next()).value
  } catch (error) {
    failed(error)
    return familyJson({ error: 'Izvoz trenutačno nije moguć. Pokušaj ponovno.' }, 500)
  }

  const body = new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode(head)) },
    async pull(controller) {
      try {
        const { value, done } = await parts.next()
        if (done) controller.close()
        else controller.enqueue(encoder.encode(value))
      } catch (error) {
        // Prekinut odgovor: preglednik ga ne može spremiti kao potpun izvoz.
        failed(error)
        controller.error(error)
      }
    },
  })
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="maturiraj-moji-podaci.json"',
      'Cache-Control': 'private, no-store',
    },
  })
}
