'use client'

import { ArrowRight, BadgeDollarSign, Calculator, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/use-app-store'
import { useAuth } from '@/contexts/auth-context'

export function CtaSection() {
  const navigateTo = useAppStore((s) => s.navigateTo)
  const { user, profile } = useAuth()

  const handlePublish = () => {
    if (user && profile?.role === 'CLIENT') {
      navigateTo('servicii')
      return
    }
    navigateTo('adauga-proprietate')
  }

  return (
    <section className="py-12 lg:py-16" aria-label="Acțiuni rapide">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-emerald-950 px-6 py-10 text-center text-white shadow-lg sm:px-12 sm:py-12">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Vrei să vinzi, să închiriezi sau să verifici bugetul?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-emerald-100/85 sm:text-base">
            Estimează valoarea proprietății cu AI, simulează rata lunară sau publică direct anunțul tău.
          </p>

          <div className="mt-7 flex flex-col flex-wrap items-center justify-center gap-3 sm:flex-row">
            <Button
              size="lg"
              onClick={handlePublish}
              className="h-11 gap-2 bg-white px-6 font-semibold text-emerald-950 hover:bg-emerald-50"
            >
              <Plus className="h-4 w-4" />
              Publică anunț
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={() => navigateTo('evaluare')}
              className="h-11 gap-2 border-emerald-300/45 bg-emerald-800/35 px-6 font-semibold text-white hover:bg-emerald-800/70 hover:text-white"
            >
              <BadgeDollarSign className="h-4 w-4" />
              Evaluare AI gratuită
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={() => navigateTo('calculator')}
              className="h-11 gap-2 border-emerald-400/40 bg-transparent px-6 font-semibold text-white hover:bg-emerald-800/60 hover:text-white"
            >
              <Calculator className="h-4 w-4" />
              Calculator credit
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
