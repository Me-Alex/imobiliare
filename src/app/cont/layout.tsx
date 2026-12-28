import type { ReactNode } from 'react'
import { AuthGate } from '@/components/account/auth-gate'

export default function ContLayout({ children }: { children: ReactNode }) {
  return <AuthGate>{children}</AuthGate>
}
