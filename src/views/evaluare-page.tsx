'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { parseValuationShareParams, VALUATION_SHARE_HONESTY } from '@/lib/valuation-share'
import {
  BadgeDollarSign,
  Scale,
  BarChart3,
  FileText,
  History,
  Calculator,
  Layers,
  ShieldCheck,
} from 'lucide-react'
import { PageHero } from '@/components/layout/page-hero'
import { ValuationForm, type ValuationFormData } from '@/components/features/valuation-form'
import { ValuationResult, type ValuationResultData } from '@/components/features/valuation-result'
import {
  ValuationHistory,
  saveValuationToHistory,
  type ValuationHistoryEntry,
} from '@/components/features/valuation-history'
import { toast } from 'sonner'

export function EvaluarePage() {
  const [isLoading, setIsLoading] = useState(false)
  const [result, setResult] = useState<ValuationResultData | null>(null)
  const [resultFormData, setResultFormData] = useState<ValuationFormData | null>(null)
  const [sharedInput, setSharedInput] = useState<ValuationFormData | null>(null)
  const sharedRan = useRef(false)

  const handleSubmit = useCallback(async (data: ValuationFormData) => {
    setIsLoading(true)
    setResult(null)
    setResultFormData(data)

    try {
      const res = await fetch('/api/valuation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Eroare la evaluare')
      }

      const json = await res.json() as ValuationResultData
      setResult(json)
      saveValuationToHistory(data, json)

      if (json.status === 'insufficient_data') {
        toast.info('Date insuficiente pentru o estimare din comparabile')
      } else {
        toast.success('Estimare calculată din anunțuri reale')
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Eroare necunoscută'
      toast.error(message)
    } finally {
      setIsLoading(false)
    }
  }, [])

  // Share link (Phase 116): inputs only in the URL; prefill the form
  // and recompute once from today's published listings. The result is
  // fresh — it may differ from what the sender saw, and says so.
  useEffect(() => {
    if (sharedRan.current) return
    sharedRan.current = true
    const parsed = parseValuationShareParams(window.location.search)
    if (parsed) {
      setSharedInput(parsed)
      toast.info('Estimare partajată: recalculăm din anunțurile publicate acum.')
      void handleSubmit(parsed)
    }
  }, [handleSubmit])

  const handleHistorySelect = useCallback((entry: ValuationHistoryEntry) => {
    if (entry.legacy) {
      toast.info(
        'Această evaluare a fost produsă de vechea metodă AI, cu comparabile inventate. Rulează o estimare nouă pentru un calcul din anunțuri reale.',
      )
      return
    }
    setResultFormData(entry.formData)
    setResult(entry.result)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  return (
    <>
      <PageHero
        icon={BadgeDollarSign}
        title="Evaluare imobiliară"
        description="Estimează valoarea din anunțurile reale publicate pe platformă — mediană €/m², interval și comparabile legate"
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Servicii', page: 'servicii' }, { label: 'Evaluare imobiliară' }]}
      >
        {/* Quick info cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
          {[
            { icon: Scale, label: 'Din comparabile', desc: 'Anunțuri reale, cu n=' },
            { icon: BarChart3, label: 'Interval onest', desc: 'Intercuartilic, nu inventat' },
            { icon: FileText, label: 'Raport printabil', desc: 'Metodă și eșantion incluse' },
            { icon: History, label: 'Istoric evaluări', desc: 'Salvat în browser' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-none"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                <stat.icon className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-medium">{stat.label}</div>
                <div className="text-xs text-muted-foreground">{stat.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </PageHero>

      {/* Main Content */}
      <section className="py-10 lg:py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
            {/* Form — left side on desktop */}
            <div className="lg:col-span-2 print:hidden">
              {sharedInput && (
                <p className="mb-4 border-l-2 border-primary pl-3 text-sm leading-6 text-muted-foreground">
                  Ai deschis un link de estimare partajată. {VALUATION_SHARE_HONESTY}
                </p>
              )}
              <ValuationForm
                key={sharedInput ? 'shared' : 'blank'}
                onSubmit={handleSubmit}
                isLoading={isLoading}
                initialValues={sharedInput}
              />
            </div>

            {/* Result — right side on desktop */}
            <div className="lg:col-span-3">
              {isLoading && !result && (
                <div className="rounded-lg border border-border bg-card p-12 text-center shadow-none">
                  <div className="h-10 w-10 mx-auto mb-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                  <p className="text-muted-foreground font-medium">Căutăm anunțuri comparabile reale...</p>
                  <p className="text-xs text-muted-foreground mt-1">Calculăm mediana €/m² din eșantionul găsit</p>
                </div>
              )}

              {result && resultFormData && (
                <ValuationResult result={result} formData={resultFormData} />
              )}

              {!isLoading && !result && (
                <div className="rounded-lg border border-border bg-card p-12 text-center shadow-none">
                  <BadgeDollarSign className="h-12 w-12 mx-auto mb-4 text-muted-foreground/30" />
                  <h3 className="mb-1 font-display text-lg font-medium text-foreground">
                    Evaluează-ți proprietatea
                  </h3>
                  <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                    Completează formularul și primești o estimare calculată din anunțurile reale similare — sau un răspuns onest de „date insuficiente” dacă eșantionul e prea mic
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* History Section */}
          <div className="mt-12 print:hidden">
            <ValuationHistory onSelect={handleHistorySelect} />
          </div>
        </div>
      </section>

      {/* Extra Info Section */}
      <section className="py-16 bg-muted/30 print:hidden">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Despre estimare</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">Cum funcționează evaluarea</h2>
            <p className="text-muted-foreground mt-2">Tot ce trebuie să știi despre estimările noastre</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                title: 'Cum funcționează?',
                text: 'Căutăm anunțuri reale publicate pe platformă, mai întâi în aceeași zonă și de același tip, lărgind eșantionul doar dacă e prea mic. Estimarea este mediana prețului pe m² al comparabilelor înmulțită cu suprafața ta, iar intervalul este intervalul intercuartilic al acelorași anunțuri. Anunțurile demonstrative sunt excluse întotdeauna.',
                icon: Calculator,
              },
              {
                title: 'Ce nu cuantificăm',
                text: 'Etajul, anul construcției și starea influențează prețul real, dar nu avem coeficienți verificați pentru ele, așa că nu le prețuim cu procente inventate: apar în raport ca factori necuantificați. Pentru camere și suprafață similară arătăm mediane separate, calculate din același eșantion.',
                icon: Layers,
              },
              {
                title: 'Precizia estimării',
                text: 'Comparabilele sunt prețuri de listare, nu prețuri de tranzacție, iar eșantionul poate fi mic — de aceea afișăm întotdeauna n= și intervalul, și refuzăm estimarea sub 3 comparabile reale. Rezultatul nu înlocuiește o evaluare profesională realizată de un evaluator autorizat ANEVAR.',
                icon: ShieldCheck,
              },
            ].map((item) => (
              <div key={item.title} className="rounded-lg border border-border bg-card p-6 shadow-none">
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display text-lg font-medium">{item.title}</h3>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
