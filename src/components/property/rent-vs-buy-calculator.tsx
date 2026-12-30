'use client'

import { useId, useMemo, useState } from 'react'
import { CircleAlert, Info, Link2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  buildRentVsBuyCalculatorUrl,
  computeRentVsBuy,
  EMPTY_RENT_VS_BUY_INPUT,
  parseRentVsBuyParams,
  rentVsBuyInputFromProperty,
  type RentVsBuyInput,
} from '@/lib/rent-vs-buy'
import type { Property } from '@/lib/types'
import { formatPrice, formatPricePerSqm } from '@/lib/utils'
import { computeZoneEvidence, MIN_MEDIAN_SAMPLE } from '@/lib/zone-evidence'

/**
 * Rent vs buy calculator (Phase 21). No input has a default — not the
 * horizon, not the interest rate, not rent growth or appreciation:
 * those are the user's own assumptions or the bank's offer, and
 * inventing them would manufacture the verdict. Empty means unknown,
 * totals are labelled partial, and the head-to-head conclusion appears
 * only when both sides are complete. Declared listing values (rent,
 * deposit, monthly costs, purchase price) prefill and stay editable;
 * demo listings prefill nothing.
 */

type NumericField = {
  key: Exclude<keyof RentVsBuyInput, 'currency'>
  label: string
  hint?: string
  step?: string
  allowNegative?: boolean
}

const HORIZON_FIELD: NumericField = {
  key: 'horizonYears',
  label: 'Câți ani plănuiești să stai? (orizont)',
  hint: 'Fără orizont nu calculăm totaluri — comparația depinde decisiv de el.',
  step: '1',
}

const RENT_FIELDS: NumericField[] = [
  { key: 'monthlyRent', label: 'Chirie lunară' },
  { key: 'rentMonthlyCosts', label: 'Întreținere + utilități / lună (la închiriere)' },
  {
    key: 'rentAnnualIncreasePercent',
    label: 'Creștere anuală a chiriei (%) — presupunerea ta',
    hint: 'Gol = necunoscută; totalul chiriei rămâne parțial, calculat la chirie constantă.',
    step: '0.1',
    allowNegative: true,
  },
  {
    key: 'rentDeposit',
    label: 'Garanție (depozit)',
    hint: 'Numerar blocat la semnare, nu cost — îl raportăm separat, nu îl adunăm la total.',
  },
  { key: 'rentCommission', label: 'Comision de intermediere la închiriere (unic)' },
]

const BUY_FIELDS: NumericField[] = [
  { key: 'purchasePrice', label: 'Preț de cumpărare' },
  { key: 'downPaymentPercent', label: 'Avans (%)', step: '1' },
  { key: 'loanYears', label: 'Perioadă credit (ani)', step: '1' },
  {
    key: 'annualRatePercent',
    label: 'Dobândă anuală (%) — din oferta băncii',
    hint: 'Nu precompletăm nicio dobândă: rata reală vine din oferta băncii tale (DAE).',
    step: '0.1',
  },
  {
    key: 'acquisitionCosts',
    label: 'Costuri de achiziție (notar, carte funciară, evaluare, comision)',
    hint: 'O singură sumă editabilă; calculatorul de ofertă de mai sus le detaliază pe linii.',
  },
  { key: 'ownershipMonthlyCosts', label: 'Costuri lunare ca proprietar (întreținere, utilități, asigurări)' },
  {
    key: 'annualAppreciationPercent',
    label: 'Evoluție anuală a prețului locuinței (%) — presupunerea ta',
    hint: 'Gol = valoarea de revânzare este necunoscută și costul net al cumpărării nu se calculează.',
    step: '0.1',
    allowNegative: true,
  },
  { key: 'sellingCosts', label: 'Costuri de vânzare la finalul orizontului' },
]

const ALL_FIELDS = [HORIZON_FIELD, ...RENT_FIELDS, ...BUY_FIELDS]

function toFieldValues(input: RentVsBuyInput): Record<string, string> {
  const values: Record<string, string> = {}
  for (const field of ALL_FIELDS) {
    const value = input[field.key]
    values[field.key] = typeof value === 'number' ? String(value) : ''
  }
  return values
}

function parseField(raw: string, allowNegative = false): number | null {
  if (raw.trim() === '') return null
  const value = Number(raw.replace(/\s/g, '').replace(',', '.'))
  if (!Number.isFinite(value)) return null
  return allowNegative || value >= 0 ? value : null
}

function Money({ value, currency }: { value: number | null; currency: string }) {
  return value === null
    ? <span className="text-amber-700 dark:text-amber-400">necunoscut</span>
    : <>{formatPrice(value, currency)}</>
}

