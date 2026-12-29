'use client'

import { useId, useMemo, useState } from 'react'
import { CircleAlert, Info, Link2, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  buildOfferCalculatorUrl,
  computeAcquisition,
  computeMonthlyOwnership,
  computeOfferScenarios,
  EMPTY_OFFER_INPUT,
  offerInputFromProperty,
  parseOfferParams,
  type OfferCostsInput,
  type OfferProgram,
} from '@/lib/offer-costs'
import type { Property } from '@/lib/types'
import { formatPrice, formatPricePerSqm } from '@/lib/utils'
import { computeZoneEvidence, MIN_MEDIAN_SAMPLE } from '@/lib/zone-evidence'

/**
 * Offer & total-acquisition-cost calculator (Phase 9 slice 1).
 *
 * Fee inputs start empty on purpose: there is no honest default for
 * notary / land-book / ANEVAR evaluation / bank fees, so empty means
 * "unknown" and every total that misses an input is labelled partial.
 * The mortgage inputs are the one prefilled example (same values as the
 * listing affordability block), labelled as an example to replace with
 * the bank's offer. Declared listing values (commission, monthly costs)
 * are carried over via offerInputFromProperty and stay editable.
 */

type NumericField = {
  key: keyof OfferCostsInput
  label: string
  hint?: string
  step?: string
}

const PRICE_FIELDS: NumericField[] = [
  { key: 'askingPrice', label: 'Preț cerut' },
  { key: 'offerPrice', label: 'Oferta ta (opțional)', hint: 'Gol = calculăm la prețul cerut.' },
  { key: 'areaSqm', label: 'Suprafață utilă (m²)' },
]

const FEE_FIELDS: NumericField[] = [
  { key: 'commissionPercent', label: 'Comision cumpărător (% din ofertă)', step: '0.1' },
  { key: 'commissionFixed', label: '…sau comision fix (sumă)' },
  { key: 'notary', label: 'Taxe notariale' },
  { key: 'landBook', label: 'Intabulare / carte funciară' },
  { key: 'evaluation', label: 'Evaluare (evaluator autorizat ANEVAR)' },
  { key: 'bankFees', label: 'Comisioane bancare de acordare' },
  { key: 'insuranceUpfront', label: 'Asigurări plătite la început (PAD / facultativă)' },
  { key: 'otherUpfront', label: 'Alte costuri de achiziție' },
]

const MORTGAGE_FIELDS: NumericField[] = [
  { key: 'downPaymentPercent', label: 'Avans (%)', step: '1' },
  { key: 'loanYears', label: 'Perioadă (ani)', step: '1' },
  { key: 'annualRatePercent', label: 'Dobândă anuală (%)', step: '0.1' },
]

const MONTHLY_FIELDS: NumericField[] = [
  { key: 'monthlyCosts', label: 'Întreținere + utilități / lună' },
  { key: 'insuranceMonthly', label: 'Asigurare / lună' },
  { key: 'otherMonthly', label: 'Alte costuri lunare' },
]

/** Example mortgage inputs, labelled as such — never fee defaults. */
const MORTGAGE_EXAMPLE = { downPaymentPercent: 20, loanYears: 25, annualRatePercent: 5.5 }

function toFieldValues(input: OfferCostsInput): Record<string, string> {
  const values: Record<string, string> = {}
  for (const field of [...PRICE_FIELDS, ...FEE_FIELDS, ...MORTGAGE_FIELDS, ...MONTHLY_FIELDS]) {
    const value = input[field.key]
    values[field.key] = typeof value === 'number' ? String(value) : ''
  }
  return values
}

