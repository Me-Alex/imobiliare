'use client'

import { useState, useCallback } from 'react'
import { motion } from 'framer-motion'
import { BadgeDollarSign, Info } from 'lucide-react'
import { PageHero } from '@/components/layout/page-hero'
import { MarketToolsNav } from '@/components/layout/market-tools-nav'
import { ValuationForm, type ValuationFormData } from '@/components/features/valuation-form'
import { ValuationResult, type ValuationResultData } from '@/components/features/valuation-result'
import { ValuationHistory } from '@/components/features/valuation-history'
import { toast } from 'sonner'

interface HistoryEntry {
  id: string
  date: string
  formData: ValuationFormData
  result: ValuationResultData
}

export function EvaluarePage() {
  const [isLoading, setIsLoading] = useState(false)
  const [result, setResult] = useState<ValuationResultData | null>(null)
  const [resultFormData, setResultFormData] = useState<ValuationFormData | null>(null)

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

      const json = (await res.json()) as ValuationResultData
      setResult(json)

      if (json._fallback) {
        toast.info('Estimarea a fost generată cu date de rezervă')
      } else {
        toast.success('Evaluare completă!')
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Eroare necunoscută'
      toast.error(message)
    } finally {
      setIsLoading(false)
    }
  }, [])

  const handleHistorySelect = useCallback((entry: HistoryEntry) => {
    setResultFormData(entry.formData)
    setResult(entry.result)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  return (
    <>
      <PageHero
        variant="border"
        icon={BadgeDollarSign}
        title="Evaluare Imobiliară cu AI"
        description="Estimează gratuit valoarea orientativă de piață a proprietății tale în București."
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Evaluare AI' }]}
      />

      <MarketToolsNav />

      <section className="py-8 lg:py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <ValuationForm onSubmit={handleSubmit} isLoading={isLoading} />
            </div>

            <div className="lg:col-span-3">
              {isLoading && !result && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="glass-card rounded-2xl p-12 text-center"
                >
                  <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  <p className="font-medium text-muted-foreground">Analizăm datele proprietății...</p>
                  <p className="mt-1 text-xs text-muted-foreground">Acest proces durează câteva secunde</p>
                </motion.div>
              )}

              {result && resultFormData && (
                <ValuationResult result={result} formData={resultFormData} />
              )}

              {!isLoading && !result && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="glass-card rounded-2xl p-12 text-center"
                >
                  <BadgeDollarSign className="mx-auto mb-4 h-12 w-12 text-muted-foreground/30" />
                  <h3 className="mb-1 text-lg font-semibold text-muted-foreground">
                    Evaluează-ți proprietatea
                  </h3>
                  <p className="mx-auto max-w-sm text-sm text-muted-foreground">
                    Completează formularul din stânga pentru a primi intervalul estimat și comparația cu media zonei.
                  </p>
                </motion.div>
              )}
            </div>
          </div>

          <div className="mt-10">
            <ValuationHistory onSelect={handleHistorySelect} />
          </div>

          <div className="mt-8 flex items-start gap-2.5 rounded-xl border bg-muted/20 p-3.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <p>
              Estimarea generată automat este orientativă, bazată pe datele de piață disponibile în București, și nu înlocuiește un raport de evaluare realizat de un evaluator autorizat ANEVAR.
            </p>
          </div>
        </div>
      </section>
    </>
  )
}
