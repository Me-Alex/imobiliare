'use client'

import { useEffect, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/auth-context'
import { protectedPageForPath } from '@/lib/auth-gate'
import { saveAuthReturnTarget } from '@/lib/auth-return'

/**
 * Layout gate for /cont and /admin. The Supabase session lives in
 * localStorage (no SSR cookie), so this cannot be a server redirect
 * without bouncing signed-in users; instead the layout withholds the
 * account UI until the session resolves and sends anonymous visitors to
 * /login, preserving the intended page as the auth return target.
 * Role authorization stays in PlatformApp (canAccessAccountPage).
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    if (loading || user) return
    const page = protectedPageForPath(pathname)
    if (page) saveAuthReturnTarget(page)
    router.replace('/login')
  }, [loading, pathname, router, user])

  if (loading || !user) {
    return (
      <main className="mx-auto flex min-h-[50vh] w-full max-w-xl items-center justify-center px-4 py-16">
        <p role="status" className="text-sm text-muted-foreground">
          {loading ? 'Se verifică sesiunea…' : 'Te redirecționăm către autentificare…'}
        </p>
      </main>
    )
  }

  return <>{children}</>
}
