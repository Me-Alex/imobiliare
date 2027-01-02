'use client'

import {
  CalendarCheck,
  FileCheck2,
  FileSignature,
  FolderCheck,
  Handshake,
  Mail,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { isRentalProperty } from '@/lib/property-insights'
import type { Property } from '@/lib/types'

interface PropertyTransactionJourneyProps {
  property: Property
  canRequestViewing: boolean
  onScheduleViewing: () => void
  onRequestDocuments: () => void
  embedded?: boolean
}

export function PropertyTransactionJourney({
  property,
  canRequestViewing,
  onScheduleViewing,
  onRequestDocuments,
  embedded = false,
}: PropertyTransactionJourneyProps) {
  const rental = isRentalProperty(property)

  const steps = rental
    ? [
        {
          step: '01',
          icon: CalendarCheck,
          title: 'Programare vizionare online',
          description:
            'Alegi intervalul disponibil, primești confirmarea în cont și poți salva întâlnirea direct în Google Calendar sau Apple/Outlook (.ics).',
        },
        {
          step: '02',
          icon: FileSignature,
          title: 'Fișă de vizionare semnată electronic',
          description:
            'La vizionare, fișa și confirmarea prezenței se semnează digital în platformă, cu amprentă criptografică și istoric auditabil.',
        },
        {
          step: '03',
          icon: Handshake,
          title: 'Ofertă și condiții în Deal Room',
          description:
            'Transmiți oferta de închiriere, data mutării, durata dorită și eventualele solicitări privind mobilarea direct în spațiul tranzacției.',
        },
        {
          step: '04',
          icon: FolderCheck,
          title: 'Contract & proces-verbal de predare',
          description:
            'Contractul de închiriere, indexul contoarelor și procesul-verbal de predare-primire rămân arhivate în dosarul tău digital HQS.',
        },
      ]
    : [
        {
          step: '01',
          icon: CalendarCheck,
          title: 'Programare vizionare cu alocare agent',
          description:
            'Selectezi data și ora potrivită, primești invitația de calendar și pregătești întrebările tehnice înainte de întâlnire.',
        },
        {
          step: '02',
          icon: FileSignature,
          title: 'Fișă de vizionare semnată electronic',
          description:
            'Confirmarea vizionării și termenii de intermediere sunt semnați electronic în contul HQS, cu perioadă legală de reflecție evidențiată clar.',
        },
        {
          step: '03',
          icon: Handshake,
          title: 'Ofertă și rezervare în Deal Room',
          description:
            'Propui prețul, modalitatea de plată (surse proprii sau credit) și termenul de semnare într-un flux transparent între cumpărător, agent și proprietar.',
        },
        {
          step: '04',
          icon: FolderCheck,
          title: 'Verificare dosar tehnic & autentificare',
          description:
            'Releveul, certificatul energetic, extrasul de Carte Funciară și actele de proprietate sunt centralizate înainte de programarea la notar.',
        },
      ]

  const dossierItems = rental
    ? [
        { title: 'Releveu / schiță compartimentare', status: 'Disponibil la cerere înainte de ofertă' },
        { title: 'Certificat de performanță energetică', status: 'Verificat la semnarea contractului' },
        { title: 'Model contract & proces-verbal HQS', status: 'Generat digital în Deal Room' },
      ]
    : [
        { title: 'Plan / releveu compartimentare', status: 'Disponibil la cerere prin agent' },
        { title: 'Certificat energetic & acte cadastrale', status: 'Verificate în dosarul tranzacției' },
        { title: 'Extras CF pentru informare', status: 'Actualizat înainte de autentificarea notarială' },
      ]

  return (
    <div className={embedded ? '' : 'rounded-2xl border bg-card p-5 shadow-xs sm:p-6'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="outline" className="gap-1.5 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Tranzacție asistată digital HQS
        </Badge>
        <span className="text-xs text-muted-foreground">
          {rental ? 'Flux dedicat pentru închiriere' : 'Flux dedicat pentru vânzare-cumpărare'}
        </span>
      </div>

      <h3 className="mt-2.5 text-lg font-semibold tracking-tight">
        Cum decurge achiziția sau închirierea acestei proprietăți
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        Fiecare pas — de la prima vizionare până la verificarea documentelor și oferta din Deal Room — este urmărit transparent în contul tău.
      </p>

      {/* 4-Step Timeline Grid */}
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {steps.map((item) => (
          <div
            key={item.step}
            className="flex flex-col justify-between rounded-xl border bg-muted/15 p-4 transition-colors hover:border-primary/30"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <item.icon className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <span className="font-mono text-xs font-semibold text-muted-foreground">
                  PASUL {item.step}
                </span>
              </div>
              <h4 className="mt-3 text-sm font-semibold">{item.title}</h4>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {item.description}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Document Dossier Checklist */}
      <div className="mt-5 rounded-xl border bg-muted/20 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <FileCheck2 className="h-4 w-4 text-primary" aria-hidden="true" />
          Dosarul documentar al proprietății
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          {dossierItems.map((doc) => (
            <div key={doc.title} className="rounded-lg border bg-background p-3">
              <p className="text-xs font-semibold text-foreground">{doc.title}</p>
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{doc.status}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {!embedded && canRequestViewing ? (
            <Button type="button" size="sm" onClick={onScheduleViewing} className="gap-1.5">
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              Programează vizionarea
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" onClick={onRequestDocuments} className="gap-1.5">
            <Mail className="h-4 w-4" aria-hidden="true" />
            Solicită planul și documentele disponibile
          </Button>
        </div>
      </div>
    </div>
  )
}
