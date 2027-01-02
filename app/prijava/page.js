// app/prijava/page.js
'use client'
import styles from './prijava.module.css'
import { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { isParentLinkingV2Enabled } from '@/lib/config/featureFlags'
import { prijavaNacin } from '@/lib/auth/prijavaNacin'
import { enabledProviders, oauthOptions } from '@/lib/auth/providers'
import { continueUrl, isInvitePath, safeRedirect } from '@/lib/auth/redirects'
import ProviderIcon from '@/components/auth/ProviderIcon'


function PrijavaContent() {
  const router      = useRouter()
  const params      = useSearchParams()
  const redirect    = safeRedirect(params.get('redirect'))
  const fromInvite  = isInvitePath(redirect)
  const supabase    = createClient()
  // Uz poziv u obitelj ulogu određuje sam poziv, pa se ovdje ne bira.
  const canPickRole = isParentLinkingV2Enabled() && !fromInvite

  const [mode,     setMode]     = useState(() => prijavaNacin(params)) // 'login' | 'register'
  const [role,     setRole]     = useState('student') // 'student' | 'parent'
  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [name,     setName]     = useState('')
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState(params.get('error') ? 'Prijava nije dovršena. Pokušaj ponovno.' : null)
  const [pendingProvider, setPendingProvider] = useState(null)
  const [visible, setVisible] = useState(false)
  const providers = enabledProviders()
  const register = mode === 'register'

  const handleEmailAuth = async () => {
    if (loading) return
    if (!email || !password) { setError('Upiši email i lozinku.'); return }
    setLoading(true); setError(null)
    try {
      if (mode === 'register') {
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || window.location.origin
        const { error: e } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: name, ...(fromInvite ? {} : { role: canPickRole ? role : 'student' }) },
            emailRedirectTo: `${appUrl}/auth/callback?redirect=${encodeURIComponent(redirect)}`,
          },
        })
        if (e) throw e
        router.push(`/auth/confirm?email=${encodeURIComponent(email)}`)
      } else {
        const { error: e } = await supabase.auth.signInWithPassword({ email, password })
        if (e) throw e
        // Puna navigacija: server čita svježu sesiju i odlučuje kamo dalje.
        window.location.assign(continueUrl(redirect))
        return
      }
    } catch (e) {
      const msg = e?.message || 'Greška. Pokušaj ponovno.'
      setError(
        msg.includes('Invalid login') ? 'Pogrešan email ili lozinka.' :
        msg.includes('already registered') ? 'Email je već registriran.' :
        msg.includes('Password should be') ? 'Lozinka mora imati barem 6 znakova.' :
        msg
      )
    } finally {
      setLoading(false)
    }
  }

  const handleOAuth = async (provider) => {
    setLoading(true); setError(null)
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      setError(`${provider.label} prijava nije konfigurirana za lokalni Supabase. Za lokalni test odaberi Registracija i koristi email i lozinku.`)
      setLoading(false)
      return
    }
    const query = new URLSearchParams({ redirect })
    if (mode === 'register' && canPickRole) query.set('uloga', role)
    setPendingProvider(provider.id)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: provider.id,
        options: oauthOptions(provider.id, `${window.location.origin}/auth/callback?${query}`),
      })
      if (error) throw error
    } catch {
      setError(`Prijava ${provider.phrase} nije uspjela. Pokušaj ponovno ili upotrijebi e-poštu.`)
      setPendingProvider(null)
      setLoading(false)
    }
  }

  const toggle = (choices, current, select, label) => (
    <div role="group" aria-label={label} className={styles.toggle}>
      {choices.map(([value, text]) => (
        <button key={value} type="button" disabled={loading} aria-pressed={value === current}
          onClick={() => select(value)}>{text}</button>
      ))}
    </div>
  )

  return (
    <div className={styles.screen}>
      <section className={styles.card} aria-labelledby="login-title">
        <a className={styles.brand} href="/">Maturiraj.hr</a>
        <h1 id="login-title">{register ? 'Otvori račun' : 'Dobro došli'}</h1>
        <p className={styles.intro}>{fromInvite
          ? 'Za prihvaćanje obiteljskog poziva koristi svoj račun.'
          : register ? 'Odaberi kako želiš otvoriti besplatan račun.'
            : 'Odaberi kako se želiš prijaviti.'}</p>
        {toggle([['login','Prijava'], ['register','Registracija']], mode, value => {
          if (value === mode) return
          setMode(value)
          setPassword('')
          setVisible(false)
          setError(null)
        }, 'Pristup računu')}
        {register && !fromInvite && !canPickRole && (
          <p className={styles.intro}>Trenutačno se mogu registrirati samo maturanti.</p>
        )}
        {register && canPickRole && toggle([['student','Maturant'], ['parent','Roditelj']], role, setRole, 'Uloga')}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {providers.length > 0 && <>
          <div className={styles.methods}>
            {providers.map(provider => (
              <button type="button" key={provider.id} disabled={loading} onClick={() => handleOAuth(provider)}>
                <ProviderIcon id={provider.id} size={21} />
                <span>{pendingProvider === provider.id ? 'Povezivanje…' : `Nastavi s ${provider.phrase}`}</span>
              </button>
            ))}
          </div>
          <div className={styles.divider}>ili e-poštom</div>
        </>}
        <form onSubmit={event => { event.preventDefault(); handleEmailAuth() }}>
          {register && <label>Ime i prezime
            <input autoComplete="name" value={name} onChange={e => setName(e.target.value)} />
          </label>}
          <label>Adresa e-pošte
            <input type="email" autoComplete="email" required placeholder="ime@primjer.hr"
              value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          <div className={styles.password}>
            <label htmlFor="lozinka">Lozinka</label>
            <input id="lozinka" required type={visible ? 'text' : 'password'}
              autoComplete={register ? 'new-password' : 'current-password'}
              value={password} onChange={e => setPassword(e.target.value)} />
            <button type="button" aria-controls="lozinka" onClick={() => setVisible(!visible)}>
              {visible ? 'Sakrij' : 'Prikaži'}
            </button>
          </div>
          {!register && <a className={styles.recover} href="/zaboravljena-lozinka">Zaboravljena lozinka?</a>}
          <button type="submit" className={styles.submit} disabled={loading}>
            {loading && !pendingProvider ? 'Pričekaj…' : register ? 'Otvori račun' : 'Prijavi se'}
          </button>
        </form>
        {register && <p className={styles.terms}>Registracijom prihvaćaš uvjete korištenja.</p>}
      </section>
    </div>
  )
}

export default function PrijavaPage() {
  return (<Suspense><PrijavaContent /></Suspense>)
}
