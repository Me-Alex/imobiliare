'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { PageState } from '@/components/ui/page-state'
import { InactiveAccountGate } from '@/components/account/inactive-account-gate'
import { useAuth, type AccountProfile } from '@/contexts/auth-context'

const DealRoomPage = dynamic(() => import('@/views/deal-room-page').then(module => module.DealRoomPage), {
  loading: () => <PageState compact tone="loading" title="Încărcăm tranzacțiile" />,
})

/** Kept only for this signed-in identity; hidden editors cannot issue new requests. */
export function TransactionAccountWorkspace({ active }: { active: boolean }) {
  const { user, profile, profileError, loading } = useAuth()
  const [opened, setOpened] = useState(active)
  const [verifiedProfile, setVerifiedProfile] = useState<AccountProfile | null>(null)
  const verified = Boolean(user && profile?.id === user.id && profile.isActive && !profileError && !loading)
  if (verified && verifiedProfile !== profile) setVerifiedProfile(profile)
  if (active && !opened) setOpened(true)
  if (!active && !opened) return null

  return <div hidden={!active} inert={!active} data-transaction-account-workspace>
    <InactiveAccountGate>
      {!user && <DealRoomPage active={active} />}
    </InactiveAccountGate>
    {active && profileError && user && verifiedProfile?.id === user.id && <p role="status" className="mx-auto max-w-3xl px-4 pb-6 text-sm text-muted-foreground sm:px-6">Modificările tale sunt păstrate. Reîncearcă verificarea contului pentru a continua.</p>}
    {user && verifiedProfile?.id === user.id && <div hidden={!verified} inert={!verified} data-transaction-editor>
      <DealRoomPage active={active && verified} profileSnapshot={verifiedProfile} />
    </div>}
  </div>
}
