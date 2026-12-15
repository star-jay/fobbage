import { useEffect, useRef } from 'react'
import QRCode from 'qrcode'

export const AVATARS = ['coral', 'yellow', 'mint', 'sky', 'lilac'] as const

export function Avatar({ name, color }: { name: string; color: string }) {
  return (
    <span className={`avatar ${AVATARS.includes(color as never) ? color : 'coral'}`} aria-hidden="true">
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}

const LETTER_COLORS = ['var(--coral)', 'var(--yellow)', 'var(--mint)', 'var(--sky)', 'var(--lilac)']
export const letterColor = (i: number) => LETTER_COLORS[i % LETTER_COLORS.length]
/** A, B, ... Z, then Z2, Z3 for very big games. Same on the TV and the phones. */
export const letter = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `Z${i - 24}`)

export function QR({ value, label }: { value: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (ref.current) {
      QRCode.toCanvas(ref.current, value, { width: 320, margin: 0, color: { dark: '#17142B', light: '#FFF8EC' } })
    }
  }, [value])
  return (
    <div className="qr">
      <canvas ref={ref} role="img" aria-label={label} />
    </div>
  )
}

export function Waking({ offline }: { offline: boolean }) {
  if (!offline) return null
  return <div className="banner" role="status">Waking the server up&hellip; this can take half a minute.</div>
}

export function ErrorBox({ message }: { message?: string | null }) {
  if (!message) return null
  return <div className="error" role="alert">{message}</div>
}

export function Wordmark({ to = '/' }: { to?: string }) {
  return <a className="wordmark" href={to}>fobbage</a>
}
