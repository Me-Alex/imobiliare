import { appIconImage } from '@/lib/app-icon-image'

// Manifest icon (512), rendered at runtime — no committed PNG binary.
// URL unchanged from the static-asset version; see docs/pwa.md.
export const runtime = 'nodejs'

export function GET() {
  return appIconImage(512)
}
