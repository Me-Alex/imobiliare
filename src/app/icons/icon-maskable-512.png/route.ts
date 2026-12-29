import { appIconImage } from '@/lib/app-icon-image'

// Manifest maskable icon (512, full-bleed, safe-zone mark), rendered
// at runtime — no committed PNG binary. See docs/pwa.md.
export const runtime = 'nodejs'

export function GET() {
  return appIconImage(512, true)
}
