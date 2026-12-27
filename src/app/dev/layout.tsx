import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

/**
 * Preview routes under /dev use mock data for visual review only.
 * They must never be reachable in production unless explicitly enabled
 * with NEXT_PUBLIC_ENABLE_DEV_PREVIEWS=true (e.g. a staging deployment).
 */
export default function DevPreviewLayout({ children }: { children: ReactNode }) {
  const previewsEnabled =
    process.env.NODE_ENV !== 'production' ||
    process.env.NEXT_PUBLIC_ENABLE_DEV_PREVIEWS === 'true'

  if (!previewsEnabled) {
    notFound()
  }

  return children
}
