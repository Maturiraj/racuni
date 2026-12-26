'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { SOCIAL_PROVIDERS, enabledProviders } from '@/lib/auth/providers'
import ProviderIcon from '@/components/auth/ProviderIcon'
import DeleteAccount from './DeleteAccount'
import ExportData from './ExportData'
import { ErrorNote, Screen, muted, small } from './ui'

const ERRORS = {
  identity_already_exists: 'Ta je prijava već povezana s drugim Maturiraj računom.',
  manual_linking_disabled: 'Povezivanje prijava trenutačno nije uključeno.',
}
const message = code => ERRORS[code] || 'Povezivanje nije uspjelo. Pokušaj ponovno.'

/** Dodavanje i uklanjanje Google/Facebook/Discord prijave na postojeći račun. */
export default function LinkedLogins() {
  const params = useSearchParams()
  const [supabase] = useState(() => createClient())
  const [user, setUser] = useState(null)
  const [deleted, setDeleted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(params.get('error') ? message(params.get('error')) : null)

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.auth.getUser()
    if (e) throw e
    setUser(data.user)
  }, [supabase])

  useEffect(() => {
    let active = true
    supabase.auth.getUser().then(({ data, error: e }) => {
      if (!active) return
      if (e) { setError('Podatke nije moguće učitati.'); return }
      setUser(data.user)
    })
    return () => { active = false }
  }, [supabase])

  const link = async (provider) => {
    setBusy(true); setError(null)
    const { error: e } = await supabase.auth.linkIdentity({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback?redirect=%2Fracun` },
    })
    if (e) { setError(message(e.code)); setBusy(false) }
  }

  const unlink = async (identity, label) => {
    if (!window.confirm(`Ukloniti prijavu preko ${label}? Više se njome nećeš moći prijaviti.`)) return
    setBusy(true); setError(null)
    try {
      const { error: e } = await supabase.auth.unlinkIdentity(identity)
      if (e) throw e
      await load()
    } catch { setError('Uklanjanje nije uspjelo. Pokušaj ponovno.') } finally { setBusy(false) }
  }

  if (deleted) {
    return (
      <Screen title="Račun je obrisan">
        <p role="status" style={muted}>Račun i svi podaci uz njega trajno su obrisani. Hvala na povjerenju.</p>
        <p style={{ ...muted, marginTop: 16 }}><a href="/" style={{ color: 'var(--blue)' }}>Na početnu</a></p>
      </Screen>
    )
  }

  const email = user?.email
  const identities = user && (user.identities || [])
  const available = new Set(enabledProviders().map(p => p.id))
  // Bez druge prijave uklanjanje bi zaključalo račun; to odbija i Supabase.
  const canUnlink = (identities?.length ?? 0) > 1

  return (
    <Screen title="Moj račun">
      <p style={muted}>{email && <>Email računa: <strong style={{ color: 'var(--text)' }}>{email}</strong>. </>}
        Poveži prijave koje koristiš. Smiju imati i drugu email adresu.</p>
      {!identities && !error && <p style={muted}>Učitavanje…</p>}
      {identities && SOCIAL_PROVIDERS.map(p => {
        const identity = identities.find(i => i.provider === p.id)
        if (!identity && !available.has(p.id)) return null
        return (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', borderBottom: '1px solid rgba(255,255,255,.07)' }}>
            <ProviderIcon id={p.id} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{p.label}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {identity ? identity.identity_data?.email || 'Povezano' : 'Nije povezano'}
              </div>
            </div>
            {!identity
              ? <button style={small} disabled={busy} onClick={() => link(p.id)}>Poveži</button>
              : canUnlink && <button style={small} disabled={busy} onClick={() => unlink(identity, p.label)}>Ukloni</button>}
          </div>
        )
      })}
      <ErrorNote>{error}</ErrorNote>
      <p style={{ ...muted, marginTop: 16 }}>
        <a href="/zaboravljena-lozinka" style={{ color: 'var(--blue)' }}>Postavi ili promijeni lozinku</a>
      </p>
      <ExportData />
      {user && <DeleteAccount supabase={supabase} user={user} onDeleted={() => setDeleted(true)} />}
    </Screen>
  )
}
