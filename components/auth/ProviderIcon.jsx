export default function ProviderIcon({ id, size = 18 }) {
  if (id === 'google') return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20H24v8h11.3C33.6 32.6 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l6-6C34.5 6.2 29.5 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-4z"/>
      <path fill="#FF3D00" d="M6.3 14.7l7 5.1C15.1 16.1 19.2 13 24 13c3 0 5.8 1.1 7.9 3l6-6C34.5 6.2 29.5 4 24 4 16.3 4 9.7 8.5 6.3 14.7z"/>
      <path fill="#4CAF50" d="M24 44c5.2 0 10-1.9 13.7-5l-6.3-5.4C29.5 35.3 26.9 36 24 36c-5.2 0-9.6-3.4-11.2-8l-6.9 5.3C9.5 39.4 16.3 44 24 44z"/>
      <path fill="#1976D2" d="M43.6 20H24v8h11.3c-.8 2.3-2.3 4.3-4.3 5.6l6.3 5.4C41.2 35.3 44 30 44 24c0-1.3-.1-2.7-.4-4z"/>
    </svg>
  )
  if (id === 'facebook') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#1877F2"/>
      <path fill="#fff" d="M13.4 24v-8.6h2.9l.5-3.4h-3.4V9.8c0-.9.5-1.8 1.9-1.8h1.6V5.100s-1.400-.2-2.700-.2c-2.700 0-4.500 1.700-4.500 4.700V12H6.700v3.400h3V24z"/>
    </svg>
  )
  if (id === 'azure') return (
    <svg width={size} height={size} viewBox="0 0 21 21" aria-hidden="true">
      {['#f25022','#7fba00','#00a4ef','#ffb900'].map((fill,i) =>
        <rect key={fill} x={i % 2 * 11} y={i > 1 ? 11 : 0} width="10" height="10" fill={fill} />
      )}
    </svg>
  )
  if (id !== 'discord') return null
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="4" width="22" height="16" rx="7" fill="#5865F2"/>
      <circle cx="8.700" cy="12" r="2" fill="#fff"/>
      <circle cx="15.300" cy="12" r="2" fill="#fff"/>
    </svg>
  )
}