function parseField(raw: string): number | null {
  if (raw.trim() === '') return null
  const value = Number(raw.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(value) && value >= 0 ? value : null
}

function percentLabel(value: number): string {
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%`
}

export function OfferCostsCalculator({
  property,
  candidates,
}: {
  /** When set (listing detail), declared trust values prefill the model. */
  property?: Property
  /** Catalogue candidates for the zone median (demo excluded inside). */
  candidates?: Property[]
}) {
  const uid = useId()
  const [initial] = useState<OfferCostsInput>(() => {
    if (property) {
      return { ...offerInputFromProperty(property), ...MORTGAGE_EXAMPLE }
    }
    const fromUrl =
      typeof window === 'undefined'
        ? {}
        : parseOfferParams(new URLSearchParams(window.location.search))
    return { ...EMPTY_OFFER_INPUT, ...MORTGAGE_EXAMPLE, ...fromUrl }
  })
  const [fields, setFields] = useState<Record<string, string>>(() => toFieldValues(initial))
  const [program, setProgram] = useState<OfferProgram>(initial.program)
  const [copied, setCopied] = useState(false)

  const input = useMemo<OfferCostsInput>(() => {
    const next: OfferCostsInput = {
      ...initial,
      program,
      // Editing either commission field replaces a declared-zero state.
      commissionDeclaredZero:
        initial.commissionDeclaredZero &&
        fields.commissionPercent === '' &&
        fields.commissionFixed === '',
    }
    for (const field of [...PRICE_FIELDS, ...FEE_FIELDS, ...MORTGAGE_FIELDS, ...MONTHLY_FIELDS]) {
      ;(next as unknown as Record<string, number | null>)[field.key] = parseField(fields[field.key] ?? '')
    }
    return next
  }, [fields, initial, program])

  const summary = useMemo(() => computeAcquisition(input), [input])
  const monthly = useMemo(
    () => computeMonthlyOwnership(input, summary.mortgage),
    [input, summary.mortgage],
  )
  const median = useMemo(() => {
    if (!property || !candidates) return { medianPricePerSqm: null, sample: 0 }
    const evidence = computeZoneEvidence(candidates, property.zone)
    return { medianPricePerSqm: evidence.medianPricePerSqm, sample: evidence.saleSample }
  }, [property, candidates])
  const scenarios = useMemo(() => computeOfferScenarios(input, median), [input, median])
  const currency = input.currency

  const setField = (key: string, value: string) => {
    setCopied(false)
    setFields((prev) => ({ ...prev, [key]: value }))
  }

  const copyShareLink = async () => {
    const url = `${window.location.origin}${buildOfferCalculatorUrl(input)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      window.prompt('Copiază linkul cu scenariul:', url)
    }
  }

  const renderFields = (defs: NumericField[]) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {defs.map((field) => (
        <div key={field.key}>
          <Label htmlFor={`${uid}-${field.key}`} className="text-sm font-medium">
            {field.label}
          </Label>
          <Input
            id={`${uid}-${field.key}`}
            inputMode="decimal"
            step={field.step}
            placeholder="Necunoscut"
            value={fields[field.key] ?? ''}
            onChange={(event) => setField(field.key, event.target.value)}
            className="mt-1.5 tabular-nums"
            aria-describedby={field.hint ? `${uid}-${field.key}-hint` : undefined}
          />
          {field.hint ? (
            <p id={`${uid}-${field.key}-hint`} className="mt-1 text-xs text-muted-foreground">
              {field.hint}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  )

  return (
    <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <div className="hidden print:block">
        <p className="font-display text-xl font-medium">Rezumat ofertă și costuri de achiziție</p>
        <p className="mt-1 text-sm">
          {property ? `${property.title} · ${property.zone}, ${property.city}` : 'Scenariu calculat pe HQS Imobiliare'}
        </p>
      </div>

      {property?.isDemo ? (
        <p className="mb-4 flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          Anunț demonstrativ: prețul este un exemplu, iar comisionul și costurile lunare nu sunt
          declarate. Completează câmpurile cu valori din oferte reale ca să vezi cum funcționează.
        </p>
      ) : null}

      <div className="print:hidden">
        <p className="text-sm leading-relaxed text-muted-foreground">
          Costurile de mai jos nu au valori implicite: le completezi din ofertele notarului,
          băncii și evaluatorului. Ce rămâne gol este marcat „necunoscut”, iar totalul este
          etichetat parțial — nu presupunem nimic în locul tău.
          {property && !property.isDemo
            ? ' Comisionul și costurile lunare declarate în anunț sunt precompletate și editabile.'
            : ''}
        </p>

        <h3 className="mt-6 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Preț și ofertă ({currency})
        </h3>
        <div className="mt-3">{renderFields(PRICE_FIELDS)}</div>

        <h3 className="mt-6 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Costuri unice de achiziție ({currency})
        </h3>
        <div className="mt-3">{renderFields(FEE_FIELDS)}</div>
        {summary.commissionConflict ? (
          <p className="mt-2 flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400" role="alert">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            Ai completat și procentul, și suma fixă pentru comision. Lasă o singură formă —
            până atunci comisionul rămâne necunoscut în total.
          </p>
        ) : null}
        {input.commissionDeclaredZero ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Comisionul cumpărătorului este declarat 0 în anunț (fără comision sau plătit de
            vânzător). Completează un câmp de mai sus dacă situația reală diferă.
          </p>
        ) : null}

        <h3 className="mt-6 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Credit ipotecar — valori de exemplu
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Avansul, perioada și dobânda sunt precompletate ca exemplu. Înlocuiește-le cu oferta
          băncii tale; rata reală depinde de DAE și eligibilitate.
        </p>
        <div className="mt-3">{renderFields(MORTGAGE_FIELDS)}</div>

        <div className="mt-4">
          <Label htmlFor={`${uid}-program`} className="text-sm font-medium">
            Tip de credit
          </Label>
          <select
            id={`${uid}-program`}
            value={program}
            onChange={(event) => setProgram(event.target.value as OfferProgram)}
            className="mt-1.5 block w-full max-w-sm rounded-md border border-border bg-background px-3 py-2 text-sm sm:w-auto"
          >
            <option value="standard">Credit ipotecar standard</option>
            <option value="noua-casa">Noua Casă (fost Prima Casă)</option>
          </select>
        </div>

        <h3 className="mt-6 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Costuri lunare de proprietate ({currency} / lună)
        </h3>
        <div className="mt-3">{renderFields(MONTHLY_FIELDS)}</div>
      </div>

      {program === 'noua-casa' ? (
        <div className="mt-6 rounded-lg border border-dashed border-border p-4 text-sm leading-relaxed">
          <p className="font-semibold">Noua Casă (fost Prima Casă) — informații generale</p>
          <p className="mt-1 text-muted-foreground">
            Este un credit ipotecar garantat de stat prin program, gândit pentru un avans mai mic
            decât la creditul standard. Nu afișăm plafoane, procente de garanție, dobânzi sau
            condiții de eligibilitate, pentru că se stabilesc prin program și de fiecare bancă
            participantă și se pot schimba. Ajustează avansul și dobânda de mai sus după oferta
            concretă și verifică eligibilitatea și condițiile actuale la bancă și în program
            înainte de ofertă.
          </p>
        </div>
      ) : null}

      <div className="mt-6 border-t border-border pt-5" aria-live="polite">
        <h3 className="font-display text-lg font-medium">
          Cost total de achiziție{summary.isPartial ? ' (parțial)' : ''}
        </h3>
        <dl className="mt-3 space-y-2 text-sm">
          {summary.lines.map((line) => (
            <div key={line.key} className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">{line.label}</dt>
              <dd className="font-medium tabular-nums">
                {line.amount === null ? (
                  <span className="text-amber-700 dark:text-amber-400">necunoscut</span>
                ) : (
                  formatPrice(line.amount, currency)
                )}
              </dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3">
            <dt className="font-semibold">
              {summary.isPartial ? 'Total cunoscut (fără necunoscute)' : 'Total de achiziție'}
            </dt>
            <dd className="font-display text-xl font-medium tabular-nums">
              {summary.knownTotal === null ? '—' : formatPrice(summary.knownTotal, currency)}
            </dd>
          </div>
        </dl>
        {summary.isPartial ? (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Total parțial: nu include {summary.unknownLabels.join(', ').toLowerCase()}. Cere
            devizele exacte înainte de ofertă.
          </p>
        ) : null}

        {summary.mortgage ? (
          <dl className="mt-5 space-y-2 border-t border-border pt-4 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">Avans ({input.downPaymentPercent}%)</dt>
              <dd className="font-medium tabular-nums">{formatPrice(summary.mortgage.downPayment, currency)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">Sumă împrumutată</dt>
              <dd className="font-medium tabular-nums">{formatPrice(summary.mortgage.loanAmount, currency)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="font-semibold">
                Numerar necesar la semnare{summary.cashIsPartial ? ' (parțial)' : ''}
              </dt>
              <dd className="font-medium tabular-nums">
                {summary.knownCashToClose === null ? '—' : formatPrice(summary.knownCashToClose, currency)}
              </dd>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Avans + costurile unice cunoscute de mai sus
              {summary.cashIsPartial ? '; costurile necunoscute se adaugă peste această sumă' : ''}.
            </p>
          </dl>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">
            Completează prețul, avansul, perioada și dobânda pentru estimarea creditului.
          </p>
        )}

        <h3 className="mt-6 font-display text-lg font-medium">
          Cost lunar total de proprietate{monthly.isPartial ? ' (parțial)' : ''}
        </h3>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted-foreground">
              Rată lunară estimată (dobândă de exemplu: {input.annualRatePercent ?? '—'}%)
            </dt>
            <dd className="font-medium tabular-nums">
              {monthly.mortgagePayment === null ? 'necunoscut' : formatPrice(monthly.mortgagePayment, currency)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted-foreground">Costuri lunare cunoscute</dt>
            <dd className="font-medium tabular-nums">{formatPrice(monthly.knownMonthlyCosts, currency)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3">
            <dt className="font-semibold">{monthly.isPartial ? 'Total lunar cunoscut' : 'Total lunar'}</dt>
            <dd className="font-display text-xl font-medium tabular-nums">
              {monthly.knownTotal === null ? '—' : formatPrice(monthly.knownTotal, currency)}
            </dd>
          </div>
        </dl>
        {monthly.unknownLabels.length > 0 ? (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Necunoscute, neincluse: {monthly.unknownLabels.join(', ').toLowerCase()}.
          </p>
        ) : null}
      </div>

      {scenarios.scenarios.length > 0 ? (
        <div className="mt-6 border-t border-border pt-5">
          <h3 className="font-display text-lg font-medium">Scenarii de ofertă</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Scenariile cu −5% și −10% sunt exemple aritmetice alese pentru comparație, nu
            recomandări de negociere.
            {property
              ? scenarios.medianUsable
                ? ` Mediana zonei ${property.zone}: ${formatPricePerSqm(scenarios.medianPricePerSqm ?? 0)} (n=${scenarios.sample} anunțuri reale de vânzare, Demo exclus).`
                : ` Nu există încă suficiente anunțuri reale de vânzare în ${property.zone} pentru o mediană credibilă (n=${scenarios.sample}, minim ${MIN_MEDIAN_SAMPLE}), așa că nu comparăm cu mediana.`
              : ' Comparația cu mediana zonei apare pe pagina unui anunț, unde zona este cunoscută.'}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-[0.08em] text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-semibold">Scenariu</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Preț</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Față de cerut</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">€/m²</th>
                  <th scope="col" className="py-2 font-semibold">Față de mediană</th>
                </tr>
              </thead>
              <tbody>
                {scenarios.scenarios.map((scenario) => (
                  <tr key={scenario.key} className="border-b border-border/60">
                    <th scope="row" className="py-2 pr-3 text-left font-medium">{scenario.label}</th>
                    <td className="py-2 pr-3 tabular-nums">{formatPrice(scenario.price, currency)}</td>
                    <td className="py-2 pr-3 tabular-nums">
                      {scenario.deltaVsAskingPercent === null ? '—' : percentLabel(scenario.deltaVsAskingPercent)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">
                      {scenario.pricePerSqm === null || currency !== 'EUR'
                        ? '—'
                        : formatPricePerSqm(scenario.pricePerSqm)}
                    </td>
                    <td className="py-2 tabular-nums">
                      {scenario.deltaVsMedianPercent === null ? '—' : percentLabel(scenario.deltaVsMedianPercent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-2 print:hidden">
        <Button type="button" variant="outline" className="gap-2" onClick={copyShareLink}>
          <Link2 className="h-4 w-4" /> {copied ? 'Link copiat' : 'Copiază linkul cu scenariul'}
        </Button>
        <Button type="button" variant="outline" className="gap-2" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Tipărește rezumatul
        </Button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Estimare orientativă, nu ofertă de credit și nu deviz notarial. Valorile necunoscute
        rămân necunoscute până le confirmi la notar, bancă și evaluator.
      </p>
    </div>
  )
}
