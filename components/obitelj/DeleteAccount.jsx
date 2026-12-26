'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { SOCIAL_PROVIDERS, enabledProviders } from '@/lib/auth/providers'
import { familyFetch } from '@/lib/family/client'
import { ErrorNote, ghost, input, muted } from './ui'

const danger = { ...ghost, border: '1px solid rgba(248,113,113,.4)', color: '#f87171', marginTop: 8 }

// Traži od pružatelja da korisnik potvrdi račun umjesto tihe prijave.
const PROMPT = {
  google: identity => ({ prompt: 'select_account', login_hint: identity.identity_data?.email || '' }),
  facebook: () => ({ auth_type: 'reauthenticate' }),
  discord: () => ({ prompt: 'consent' }),
}

/**
 * Trajno brisanje računa: posljedice → potvrda identiteta → kod s emaila → brisanje. Nakon
 * potvrde kod pružatelja korisnik se vraća na /racun?brisanje=<id>.
 */
export default function DeleteAccount({ supabase, user, onDeleted }) {
  const returned = useSearchParams().get('brisanje')
  const [open, setOpen] = useState(!!returned)
  const [verified, setVerified] = useState(returned === user.id)
  const [understood, setUnderstood] = useState(false)
  const [password, setPassword] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(returned && returned !== user.id
    ? { text: 'Prijava je izvršena drugim računom, pa ništa nije obrisano. Prijavi se računom koji želiš obrisati.' } : null)

  const enabled = new Set(enabledProviders().map(p => p.id))
  const providers = SOCIAL_PROVIDERS.flatMap(p => {
    const identity = user.identities?.find(i => i.provider === p.id)
    return identity && enabled.has(p.id) ? [{ ...p, identity }] : []
  })

  const request = (url, extra) => familyFetch(url, { method: 'POST', body: { user_id: user.id, confirm: true, ...extra } })
  const refused = (e, silent) => {
    if (e.code === 'REAUTH_REQUIRED') { setVerified(false); setCodeSent(false) }
    if (e.code === 'CODE_INVALID' || e.code === 'NOT_DELETED') setCodeSent(false)
    setCode('')
    setError(e.status ? { text: e.message, cancel: e.code === 'SUBSCRIPTION_ACTIVE' } : { text: silent })
  }

  const sendCode = async () => {
    try {
      await request('/api/account/delete/kod')
      setCodeSent(true)
    } catch (e) {
      refused(e, 'Nismo dobili odgovor. Pokušaj ponovno za minutu.')
      // Kod je možda ipak stigao, pa ga treba moći upisati.
      if (['CODE_LIMITED', 'CODE_NOT_SENT'].includes(e.code)) setCodeSent(true)
    }
  }

  const remove = async () => {
    try {
      await request('/api/account/delete', { code })
    } catch (e) {
      refused(e, 'Nismo dobili odgovor, pa ne znamo je li račun obrisan. Osvježi stranicu: ako te vrati na prijavu, račun je obrisan.')
      return
    }
    // Napredak spremljen na uređaju ne smije prijeći na sljedeći račun.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    try { window.localStorage.clear(); window.sessionStorage.clear() } catch { /* pohrana nedostupna */ }
    onDeleted()
  }

  const signIn = async () => {
    const { error: e } = await supabase.auth.signInWithPassword({ email: user.email, password })
    setPassword('')
    if (!e) { setVerified(true); return true }
    setError({ text: e.code === 'invalid_credentials' || e.message?.includes('Invalid login') ? 'Pogrešna lozinka. Ništa nije obrisano.' : 'Potvrda nije uspjela. Ništa nije obrisano.' })
    return false
  }

  const act = async (work) => {
    setBusy(true); setError(null)
    try { await work() } finally { setBusy(false) }
  }
  const submit = (event) => {
    event.preventDefault()
    return act(async () => {
      if (codeSent) await remove()
      else if (verified || await signIn()) await sendCode()
    })
  }
  const ready = understood && (codeSent ? /^\d{6}$/.test(code) : verified || password)

  const confirmWith = async ({ id, phrase, identity }) => {
    setBusy(true); setError(null)
    const back = encodeURIComponent(`/racun?brisanje=${user.id}`)
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: id,
      options: { redirectTo: `${window.location.origin}/auth/callback?redirect=${back}`, queryParams: PROMPT[id](identity) },
    })
    if (e) { setError({ text: `Potvrda ${phrase} nije uspjela.` }); setBusy(false) }
  }

  return (
    <section style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid rgba(255,255,255,.08)' }}>
      <h2 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 6px', color: 'var(--text)' }}>Brisanje računa</h2>
      {!open ? (
        <>
          <p style={{ ...muted, margin: 0 }}>Trajno briše račun i sve podatke spremljene uz njega.</p>
          <button style={danger} onClick={() => setOpen(true)}>Obriši račun…</button>
        </>
      ) : (
        <form onSubmit={submit}>
          <ul style={{ ...muted, margin: '0 0 12px', paddingLeft: 18 }}>
            <li>Brišu se profil, planovi, rezultati, napredak i postavke. Vraćanja nema, pa prije toga preuzmi svoje podatke.</li>
            <li>Preostalo plaćeno razdoblje propada odmah.</li>
            <li>Izlaziš iz obitelji. Član koji je Pro imao preko tvog plana gubi ga, a roditelj više ne vidi tvoj napredak. Računi drugih članova ostaju.</li>
            <li>Podatke o plaćanjima zadržava Stripe, koji obrađuje naplatu. Statistika korištenja ostaje bez veze s tobom.</li>
            <li>Briše se i napredak spremljen u ovom pregledniku.</li>
          </ul>
          <label style={{ ...muted, display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 12, color: 'var(--text)' }}>
            <input type="checkbox" checked={understood} onChange={e => setUnderstood(e.target.checked)} style={{ marginTop: 3 }} />
            Razumijem da je brisanje trajno.
          </label>

          {codeSent ? (
            <>
              <label htmlFor="brisanje-kod" style={{ ...muted, display: 'block', marginBottom: 6 }}>Upiši kod koji je stigao na {user.email}. Vrijedi 10 minuta.</label>
              <input id="brisanje-kod" inputMode="numeric" autoComplete="one-time-code" style={{ ...input, fontSize: 20, letterSpacing: 6 }}
                value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
              <p style={{ ...muted, margin: '0 0 8px' }}>Nemaš pristup tom emailu? Piši na <a href="mailto:kontakt@maturiraj.hr" style={{ color: 'var(--blue)' }}>kontakt@maturiraj.hr</a>.</p>
            </>
          ) : verified ? <p role="status" style={{ ...muted, margin: '0 0 4px' }}>Identitet je potvrđen za <strong>{user.email}</strong>. Na taj email šaljemo kod za brisanje.</p> : (
            <>
              <label htmlFor="brisanje-lozinka" style={{ ...muted, display: 'block', marginBottom: 6 }}>Za potvrdu upiši lozinku računa {user.email}. Zatim ti na taj email šaljemo kod.</label>
              <input id="brisanje-lozinka" type="password" autoComplete="current-password" style={{ ...input, fontSize: 16 }}
                value={password} onChange={e => setPassword(e.target.value)} />
            </>
          )}
          <button type="submit" style={{ ...danger, opacity: busy || !ready ? 0.5 : 1 }} disabled={busy || !ready}>
            {busy ? 'Pričekaj…' : codeSent ? 'Trajno obriši račun' : 'Pošalji kod'}
          </button>
          {codeSent && <button type="button" style={{ ...ghost, marginTop: 8 }} disabled={busy} onClick={() => act(sendCode)}>Pošalji novi kod</button>}
          {!verified && providers.map(p => (
            <button key={p.id} type="button" style={{ ...ghost, marginTop: 8 }} disabled={busy} onClick={() => confirmWith(p)}>
              Nemam lozinku, potvrdi {p.phrase}
            </button>
          ))}
          <button type="button" style={{ ...ghost, marginTop: 8 }} disabled={busy} onClick={() => { setOpen(false); setCodeSent(false); setCode(''); setError(null) }}>Odustani</button>
        </form>
      )}
      {error && (
        <ErrorNote>
          {error.text}{error.cancel && <> <a href="/pro" style={{ color: 'inherit', fontWeight: 700 }}>Otkaži pretplatu</a></>}
        </ErrorNote>
      )}
    </section>
  )
}
