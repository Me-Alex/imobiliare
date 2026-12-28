import { getPageForPath } from '@/lib/route-config'
import type { PageKey } from '@/store/slices/navigation'

/**
 * Layout-level auth gate mapping. Auth is client-side Supabase
 * (localStorage session, no SSR cookies), so the gate runs in the
 * /cont and /admin layouts on the client: an unauthenticated visitor is
 * sent to /login with the intended page saved as the return target,
 * reusing the existing sessionStorage auth-return flow.
 */
export function protectedPageForPath(pathname: string): PageKey | null {
  if (pathname === '/cont' || pathname.startsWith('/cont/')) {
    return getPageForPath(pathname) ?? 'dashboard'
  }
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return 'admin'
  }
  return null
}
