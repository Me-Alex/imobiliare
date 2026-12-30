import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { getSharedTenantProfileServer } from '@/lib/tenant-profile-server'
import { TENANT_PROFILE_HONESTY } from '@/lib/tenant-profile'

export const dynamic = 'force-dynamic'

/**
 * Shared tenant profile (Phase 44). Bearer-link page: noindex, no
 * canonical, no OpenGraph data — the token is the only credential and
 * the page shows exactly the fields the renter explicitly selected.
 * Inactive/expired/revoked/unknown links all render the same neutral
 * state (no probing oracle).
 */
export const metadata: Metadata = {
  title: 'Profil de chiriaș partajat | HQS Imobiliare',
  description: 'Profil de chiriaș partajat prin link, cu câmpurile alese explicit de proprietarul profilului.',
  robots: { index: false, follow: false },
}

interface TenantShareRouteProps {
  params: Promise<{ token: string }>
}

export default async function SharedTenantProfilePage({ params }: TenantShareRouteProps) {
  const { token } = await params
  const shared = await getSharedTenantProfileServer(token)

  return (
    <>
      <PublicHeader />
      <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold">Profil de chiriaș</h1>
        {shared ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {TENANT_PROFILE_HONESTY}
            </p>
            <dl className="mt-8 divide-y border-y">
              {shared.entries.map((entry) => (
                <div key={entry.field} className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:gap-4">
                  <dt className="text-sm font-medium text-muted-foreground">{entry.label}</dt>
                  <dd className="min-w-0 break-words text-sm">{entry.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-sm text-muted-foreground">
              Vezi doar câmpurile pe care chiriașul a ales să le partajeze prin
              acest link. Restul profilului rămâne privat.
            </p>
          </>
        ) : (
          <div className="mt-8 border-y py-8">
            <p className="font-medium">Acest link nu este activ.</p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Linkul poate fi expirat, dezactivat sau înlocuit de proprietarul
              profilului. Cere-i un link nou dacă mai ai nevoie de profil.
            </p>
            <Link href="/" className="mt-4 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
              Înapoi la pagina principală
            </Link>
          </div>
        )}
      </main>
      <PublicFooter />
    </>
  )
}
