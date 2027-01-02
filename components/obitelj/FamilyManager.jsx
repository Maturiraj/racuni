'use client'

import { useCallback, useEffect, useState } from 'react'
import { familyFetch } from '@/lib/family/client'
import { INVITE_PREFIX } from '@/lib/auth/redirects'
import ParentAccess from './ParentAccess'
import { ErrorNote, button, ghost, input, muted, small } from './ui'

const ROLE = { parent: 'Roditelj', student: 'Student' }

/** Obiteljski račun i popis roditelja s uvidom. Promjena u jednom osvježi drugi. */
export default function FamilyManager({ onChange }) {
  const [membersVersion, setMembersVersion] = useState(0)
  const [accessVersion, setAccessVersion] = useState(0)
  return (
    <>
      <Members key={`m${membersVersion}`} onChange={onChange} onRemove={() => setAccessVersion(v => v + 1)} />
      {/* Ukidanje uvida briše i pozive na čekanju, pa se i članovi učitavaju iznova. */}
      <ParentAccess key={`a${accessVersion}`} onChange={() => { setMembersVersion(v => v + 1); onChange?.() }} />
    </>
  )
}

/** Članovi, pozivi i izlazak iz obiteljskog računa. Isti za roditelja i studenta. */
function Members({ onChange, onRemove }) {
  const [family, setFamily] = useState(null)
  const [link, setLink] = useState(null)
  const [copied, setCopied] = useState(false)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    try { setFamily(await familyFetch('/api/family')) } catch (e) { setError(e.message) }
  }, [])

  useEffect(() => {
    let active = true
    familyFetch('/api/family')
      .then(data => { if (active) setFamily(data) })
      .catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [])

  const run = async (action) => {
    setBusy(true); setError(null)
    try {
      await action()
      await load()
      onChange?.()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const createInvite = () => run(async () => {
    const to = email.trim()
    const invite = await familyFetch('/api/family/invites', { method: 'POST', body: { email: to } })
    if (to && !invite.emailed) setError('Email nije poslan. Pošalji link ručno.')
    if (invite.emailed) setEmail('')
    setLink({ id: invite.id, sentTo: invite.emailed ? to : null, url: `${window.location.origin}${INVITE_PREFIX}${invite.token}` })
    setCopied(false)
  })
  const cancelInvite = id => run(async () => {
    await familyFetch(`/api/family/invites?id=${id}`, { method: 'DELETE' })
    if (link?.id === id) setLink(null)
  })
  const remove = (member) => {
    const question = member.is_me
      ? 'Napustiti obiteljski račun? Prestaju zajednički plan i roditeljski uvid.'
      : `Ukloniti člana ${member.name}? Prestaju zajednički plan i uvid u napredak.`
    if (!window.confirm(question)) return
    run(async () => {
      await familyFetch(`/api/family?user_id=${member.user_id}`, { method: 'DELETE' })
      setLink(null)
      onRemove()
    })
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(link.url); setCopied(true) }
    catch { setError('Kopiranje nije uspjelo. Označi link i kopiraj ga ručno.') }
  }

  if (!family) return error ? <ErrorNote>{error}</ErrorNote> : <p style={muted}>Učitavanje…</p>

  const isParent = family.role === 'parent'
  const invitee = isParent ? 'studenta' : 'roditelja'

  return (
    <div>
      <p style={{ ...muted, marginTop: 0 }}>
        Svaki član ima svoju prijavu i lozinku, a plan je zajednički. Roditelj vidi aktivnost i
        napredak, ali ne odgovore ni razgovore s AI profesorom.
      </p>

      {family.members.map(m => (
        <div key={m.user_id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,.07)' }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{m.name}{m.is_me && ' (ti)'}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{ROLE[m.role]}</div>
          </div>
          {(m.is_me || (isParent && m.role === 'student')) && (
            <button style={small} disabled={busy} onClick={() => remove(m)}>{m.is_me ? 'Napusti' : 'Ukloni'}</button>
          )}
        </div>
      ))}

      {family.invites.map(i => (
        <div key={i.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 0' }}>
          <span style={muted}>Poziv za: {ROLE[i.role].toLowerCase()} · vrijedi do {new Date(i.expires_at).toLocaleDateString('hr-HR')}</span>
          <button style={small} disabled={busy} onClick={() => cancelInvite(i.id)}>Opozovi</button>
        </div>
      ))}

      <ErrorNote>{error}</ErrorNote>

      {link && (
        <div style={{ margin: '14px 0' }}>
          <p style={muted}>{link.sentTo && <strong style={{ color: 'var(--text)' }}>Poslano na {link.sentTo}. </strong>}Pošalji ovaj link osobi koju pozivaš. Prikazuje se samo sada, vrijedi 7 dana i može se iskoristiti jednom.</p>
          <input readOnly value={link.url} aria-label="Link poziva" onFocus={e => e.target.select()}
            style={{ ...input, fontSize: 12 }} />
          <button style={ghost} onClick={copy}>{copied ? 'Kopirano ✓' : 'Kopiraj link'}</button>
        </div>
      )}

      <form onSubmit={e => { e.preventDefault(); createInvite() }} style={{ marginTop: 14 }}>
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="off"
          aria-label={`Email ${invitee} (nije obavezno)`} placeholder={`Email ${invitee} (nije obavezno)`} style={input} />
        <button type="submit" style={button} disabled={busy}>
          {busy ? 'Učitavanje…' : email.trim() ? 'Pošalji poziv emailom' : `Izradi link za ${invitee}`}
        </button>
      </form>
    </div>
  )
}
