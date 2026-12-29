import { appIconImage } from '@/lib/app-icon-image'

// Favicon via Next metadata convention, rendered at runtime from the
// logo geometry (src/lib/app-icon.ts) — no committed PNG binary.
export const runtime = 'nodejs'
export const size = { width: 192, height: 192 }
export const contentType = 'image/png'

export default function Icon() {
  return appIconImage(192)
}
