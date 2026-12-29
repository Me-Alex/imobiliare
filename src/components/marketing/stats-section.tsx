'use client'

import { usePropertiesPaginated, useZones } from '@/hooks/use-properties'

function StatCell({
  value,
  suffix,
  prefix,
  label,
  description,
}: {
  value: number
  suffix?: string
  prefix?: string
  label: string
  description: string
}) {
  return (
    <div className="bg-card px-5 py-6 sm:px-6">
      <p className="font-display text-4xl font-medium tracking-tight tabular-nums text-foreground">
        {prefix}
        {value.toLocaleString('ro-RO')}
        {suffix}
      </p>
      <p className="mt-2 text-sm font-semibold text-foreground">{label}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
    </div>
  )
}

export function StatsSection() {
  const { data: propertyPages } = usePropertiesPaginated()
  const { data: zones } = useZones()

  const properties = propertyPages?.pages.flatMap((page) => page.properties) ?? []
  const totalProperties = propertyPages?.pages[0]?.total ?? 0
  // Slice 8: the €/m² figure used to average demo listings and rents
  // into a "market average". Only real EUR sale listings with an area
  // count, the sample size is shown, and below n=3 no figure is shown.
  const saleSample = properties.filter(
    (p) =>
      !p.isDemo &&
      p.currency === 'EUR' &&
      /vanzare|vânzare/i.test(p.transaction) &&
      p.areaSqm > 0 &&
      p.price > 0,
  )
  const avgPriceSqm =
    saleSample.length >= 3
      ? Math.round(
          saleSample.reduce((sum, p) => sum + p.price / p.areaSqm, 0) /
            saleSample.length,
        )
      : null
  const activeZones = zones?.length || 0
  const featuredProperties = properties.filter((p) => p.featured).length

  return (
    <section className="py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              Date din platformă
            </p>
            <h2 className="mt-3 font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
              Piața imobiliară din București, în platformă
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
            Cifre calculate din anunțurile afișate aici; valorile sunt orientative.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          <StatCell
            value={totalProperties}
            label="Proprietăți afișate"
            description="Anunțuri publicate în catalog"
          />
          {avgPriceSqm !== null ? (
            <StatCell
              value={avgPriceSqm}
              prefix="€"
              label="Preț mediu/m² la vânzare"
              description={`Medie din anunțurile reale de vânzare încărcate (n=${saleSample.length}), fără anunțuri demo sau chirii`}
            />
          ) : (
            <div className="bg-card px-5 py-6 sm:px-6">
              <p className="font-display text-4xl font-medium tracking-tight text-foreground">—</p>
              <p className="mt-2 text-sm font-semibold text-foreground">Preț mediu/m² la vânzare</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Prea puține anunțuri reale de vânzare încărcate pentru o medie (n={saleSample.length})
              </p>
            </div>
          )}
          <StatCell
            value={activeZones}
            label="Zone"
            description="Zone prezente în platformă"
          />
          <StatCell
            value={featuredProperties}
            label="Oferte evidențiate"
            description="Anunțuri evidențiate dintre cele încărcate pe această pagină"
          />
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          Sursă: anunțurile încărcate în platformă la momentul afișării.
        </p>
      </div>
    </section>
  )
}
