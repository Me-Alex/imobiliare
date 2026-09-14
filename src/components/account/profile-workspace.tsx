'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { PageState } from '@/components/ui/page-state'
import { InactiveAccountGate } from '@/components/account/inactive-account-gate'
import { useAuth, type AccountProfile } from '@/contexts/auth-context'

const ProfilPage = dynamic(() => import('@/views/profil-page').then(module => module.ProfilPage), {
  loading: () => <PageState compact tone="loading" title="Încărcăm profilul" />,
})

/** Identity-keyed by the parent. Verification errors hide the editor without destroying its draft. */
export function ProfileWorkspace({ active }: { active: boolean }) {
  const { user, profile, profileError } = useAuth()
  const [opened, setOpened] = useState(active)
  const [verifiedProfile, setVerifiedProfile] = useState<AccountProfile | null>(null)
  const verified = Boolean(user && profile?.id === user.id && profile.isActive && !profileError)
  if (verified && verifiedProfile !== profile) setVerifiedProfile(profile)
  if (active && !opened) setOpened(true)
  if (!active && !opened) return null
  return <div hidden={!active} inert={!active} data-profile-workspace>
    <InactiveAccountGate preserveDuringRefresh>
      {!user && <ProfilPage active={active} />}
    </InactiveAccountGate>
    {active && profileError && user && verifiedProfile?.id === user.id && <p role="status" className="mx-auto max-w-3xl px-4 pb-6 text-sm text-muted-foreground sm:px-6">Ciorna este păstrată aici. Reîncearcă verificarea contului pentru a continua editarea.</p>}
    {user && verifiedProfile?.id === user.id && <div hidden={!verified} inert={!verified} data-profile-editor>
      <ProfilPage active={active && verified} profileSnapshot={verifiedProfile} />
    </div>}
  </div>
}
