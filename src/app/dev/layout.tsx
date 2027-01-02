import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

// Design previews under /dev are only available in local development.
export const dynamic = 'force-dynamic'

export default function DevLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV !== 'development') notFound()
  return <>{children}</>
}
