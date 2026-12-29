import { appIconImage } from '@/lib/app-icon-image'

// Apple touch icon via Next metadata convention (full-bleed mark),
// rendered at runtime — no committed PNG binary.
export const runtime = 'nodejs'
export const size = { width: 180, height: 180 }
export const contentType = 'image/png'

export default function AppleIcon() {
  return appIconImage(180, true)
}
