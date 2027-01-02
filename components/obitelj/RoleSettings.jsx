'use client'

import { useEffect, useState } from 'react'
import { isParentLinkingV2Enabled } from '@/lib/config/featureFlags'
import { familyFetch } from '@/lib/family/client'
import { ErrorNote, muted, small } from './ui'

const ROLE = { student: 'Student / maturant', parent: 'Roditelj' }

/** Uloga računa na /racun. Zaključavanje dok je korisnik u obitelji provodi SQL. */
export default function RoleSettings() {
  const enabled = isParentLinkingV2Enabled()
  const [family, setFamily] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!enabled) return undefined
    let active = true
    familyFetch('/api/family')
      .then(data => { if (active) setFamily(data) })
      .catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [enabled])

  if (!enabled) return null

  const role = family?.role
  const linked = family?.members?.some(m => m.is_me)
  const other = role === 'parent' ? 'student' : 'parent'

  const change = async () => {
    if (!window.confirm(`Promijeniti ulogu računa u »${ROLE[other]}«?`)) return
    setBusy(true); setError(null)
    try {
      await familyFetch('/api/account/role', { method: 'POST', body: { role: other } })
      // Puno učitavanje da navigacija pročita novu ulogu.
      window.location.reload()
    } catch (e) { setError(e.message); setBusy(false) }
  }

  return (
    <section style={{ marginTop: 16 }}>
      <h2 style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', margin: '0 0 6px' }}>Uloga računa</h2>
      {family && !role && (
        <p style={muted}>Uloga još nije odabrana. <a href="/odabir-uloge?redirect=%2Fracun" style={{ color: 'var(--blue)' }}>Odaberi ulogu</a></p>
      )}
      {role && <p style={muted}>Ovaj račun: <strong style={{ color: 'var(--text)' }}>{ROLE[role]}</strong></p>}
      {role && linked && (
        <p style={muted}>Ulogu ne možeš mijenjati dok si član obitelji. <a href="/obitelj" style={{ color: 'var(--blue)' }}>Otvori obitelj</a></p>
      )}
      {role && !linked && (
        <button style={small} disabled={busy} onClick={change}>Promijeni u: {ROLE[other]}</button>
      )}
      <ErrorNote>{error}</ErrorNote>
    </section>
  )
}
