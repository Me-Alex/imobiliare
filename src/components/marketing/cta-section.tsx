'use client'

import { ArrowRight, Calculator } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/use-app-store'
import { usePropertiesPaginated, useZones } from '@/hooks/use-properties'

export function CtaSection() {
  const navigateTo = useAppStore((s) => s.navigateTo)
  const { data: propertyPages } = usePropertiesPaginated()
  const { data: zones } = useZones()
  const properties = propertyPages?.pages.flatMap((page) => page.properties) ?? []
  const trustItems = [
    { value: propertyPages?.pages[0]?.total ?? 0, label: 'proprietăți active' },
    { value: zones?.length ?? 0, label: 'zone' },
    {
      value: properties.filter((property) => property.featured).length,
      label: 'oferte evidențiate de proprietari',
    },
  ]

  return (
    <section className="py-16 sm:py-20" aria-label="Call to action">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-lg bg-[#1D1A15] px-6 py-12 text-[#FAF6EF] sm:px-10 sm:py-14 lg:px-14">
          <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FAF6EF]/60">
                HQS Imobiliare
              </p>
              <h2 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">
                Caută locuința potrivită, cu datele la vedere
              </h2>
              <p className="mt-4 max-w-xl leading-relaxed text-[#FAF6EF]/75">
                Explorează anunțurile publicate și compară zonele, prețurile și detaliile
                înainte de vizionare.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button
                  size="lg"
                  onClick={() => navigateTo('proprietati')}
                  className="h-12 bg-[#FAF6EF] px-7 text-base font-semibold text-[#1D1A15] shadow-none hover:bg-[#FAF6EF]/90"
                >
                  Explorează proprietăți
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => navigateTo('calculator')}
                  className="h-12 border-[#FAF6EF]/40 bg-transparent px-7 text-base font-semibold text-[#FAF6EF] shadow-none hover:bg-[#FAF6EF]/10 hover:text-[#FAF6EF] dark:bg-transparent dark:hover:bg-[#FAF6EF]/10"
                >
                  <Calculator className="h-4 w-4" />
                  Calculează rata
                </Button>
              </div>
            </div>

            <div className="self-center">
              {trustItems.map((item) => (
                <div
                  key={item.label}
                  className="flex items-baseline gap-4 border-t border-[#FAF6EF]/15 py-4 last:border-b"
                >
                  <span className="min-w-16 font-display text-3xl font-medium tabular-nums">
                    {item.value.toLocaleString('ro-RO')}
                  </span>
                  <span className="text-sm text-[#FAF6EF]/75">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
