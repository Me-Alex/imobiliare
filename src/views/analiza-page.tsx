'use client'

import { BarChart3 } from 'lucide-react'
import dynamic from 'next/dynamic'
import { PageContainer } from '@/components/layout/page-shell'
import { PageHero } from '@/components/layout/page-hero'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/use-app-store'

// recharts is the largest route chunk (~434 KB); load it after the
// hero/methodology paint instead of blocking the view on it (Phase 19).
const MarketAnalytics = dynamic(
  () => import('@/components/features/market-analytics').then((m) => m.MarketAnalytics),
  {
    ssr: false,
    loading: () => (
      <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8" role="status" aria-label="Se încarcă graficele">
        <div className="h-80 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
      </div>
    ),
  },
)

const METHODOLOGY: { title: string; body: string }[] = [
  {
    title: 'Sursa cifrelor calculate',
    body: 'Mediana €/m² pe zonă este calculată din anunțurile active de vânzare de pe platformă (preț cerut în EUR, suprafață cunoscută), la data afișării paginii. Fiecare cifră arată eșantionul (n=) din care provine.',
  },
  {
    title: 'Anunțurile demo sunt excluse',
    body: 'Anunțurile marcate Demo nu intră în nicio mediană, distribuție sau inventar. Dacă o zonă are doar anunțuri demo, pagina ei spune asta explicit în loc să afișeze o cifră.',
  },
  {
    title: 'Eșantion minim',
    body: 'Sub 3 anunțuri de vânzare nu afișăm o mediană — ar părea mai precisă decât este. Intervalul intercuartilic apare doar de la 4 anunțuri în sus.',
  },
  {
    title: 'Vânzare și închiriere, separat',
    body: 'Prețurile de vânzare și chiriile lunare nu sunt niciodată amestecate în aceeași medie. Chiria are propria mediană, cu propriul eșantion.',
  },
  {
    title: 'Referința orientativă',
    body: 'Valorile orientative pe zonă (preț mediu, cerere) nu sunt calculate din anunțuri și nu au încă o sursă sau o dată verificabilă. Sunt afișate separat, etichetate ca atare, și nu sunt folosite la clasarea zonelor.',
  },
  {
    title: 'Ce nu sunt aceste cifre',
    body: 'Prețurile cerute nu sunt prețuri de tranzacționare, iar mediana anunțurilor nu este o evaluare ANEVAR. Nu avem încă date verificate despre transport, școli sau parcuri, așa că nu le prezentăm ca fapte.',
  },
]

export function AnalizaPage() {
  const navigateTo = useAppStore((state) => state.navigateTo)

  return (
    <>
      <PageHero
        icon={BarChart3}
        title="Analiză de piață"
        description="Metodologia din spatele cifrelor: ce calculăm din anunțuri, ce rămâne orientativ și unde sunt limitele"
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Analiză de piață' }]}
      />

      <MarketAnalytics />

      <hr className="section-divider" />

      <PageContainer as="section" className="py-12">
        <p className="eyebrow">Metodologie</p>
        <h2 className="mt-2 font-display text-3xl font-medium tracking-tight">
          Cum citim cifrele
        </h2>
        <dl className="mt-8 grid gap-x-10 gap-y-2 md:grid-cols-2">
          {METHODOLOGY.map((item) => (
            <div key={item.title} className="border-t border-border py-5">
              <dt className="font-display text-lg font-medium">{item.title}</dt>
              <dd className="mt-2 text-sm leading-6 text-muted-foreground">{item.body}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-5">
          <p className="max-w-2xl text-sm leading-6">
            Dovezile pe fiecare zonă — mediană, eșantion, inventar și anunțuri legate —
            sunt pe paginile de zonă, nu repetate aici.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => navigateTo('zone')}>Vezi zonele cu dovezi</Button>
            <Button asChild variant="outline">
              <a href="/raport-piata">Raport lunar de piață</a>
            </Button>
          </div>
        </div>
      </PageContainer>
    </>
  )
}
