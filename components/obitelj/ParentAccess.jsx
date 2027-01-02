'use client'

import { useEffect, useState } from 'react'
import { familyFetch } from '@/lib/family/client'
import { ErrorNote, muted, small } from './ui'

const API = '/api/family/links'

/** Učenik vidi tko ima uvid u njegov napredak i može ga ukinuti. Bez veza se ne prikazuje. */
export default function ParentAccess({ onChange }) {
  const [links, setLinks] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [removed, setRemoved] = useState(null)

  useEffect(() => {
    let active = true
    familyFetch(API)
      .then(data => { if (active) setLinks(data) })
      .catch(() => { if (active) setError('Popis roditelja s uvidom trenutačno nije dostupan.') })
    return () => { active = false }
  }, [])

  const remove = async (link) => {
    if (!window.confirm(`Ukinuti uvid: ${link.name}? Više neće vidjeti tvoju aktivnost, napredak ni ciljeve. Zajednički plan, ako ga imate, ostaje, a tvoji neiskorišteni pozivi roditeljima prestaju vrijediti.`)) return
    setBusy(true); setError(null); setRemoved(null)
    try {
      const done = await familyFetch(`${API}?id=${link.id}`, { method: 'DELETE' })
      if (!done) {
        // Popis na ekranu je zastario; veza je možda ponovno stvorena.
        setLinks(await familyFetch(API))
        setError('Popis se u međuvremenu promijenio. Provjeri ga i pokušaj ponovno.')
        return
      }
      setLinks(current => current.filter(l => l.id !== link.id))
      setRemoved(link.name)
      onChange?.()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  if (!links.length && !error && !removed) return null
  return (
    <section style={{ marginTop: 24 }}>
      <h2 style={{ fontSize: 15, fontWeight: 800, margin: '0 0 4px', color: 'var(--text)' }}>Tko vidi moj napredak</h2>
      {links.map(l => (
        <div key={l.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,.07)' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', overflowWrap: 'anywhere' }}>{l.name}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>od {new Date(l.linked_at).toLocaleDateString('hr-HR')}</div>
          </div>
          <button style={{ ...small, flexShrink: 0 }} disabled={busy} onClick={() => remove(l)} aria-label={`Ukini uvid: ${l.name}`}>Ukini uvid</button>
        </div>
      ))}
      {removed && <p role="status" style={muted}>Uvid je ukinut: {removed}.</p>}
      <ErrorNote>{error}</ErrorNote>
    </section>
  )
}