function Row({ label, value, currency, strong = false }: {
  label: string
  value: number | null
  currency: string
  strong?: boolean
}) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${strong ? 'border-t border-border pt-3' : ''}`}>
      <dt className={strong ? 'font-semibold' : 'text-muted-foreground'}>{label}</dt>
      <dd className={`tabular-nums ${strong ? 'font-display text-xl font-medium' : 'font-medium'}`}>
        <Money value={value} currency={currency} />
      </dd>
    </div>
  )
}

export function RentVsBuyCalculator({
  property,
  candidates,
}: {
  /** When set (listing detail), declared values prefill the model. */
  property?: Property
  /** Catalogue candidates for zone medians (demo excluded inside). */
  candidates?: Property[]
}) {
  const uid = useId()
  const [initial] = useState<RentVsBuyInput>(() => {
    if (property) return rentVsBuyInputFromProperty(property)
    const fromUrl = typeof window === 'undefined'
      ? {}
      : parseRentVsBuyParams(new URLSearchParams(window.location.search))
    return { ...EMPTY_RENT_VS_BUY_INPUT, ...fromUrl }
  })
  const [fields, setFields] = useState<Record<string, string>>(() => toFieldValues(initial))
  const [copied, setCopied] = useState(false)

  const input = useMemo<RentVsBuyInput>(() => {
    const next: RentVsBuyInput = { ...initial }
    for (const field of ALL_FIELDS) {
      next[field.key] = parseField(fields[field.key] ?? '', field.allowNegative)
    }
    return next
  }, [fields, initial])

  const summary = useMemo(() => computeRentVsBuy(input), [input])
  const currency = input.currency
  const { rent, buy } = summary

  const evidence = useMemo(() => {
    if (!property || !candidates) return null
    return computeZoneEvidence(candidates, property.zone)
  }, [property, candidates])

  const setField = (key: string, value: string) => {
    setCopied(false)
    setFields((prev) => ({ ...prev, [key]: value }))
  }

  const copyShareLink = async () => {
    const url = `${window.location.origin}${buildRentVsBuyCalculatorUrl(input)}`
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
      {property?.isDemo ? (
        <p className="mb-4 flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          Anunț demonstrativ: nu precompletăm nimic din el. Completează câmpurile cu valori din
          anunțuri și oferte reale ca să vezi cum funcționează comparația.
        </p>
      ) : null}

      <p className="text-sm leading-relaxed text-muted-foreground">
        Niciun câmp nu are valoare implicită: orizontul, dobânda, creșterea chiriei și evoluția
        prețului sunt presupunerile tale sau oferta băncii, nu ale noastre. Ce rămâne gol este
        marcat „necunoscut”, totalurile sunt etichetate parțial, iar concluzia apare doar când
        ambele părți sunt complete.
        {property && !property.isDemo
          ? ' Valorile declarate în anunț sunt precompletate și editabile.'
          : ''}
      </p>

      {evidence && property ? (
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Context {property.zone} (anunțuri reale, Demo exclus):{' '}
          {evidence.medianRent !== null
            ? <>chirie mediană {formatPrice(evidence.medianRent, 'EUR')} / lună (n={evidence.rentSample})</>
            : <>chirie mediană indisponibilă — prea puține anunțuri reale de închiriere (n={evidence.rentSample}, minim {MIN_MEDIAN_SAMPLE})</>}
          {' · '}
          {evidence.medianPricePerSqm !== null
            ? <>preț median de vânzare {formatPricePerSqm(evidence.medianPricePerSqm)} (n={evidence.saleSample})</>
            : <>preț median de vânzare indisponibil — prea puține anunțuri reale de vânzare (n={evidence.saleSample}, minim {MIN_MEDIAN_SAMPLE})</>}
          . Medianele sunt context, nu valori precompletate în calcul.
        </p>
      ) : null}

      <div className="mt-5 max-w-md">{renderFields([HORIZON_FIELD])}</div>

      <h3 className="mt-6 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        Dacă închiriezi ({currency})
      </h3>
      <div className="mt-3">{renderFields(RENT_FIELDS)}</div>

      <h3 className="mt-6 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        Dacă cumperi ({currency})
      </h3>
      <div className="mt-3">{renderFields(BUY_FIELDS)}</div>

      <div className="mt-6 border-t border-border pt-5" aria-live="polite">
        {summary.horizonYears === null ? (
          <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            Alege orizontul (câți ani stai) ca să calculăm totalurile. Până atunci nu afișăm
            nicio concluzie — la 2 ani și la 15 ani răspunsul poate fi opus.
          </p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="font-display text-lg font-medium">
                Închiriere pe {summary.horizonYears} {summary.horizonYears === 1 ? 'an' : 'ani'}
                {rent.isPartial ? ' (parțial)' : ''}
              </h3>
              <dl className="mt-3 space-y-2 text-sm">
                <Row label="Chirie totală pe orizont" value={rent.totalRent} currency={currency} />
                <Row label="Întreținere + utilități, total" value={rent.totalMonthlyCosts} currency={currency} />
                <Row label="Comision de intermediere" value={parseField(fields.rentCommission ?? '')} currency={currency} />
                <Row
                  label={rent.isPartial ? 'Cost cunoscut al închirierii (fără necunoscute)' : 'Cost total al închirierii'}
                  value={rent.knownTotal}
                  currency={currency}
                  strong
                />
                <Row label="Garanție blocată la semnare (nu e cost)" value={rent.deposit} currency={currency} />
                <Row
                  label={`Ieșire lunară cunoscută la început${rent.monthlyIsPartial ? ' (parțial)' : ''}`}
                  value={rent.knownMonthly}
                  currency={currency}
                />
              </dl>
              {rent.unknownLabels.length > 0 ? (
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Necunoscute, neincluse în total: {rent.unknownLabels.join(', ').toLowerCase()}.
                </p>
              ) : null}
            </div>

            <div>
              <h3 className="font-display text-lg font-medium">
                Cumpărare pe {summary.horizonYears} {summary.horizonYears === 1 ? 'an' : 'ani'}
                {buy.isPartial ? ' (parțial)' : ''}
              </h3>
              <dl className="mt-3 space-y-2 text-sm">
                <Row label="Rată lunară estimată" value={buy.mortgage?.monthlyPayment ?? null} currency={currency} />
                <Row label="Dobândă plătită în orizont" value={buy.interestInHorizon} currency={currency} />
                <Row label="Principal rambursat în orizont" value={buy.principalRepaidInHorizon} currency={currency} />
                <Row label="Sold rămas la finalul orizontului" value={buy.remainingBalance} currency={currency} />
                <Row label="Costuri lunare de proprietar, total" value={buy.totalMonthlyCosts} currency={currency} />
                <Row label="Valoare de revânzare la orizont (presupunerea ta)" value={buy.resaleValue} currency={currency} />
                <Row label="Capital propriu la orizont (revânzare − sold − costuri vânzare)" value={buy.equityAtHorizon} currency={currency} />
                <Row
                  label={buy.netCost === null ? 'Cost net al cumpărării (necalculabil încă)' : 'Cost net al cumpărării'}
                  value={buy.netCost}
                  currency={currency}
                  strong
                />
                <Row
                  label={`Numerar necesar la semnare${buy.cashIsPartial ? ' (parțial)' : ''}`}
                  value={buy.knownCashToClose}
                  currency={currency}
                />
                <Row
                  label={`Ieșire lunară cunoscută${buy.monthlyIsPartial ? ' (parțial)' : ''}`}
                  value={buy.knownMonthly}
                  currency={currency}
                />
              </dl>
              {buy.unknownLabels.length > 0 ? (
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Necunoscute, neincluse: {buy.unknownLabels.join(', ').toLowerCase()}. Costul net
                  nu se calculează parțial, pentru că ar favoriza cumpărarea în mod fals.
                </p>
              ) : null}
            </div>
          </div>
        )}

        {summary.horizonYears !== null && summary.verdict === null ? (
          <p className="mt-5 flex items-start gap-2 rounded-lg border border-dashed border-border p-4 text-sm leading-relaxed text-muted-foreground">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            Comparație incompletă: nu spunem încă ce iese mai ieftin, pentru că lipsesc valori
            de mai sus. Completează necunoscutele din oferte reale și concluzia apare aici.
          </p>
        ) : null}

        {summary.verdict !== null && summary.difference !== null ? (
          <div className="mt-5 rounded-lg border border-border bg-muted/30 p-4 text-sm leading-relaxed">
            <p className="font-display text-lg font-medium">
              {summary.verdict === 'equal'
                ? 'La presupunerile tale, cele două ies practic la fel.'
                : summary.verdict === 'buy-cheaper'
                  ? `La presupunerile tale, cumpărarea costă cu ${formatPrice(Math.abs(summary.difference), currency)} mai puțin pe ${summary.horizonYears} ani.`
                  : `La presupunerile tale, închirierea costă cu ${formatPrice(Math.abs(summary.difference), currency)} mai puțin pe ${summary.horizonYears} ani.`}
            </p>
            <p className="mt-1 text-muted-foreground">
              {summary.breakEvenYear !== null
                ? `Punctul de echilibru: din anul ${summary.breakEvenYear} costul net cumulat al cumpărării coboară la sau sub costul cumulat al închirierii. `
                : `În orizontul ales nu apare un punct de echilibru în favoarea cumpărării. `}
              Concluzia depinde integral de presupunerile completate (dobândă, creștere a chiriei,
              evoluție a prețului) — schimbă-le și vezi cât de sensibil este rezultatul.
            </p>
          </div>
        ) : null}
      </div>

      <div className="mt-6 flex flex-wrap gap-2 print:hidden">
        <Button type="button" variant="outline" className="gap-2" onClick={copyShareLink}>
          <Link2 className="h-4 w-4" /> {copied ? 'Link copiat' : 'Copiază linkul cu scenariul'}
        </Button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Estimare orientativă, nu ofertă de credit și nu sfat financiar. Nu include randamentul
        avansului investit altfel, impozite sau costuri de mutare — dacă contează pentru tine,
        adaugă-le în costurile de mai sus.
      </p>
    </div>
  )
}
