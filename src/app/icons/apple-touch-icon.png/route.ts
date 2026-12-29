import { appIconImage } from '@/lib/app-icon-image'

// Apple touch icon (180, full-bleed), rendered at runtime — no
// committed PNG binary. src/app/apple-icon.tsx serves the same mark
// via the Next metadata convention; this keeps the /icons/ URL that
// the manifest-era layout referenced. See docs/pwa.md.
export const runtime = 'nodejs'

export function GET() {
  return appIconImage(180, true)
}
