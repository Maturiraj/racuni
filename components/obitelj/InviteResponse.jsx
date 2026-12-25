'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { familyFetch } from '@/lib/family/client'
import { INVITE_PREFIX, PARENT_HOME } from '@/lib/auth/redirects'
import { ErrorNote, Screen, button, ghost, muted } from './ui'

const URL_RESPOND = '/api/family/invites/respond'

export default function InviteResponse({ token }) {
  const [invite, setInvite] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [declined, setDeclined] = useState(false)
  const here = INVITE_PREFIX + token

  useEffect(() => {
    let active = true
    familyFetch(URL_RESPOND, { method: 'POST', body: { token, decision: 'preview' } })
      .then(data => { if (active) setInvite(data) })
      .catch(e => { if (active) setError(e) })
    return () => { active = false }
  }, [token])

  const decide = async (decision) => {
    setBusy(true); setError(null)
    try {
      const result = await familyFetch(URL_RESPOND, { method: 'POST', body: { token, decision } })
      if (result.status === 'declined') { setDeclined(true); return }
      window.location.assign(result.role === 'parent' ? PARENT_HOME : '/obitelj')
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  // Poziv se često otvori u pregledniku u kojem je već prijavljena druga osoba.
  const switchAccount = async () => {
    await createClient().auth.signOut({ scope: 'local' })
    window.location.assign(`/prijava?redirect=${encodeURIComponent(here)}`)
  }

  const isStudent = invite?.role === 'student'
  return (
    <Screen title="Poziv u obiteljski račun">
      {declined ? <p style={muted}>Poziv je odbijen. Ništa nije povezano.</p> : invite?.is_own ? (
        <p style={muted}>Ovo je tvoj poziv. Pošalji link osobi koju pozivaš; ona ga otvara svojim računom.</p>
      ) : invite && (
        <>
          <p style={{ ...muted, color: 'var(--text)', fontSize: 15 }}>
            <strong>{invite.inviter_name}</strong> te poziva kao {isStudent ? 'studenta' : 'roditelja'}.
          </p>
          {isStudent ? (
            <p style={muted}>
              Prihvaćanjem dopuštaš da tvoju aktivnost, napredak i ciljeve {invite.parents.length > 1 ? 'vide' : 'vidi'}:{' '}
              <strong style={{ color: 'var(--text)' }}>{invite.parents.join(', ')}</strong>. Ne vide se tvoji odgovori ni
              razgovori s AI profesorom. Pristanak možeš povući u svakom trenutku na stranici Obitelj.
            </p>
          ) : (
            <p style={muted}>Prihvaćanjem dobivaš uvid u aktivnost, napredak i ciljeve te zajednički plan.</p>
          )}
          <div style={{ display: 'grid', gap: 10, marginTop: 18 }}>
            <button style={button} disabled={busy} onClick={() => decide('accept')}>Prihvati</button>
            <button style={ghost} disabled={busy} onClick={() => decide('decline')}>Odbij</button>
          </div>
        </>
      )}
      {!invite && !error && <p style={muted}>Učitavanje…</p>}
      <ErrorNote>{error?.message}</ErrorNote>
      {error?.code === 'FAMILY_ROLE_MISMATCH' && (
        <p style={muted}><a href={`/odabir-uloge?redirect=${encodeURIComponent(here)}`} style={{ color: 'var(--blue)' }}>Promijeni ulogu ovog računa</a></p>
      )}
      {error?.code === 'FAMILY_ALREADY_MEMBER' && (
        <p style={muted}><a href="/obitelj" style={{ color: 'var(--blue)' }}>Otvori moju obitelj</a></p>
      )}
      {!declined && (
        <button style={{ ...ghost, marginTop: 14, fontSize: 12 }} onClick={switchAccount}>Prijavi se drugim računom</button>
      )}
    </Screen>
  )
}
