import 'server-only'
import { createHmac, randomInt } from 'node:crypto'

const secret = () => process.env.UNSUBSCRIBE_SECRET || ''

/** Bez ključa za slanje i tajne za otisak kod se ne može izdati ni provjeriti. */
export const codeReady = () => !!process.env.RESEND_API_KEY && !!secret()

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0')
export const isCode = code => typeof code === 'string' && /^\d{6}$/.test(code)
/** Otisak je vezan uz račun, pa isti kod na drugom računu ne vrijedi. */
export const hashCode = (userId, code) => createHmac('sha256', secret()).update(`brisanje:${userId}:${code}`).digest('hex')

/** @returns {Promise<boolean>} je li Resend prihvatio poruku */
export async function sendDeletionCode(to, code) {
  const lines = [
    `Kod za brisanje računa na Maturiraj.hr: ${code}`,
    'Vrijedi 10 minuta i može se iskoristiti jednom. Brisanje je trajno.',
    'Ako ovo nisi zatražio ili zatražila, netko ima pristup tvom računu: nikome ne šalji kod i odmah promijeni lozinku.',
  ]
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Maturiraj <noreply@maturiraj.hr>', to,
        subject: 'Kod za brisanje računa — Maturiraj.hr', // bez koda, da se ne vidi na zaključanom zaslonu
        text: lines.join('\n\n'),
        html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#111"><h2>Brisanje računa</h2><p>Upiši ovaj kod na stranici Moj račun:</p><p style="font-size:30px;font-weight:700;letter-spacing:6px">${code}</p><p>${lines[1]}</p><p style="font-size:13px;color:#555">${lines[2]}</p></div>`,
      }),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) console.error('[account] slanje koda:', res.status)
    return res.ok
  } catch (error) {
    console.error('[account] slanje koda:', error?.name)
    return false
  }
}
