// app/prijava/page.js
'use client'
import { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { isParentLinkingV2Enabled } from '@/lib/config/featureFlags'
import { prijavaNacin } from '@/lib/auth/prijavaNacin'
import { enabledProviders } from '@/lib/auth/providers'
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
  const [success,  setSuccess]  = useState(null)

  const handleEmailAuth = async () => {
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
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: provider.id,
      options: { redirectTo: `${window.location.origin}/auth/callback?${query}` },
    })
    if (e) { setError(`Prijava ${provider.phrase} nije uspjela.`); setLoading(false) }
    // Redirect se dešava automatski kroz OAuth flow
  }

  const inputStyle = {
    width: '100%',
    padding: '12px 14px',
    borderRadius: 12,
    border: '1px solid rgba(255,255,255,.09)',
    background: 'rgba(255,255,255,.04)',
    color: 'var(--text)',
    fontSize: 14,
    fontFamily: 'var(--fb)',
    outline: 'none',
    transition: 'border-color .15s',
    boxSizing: 'border-box',
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '88px 20px 24px', // mjesto za fiksnu navigaciju
      background: 'radial-gradient(ellipse at 20% 0%, rgba(75,123,255,.14), transparent 30%), radial-gradient(ellipse at 80% 10%, rgba(124,92,252,.10), transparent 26%), var(--bg)',
    }}>
      <div style={{
        width: '100%',
        maxWidth: 420,
        background: 'linear-gradient(160deg, rgba(255,255,255,.04), rgba(255,255,255,.012))',
        border: '1px solid rgba(255,255,255,.08)',
        borderRadius: 28,
        boxShadow: '0 32px 96px rgba(0,0,0,.3)',
        backdropFilter: 'blur(24px)',
        padding: '36px 32px',
      }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div onClick={() => router.push('/')} style={{
            display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: 20,
          }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--blue)', boxShadow: '0 0 14px var(--blue)' }} />
            <span style={{ fontFamily: 'var(--fh)', fontSize: 18, fontWeight: 900, letterSpacing: '-.03em' }}>
              Maturiraj.hr
            </span>
          </div>
          <div style={{ fontFamily: 'var(--fh)', fontSize: 26, fontWeight: 900, letterSpacing: '-.025em', marginBottom: 6 }}>
            {mode === 'login' ? 'Dobrodošao nazad' : 'Kreiraj račun'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
            {mode === 'login'
              ? 'Prijavi se da pristupiš svom planu učenja.'
              : 'Besplatan račun — plan kreiraš odmah.'}
          </div>
        </div>

        {fromInvite && (
          <div style={{
            marginBottom: 14, padding: '10px 12px', borderRadius: 12, textAlign: 'center',
            background: 'rgba(75,123,255,.08)', border: '1px solid rgba(75,123,255,.2)',
            fontSize: 12, color: 'var(--text)', lineHeight: 1.5,
          }}>
            Imaš poziv u obiteljski račun. Prijavi se svojim računom ili otvori novi — svatko ima svoju lozinku.
          </div>
        )}

        {/* Uloga se bira samo pri registraciji; kod prijave je već zapisana. */}
        {canPickRole && mode === 'register' ? (
          <div style={{
            display: 'flex', gap: 3, padding: '4px',
            background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.07)',
            borderRadius: 14, marginBottom: 14,
          }}>
            {[['student','Maturant'], ['parent','Roditelj']].map(([r, lbl]) => (
              <button key={r} onClick={() => setRole(r)}
                style={{
                  flex: 1, padding: '9px', borderRadius: 10, border: 'none',
                  fontFamily: 'var(--fb)', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  transition: 'all .18s',
                  background: role === r ? 'linear-gradient(135deg, rgba(75,123,255,.22), rgba(124,92,252,.16))' : 'transparent',
                  color: role === r ? 'var(--text)' : 'var(--muted)',
                }}
              >{lbl}</button>
            ))}
          </div>
        ) : !isParentLinkingV2Enabled() && (
          <div style={{
            marginBottom: 14, padding: '10px 12px', borderRadius: 12,
            background: 'rgba(192,132,252,.08)', border: '1px solid rgba(192,132,252,.2)',
            fontSize: 12, color: 'var(--muted)', lineHeight: 1.5, textAlign: 'center',
          }}>
            Račun za roditelje — <strong style={{ color: 'var(--text)' }}>uskoro</strong>
          </div>
        )}

        {/* Mode toggle */}
        <div style={{
          display: 'flex', gap: 3, padding: '4px',
          background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.07)',
          borderRadius: 14, marginBottom: 24,
        }}>
          {[['login','Prijava'], ['register','Registracija']].map(([m, lbl]) => (
            <button key={m} onClick={() => { setMode(m); setError(null); setSuccess(null) }}
              style={{
                flex: 1, padding: '9px', borderRadius: 10, border: 'none',
                fontFamily: 'var(--fb)', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                transition: 'all .18s',
                background: mode === m ? 'linear-gradient(135deg, rgba(75,123,255,.22), rgba(124,92,252,.16))' : 'transparent',
                color: mode === m ? 'var(--text)' : 'var(--muted)',
              }}
            >{lbl}</button>
          ))}
        </div>

        {/* Društvene prijave */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
          {enabledProviders().map(provider => (
            <button
              key={provider.id}
              onClick={() => handleOAuth(provider)}
              disabled={loading}
              style={{
                width: '100%', padding: '12px', borderRadius: 14,
                border: '1px solid rgba(255,255,255,.1)',
                background: 'rgba(255,255,255,.05)',
                color: 'var(--text)', fontSize: 14, fontWeight: 700,
                cursor: loading ? 'not-allowed' : 'pointer',
                fontFamily: 'var(--fb)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                transition: 'all .15s',
              }}
            >
              <ProviderIcon id={provider.id} />
              Nastavi s {provider.phrase}
            </button>
          ))}
        </div>

        {/* Separator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,.07)' }} />
          <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>ILI</span>
          <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,.07)' }} />
        </div>

        {/* Form */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {mode === 'register' && (
            <input
              type="text"
              placeholder="Ime i prezime"
              aria-label="Ime i prezime"
              autoComplete="name"
              value={name}
              onChange={e => setName(e.target.value)}
              style={inputStyle}
              onFocus={e => e.target.style.borderColor = 'rgba(75,123,255,.5)'}
              onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,.09)'}
            />
          )}
          <input
            type="email"
            placeholder="Email adresa"
            aria-label="Email adresa"
            autoComplete="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            style={inputStyle}
            onFocus={e => e.target.style.borderColor = 'rgba(75,123,255,.5)'}
            onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,.09)'}
          />
          <input
            type="password"
            placeholder="Lozinka"
            aria-label="Lozinka"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            value={password}
            onChange={e => setPassword(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleEmailAuth()}
            style={inputStyle}
            onFocus={e => e.target.style.borderColor = 'rgba(75,123,255,.5)'}
            onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,.09)'}
          />
        </div>

        {/* Error / Success */}
        {error && (
          <div style={{
            marginTop: 12, padding: '10px 14px', borderRadius: 12,
            background: 'rgba(248,113,113,.08)', border: '1px solid rgba(248,113,113,.2)',
            fontSize: 12, color: '#f87171', lineHeight: 1.5,
          }}>{error}</div>
        )}
        {success && (
          <div style={{
            marginTop: 12, padding: '10px 14px', borderRadius: 12,
            background: 'rgba(62,207,110,.08)', border: '1px solid rgba(62,207,110,.2)',
            fontSize: 12, color: 'var(--green)', lineHeight: 1.5,
          }}>{success}</div>
        )}

        {/* Submit */}
        <button
          onClick={handleEmailAuth}
          disabled={loading}
          style={{
            width: '100%', marginTop: 16, padding: '13px',
            borderRadius: 14, border: 'none',
            background: loading ? 'rgba(75,123,255,.4)' : 'linear-gradient(135deg, var(--blue), var(--violet))',
            color: '#fff', fontSize: 14, fontWeight: 800,
            cursor: loading ? 'not-allowed' : 'pointer',
            fontFamily: 'var(--fb)',
            boxShadow: loading ? 'none' : '0 8px 24px rgba(75,123,255,.3)',
            transition: 'all .15s',
          }}
        >
          {loading ? 'Učitavanje...' : mode === 'login' ? 'Prijavi se →' : 'Kreiraj račun →'}
        </button>

        <div style={{ marginTop: 18, textAlign: 'center', fontSize: 11, color: 'var(--muted)' }}>
          Registracijom prihvaćaš uvjete korištenja.
          {mode === 'login' && (
            <span> · <span
              onClick={() => setMode('register')}
              style={{ color: 'var(--blue)', cursor: 'pointer', fontWeight: 700 }}
            >Nemam račun</span></span>
          )}
        </div>

        {mode === 'login' && (
          <div style={{ marginTop: 12, textAlign: 'center' }}>
            <span
              onClick={() => router.push('/zaboravljena-lozinka')}
              style={{ fontSize: 12, color: 'var(--muted)', cursor: 'pointer', fontWeight: 600, transition: 'color .15s' }}
              onMouseEnter={e => e.target.style.color = 'var(--text)'}
              onMouseLeave={e => e.target.style.color = 'var(--muted)'}
            >
              Zaboravljena lozinka?
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

export default function PrijavaPage() {
  return (<Suspense><PrijavaContent /></Suspense>)
}
