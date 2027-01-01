import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { getSharedItineraryServer } from '@/lib/viewing-itinerary-share-server'
import { ITINERARY_HONESTY } from '@/lib/viewing-itinerary-share'
import { formatDateRO, getWeekdayRO } from '@/lib/utils'

export const dynamic = 'force-dynamic'

/**
 * Shared viewing itinerary (Phase 114). Bearer-link page: noindex, no
 * canonical, no OpenGraph data. Read-only snapshot; inactive/expired/
 * revoked/unknown links all render the same neutral state.
 */
export const metadata: Metadata = {
  title: 'Itinerar de vizionări partajat | HQS Imobiliare',
  description: 'Itinerar de vizionări partajat prin link, doar pentru citire.',
  robots: { index: false, follow: false },
}

interface ItineraryRouteProps {
  params: Promise<{ token: string }>
}

export default async function SharedItineraryPage({ params }: ItineraryRouteProps) {
  const { token } = await params
  const shared = await getSharedItineraryServer(token)
  const days = new Map<string, NonNullable<typeof shared>['snapshot']['stops']>()
  if (shared) {
    for (const stop of shared.snapshot.stops) {
      days.set(stop.date, [...(days.get(stop.date) ?? []), stop])
    }
  }

  return (
    <>
      <PublicHeader />
      <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold">Itinerar de vizionări</h1>
        {shared ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{ITINERARY_HONESTY}</p>
            {shared.snapshot.createdAt && (
              <p className="mt-1 text-sm text-muted-foreground">
                Creat la {new Date(shared.snapshot.createdAt).toLocaleString('ro-RO')}
                {shared.expiresAt
                  ? ` · linkul expiră la ${new Date(shared.expiresAt).toLocaleString('ro-RO')}`
                  : ''}
                . Ore Europe/Bucharest.
              </p>
            )}
            <div className="mt-8 space-y-8">
              {[...days.entries()].map(([date, stops]) => (
                <section key={date} aria-label={`Vizionări ${date}`}>
                  <h2 className="text-base font-semibold capitalize">
                    {getWeekdayRO(date)}, {formatDateRO(date)}
                  </h2>
                  <ol className="mt-3 divide-y border-y">
                    {stops.map((stop, index) => (
                      <li key={`${stop.startTime}-${index}`} className="py-4">
                        <p className="text-sm">
                          <span className="font-medium tabular-nums">{stop.startTime}–{stop.endTime}</span>{' '}
                          {stop.propertyTitle}
                          {stop.status === 'pending' && (
                            <span className="text-muted-foreground"> · în așteptare, neconfirmată la creare</span>
                          )}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {stop.location ?? 'Adresă neînregistrată'}
                          {stop.staffName ? ` · Agent: ${stop.staffName}` : ''}
                        </p>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          </>
        ) : (
          <div className="mt-8 border-y py-8">
            <p className="font-medium">Acest link nu este activ.</p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Linkul poate fi expirat, revocat sau înlocuit de persoana care l-a creat.
              Cere-i un link nou dacă mai ai nevoie de itinerar.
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
