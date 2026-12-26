// Mali zajednički elementi za /obitelj, /obitelj/poziv i /odabir-uloge.
export const button = {
  width: '100%', padding: '12px', borderRadius: 13, border: 'none',
  background: 'linear-gradient(135deg, var(--blue), var(--violet))',
  color: '#fff', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'var(--fb)',
}
export const ghost = {
  ...button, border: '1px solid rgba(255,255,255,.12)',
  background: 'rgba(255,255,255,.04)', color: 'var(--text)',
}
export const small = { ...ghost, width: 'auto', padding: '6px 12px', fontSize: 12, borderRadius: 9 }
export const input = {
  width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 11, marginBottom: 8,
  border: '1px solid rgba(255,255,255,.12)', background: 'rgba(255,255,255,.04)',
  color: 'var(--text)', fontSize: 14, fontFamily: 'var(--fb)',
}
export const muted = { fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }

export function Screen({ title, children }) {
  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '88px 20px 24px', background: 'var(--bg)' }}>
      <div style={{
        width: '100%', maxWidth: 480, borderRadius: 28, padding: '32px 28px',
        background: 'rgba(255,255,255,.03)', border: '1px solid rgba(255,255,255,.08)',
      }}>
        <h1 style={{ fontFamily: 'var(--fh)', fontSize: 24, fontWeight: 900, margin: '0 0 14px', color: 'var(--text)' }}>{title}</h1>
        {children}
      </div>
    </main>
  )
}

export function ErrorNote({ children }) {
  if (!children) return null
  return (
    <div role="alert" style={{
      margin: '12px 0', padding: '10px 14px', borderRadius: 12, fontSize: 13, color: '#f87171',
      background: 'rgba(248,113,113,.08)', border: '1px solid rgba(248,113,113,.2)',
    }}>{children}</div>
  )
}
