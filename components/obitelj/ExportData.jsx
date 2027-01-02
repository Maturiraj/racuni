'use client'

import { useState } from 'react'
import { ErrorNote, ghost, muted } from './ui'

/** Preuzimanje svih podataka računa kao JSON datoteke. */
export default function ExportData() {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState(null)

  const download = async () => {
    setBusy(true); setDone(false); setError(null)
    try {
      const res = await fetch('/api/account/export', { cache: 'no-store' })
      if (!res.ok) throw new Error()
      const text = await res.text()
      JSON.parse(text) // prekinut prijenos ne spremamo kao potpun izvoz
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `maturiraj-moji-podaci-${new Date().toISOString().slice(0, 10)}.json`
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setDone(true)
    } catch {
      setError('Preuzimanje nije uspjelo. Pokušaj ponovno.')
    } finally { setBusy(false) }
  }

  return (
    <section style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid rgba(255,255,255,.08)' }}>
      <h2 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 6px', color: 'var(--text)' }}>Moji podaci</h2>
      <p style={{ ...muted, margin: '0 0 12px' }}>
        Preuzmi sve što je spremljeno uz tvoj račun: profil, planove, rezultate, napredak i postavke. Datoteka je u formatu JSON.
      </p>
      <button style={ghost} disabled={busy} onClick={download}>{busy ? 'Pripremam…' : 'Preuzmi moje podatke'}</button>
      {done && <p role="status" style={{ ...muted, margin: '10px 0 0' }}>Preuzimanje je pokrenuto.</p>}
      <ErrorNote>{error}</ErrorNote>
    </section>
  )
}
