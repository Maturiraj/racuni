'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { familyFetch } from '@/lib/family/client'
import { continueUrl } from '@/lib/auth/redirects'
import { ErrorNote, Screen, button, ghost, muted } from './ui'

export default function RolePicker() {
  const redirect = useSearchParams().get('redirect')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const pick = async (role) => {
    setBusy(true); setError(null)
    try {
      await familyFetch('/api/account/role', { method: 'POST', body: { role } })
      window.location.assign(continueUrl(redirect))
    } catch (e) { setError(e.message); setBusy(false) }
  }

  return (
    <Screen title="Tko koristi ovaj račun?">
      <p style={muted}>Svaka osoba ima svoj račun. Kasnije ih možete povezati u obiteljski račun.</p>
      <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
        <button style={button} disabled={busy} onClick={() => pick('student')}>Ja sam student / maturant</button>
        <button style={ghost} disabled={busy} onClick={() => pick('parent')}>Ja sam roditelj</button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </Screen>
  )
}
