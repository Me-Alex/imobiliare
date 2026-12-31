'use client'

import { useId, useMemo, useState } from 'react'
import { Info, Printer, Save, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LS_KEYS } from '@/lib/constants'
import {
  BUYER_PLAN_DISCLAIMER,
  computeBuyerPlan,
  EMPTY_BUYER_PLAN,
  formatBuyerPlanSummary,
  parseSavedBuyerPlan,
  type BuyerPlanInput,
  type SavedBuyerPlan,
} from '@/lib/buyer-plan'
import { formatPrice } from '@/lib/utils'

/**
 * Buyer plan (Phase 92): one saved plan combining budget/prequalification
 * arithmetic, offer & acquisition costs and monthly ownership costs
 * (lib/buyer-plan over the Phase 15 + Phase 9 models). Empty = unknown,
 * partial totals labelled partial. Saving is explicit and browser-local
 * only — income figures never leave the device.
 */

type NumericKey = Exclude<
  keyof BuyerPlanInput,
  'currency' | 'commissionDeclaredZero'
>

const GROUPS: Array<{
  title: string
  fields: Array<{ key: NumericKey; label: string; hint?: string }>
}> = [
  {
    title: 'Bugetul tău',
    fields: [
      { key: 'monthlyIncome', label: 'Venit lunar net' },
      { key: 'monthlyDebts', label: 'Obligații lunare existente', hint: 'Scrie 0 dacă nu ai — gol înseamnă necunoscut.' },
      { key: 'cashAvailable', label: 'Numerar disponibil la început', hint: 'Din el se plătesc avansul și costurile de achiziție.' },
      { key: 'thresholdPercent', label: 'Prag de îndatorare ales de tine (% din venit)', hint: 'Exemplu editabil, nu criteriu bancar.' },
    ],
  },
  {
    title: 'Proprietatea și oferta',
    fields: [
      { key: 'askingPrice', label: 'Preț cerut' },
      { key: 'offerPrice', label: 'Oferta ta (opțional)', hint: 'Gol = se modelează prețul cerut.' },
      { key: 'downPaymentPercent', label: 'Avans (% din preț)' },
      { key: 'commissionPercent', label: 'Comision cumpărător (% din preț)' },
    ],
  },
  {
    title: 'Costuri de achiziție (din oferte reale)',
    fields: [
      { key: 'notary', label: 'Taxe notariale' },
      { key: 'landBook', label: 'Intabulare / carte funciară' },
      { key: 'evaluation', label: 'Evaluare ANEVAR' },
      { key: 'bankFees', label: 'Comisioane bancare' },
      { key: 'insuranceUpfront', label: 'Asigurări la început' },
      { key: 'otherUpfront', label: 'Alte costuri de achiziție' },
    ],
  },
  {
    title: 'Credit de exemplu și costuri lunare',
    fields: [
      { key: 'annualRatePercent', label: 'Dobândă anuală de exemplu (%)' },
      { key: 'loanYears', label: 'Perioadă de exemplu (ani)' },
      { key: 'monthlyCosts', label: 'Întreținere + utilități lunar' },
      { key: 'insuranceMonthly', label: 'Asigurare lunară' },
      { key: 'otherMonthly', label: 'Alte costuri lunare' },
    ],
  },
]

const ALL_FIELDS = GROUPS.flatMap((group) => group.fields)

function toFields(input: BuyerPlanInput): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const field of ALL_FIELDS) {
    const value = input[field.key]
    fields[field.key] = typeof value === 'number' ? String(value) : ''
  }
  return fields
}

function parseField(raw: string): number | null {
  if (raw.trim() === '') return null
  const value = Number(raw.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(value) && value >= 0 ? value : null
}

const SECTION_LABELS = {
  complete: 'complet',
  partial: 'parțial — lipsesc date',
  unknown: 'necunoscut încă',
} as const

export function BuyerPlanPanel() {
  const uid = useId()
  const [initial] = useState<{ input: BuyerPlanInput; savedNote: string | null }>(
    () => {
      if (typeof window === 'undefined') {
        return { input: EMPTY_BUYER_PLAN, savedNote: null }
      }
      let saved: SavedBuyerPlan | null = null
      try {
        saved = parseSavedBuyerPlan(window.localStorage.getItem(LS_KEYS.BUYER_PLAN))
      } catch {
        saved = null
      }
      if (saved) {
        return {
          input: saved.input,
          savedNote: `Plan încărcat din browserul acestui dispozitiv (salvat la ${new Date(saved.savedAt).toLocaleString('ro-RO')}). Nu a fost trimis pe server.`,
        }
      }
      return { input: EMPTY_BUYER_PLAN, savedNote: null }
    },
  )
  const [fields, setFields] = useState<Record<string, string>>(() =>
    toFields(initial.input),
  )
  const [currency, setCurrency] = useState<BuyerPlanInput['currency']>(
    initial.input.currency,
  )
  const [savedNote, setSavedNote] = useState<string | null>(initial.savedNote)

  const input = useMemo<BuyerPlanInput>(() => {
    const next: BuyerPlanInput = { ...EMPTY_BUYER_PLAN, currency }
    for (const field of ALL_FIELDS) {
      next[field.key] = parseField(fields[field.key] ?? '')
    }
    return next
  }, [fields, currency])

  const result = useMemo(() => computeBuyerPlan(input), [input])
  const summary = useMemo(
    () =>
      formatBuyerPlanSummary({
        plan: input,
        result,
        printedAt: new Date().toLocaleString('ro-RO'),
      }),
    [input, result],
  )

  const money = (value: number | null) =>
    value === null ? (
      <span className="text-amber-700 dark:text-amber-400">necunoscut</span>
    ) : (
      formatPrice(value, currency)
    )
  const partialTag = (isPartial: boolean) =>
    isPartial ? (
      <span className="text-amber-700 dark:text-amber-400"> (parțial)</span>
    ) : null

  const saveLocal = () => {
    const plan: SavedBuyerPlan = { input, savedAt: new Date().toISOString() }
    try {
      window.localStorage.setItem(LS_KEYS.BUYER_PLAN, JSON.stringify(plan))
      setSavedNote(
        'Salvat doar în browserul acestui dispozitiv — nu este trimis pe server și nu este o cerere de credit.',
      )
    } catch {
      setSavedNote('Browserul a refuzat salvarea locală; planul rămâne doar pe această pagină.')
    }
  }

  const clearLocal = () => {
    try {
      window.localStorage.removeItem(LS_KEYS.BUYER_PLAN)
    } catch {
      // Clearing the in-memory note below is enough.
    }
    setSavedNote('Planul salvat local a fost șters de pe acest dispozitiv.')
  }

  return (
    <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <div className="hidden print:block">
        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{summary}</pre>
      </div>

      <div className="print:hidden">
        <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          {BUYER_PLAN_DISCLAIMER}
        </p>
        {savedNote ? (
          <p className="mt-3 text-sm text-muted-foreground" role="status">
            {savedNote}
          </p>
        ) : null}

        <div className="mt-5 max-w-sm">
          <Label htmlFor={`${uid}-currency`} className="text-sm font-medium">
            Moneda tuturor sumelor
          </Label>
          <select
            id={`${uid}-currency`}
            value={currency}
            onChange={(event) =>
              setCurrency(event.target.value as BuyerPlanInput['currency'])
            }
            className="mt-1.5 block w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            <option value="EUR">EUR</option>
            <option value="RON">RON</option>
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            Toate sumele sunt în aceeași monedă; nu convertim între monede. Câmpul gol
            înseamnă necunoscut, nu zero.
          </p>
        </div>

        {GROUPS.map((group) => (
          <div key={group.title}>
            <h3 className="mt-6 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              {group.title} ({currency})
            </h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {group.fields.map((field) => (
                <div key={field.key}>
                  <Label htmlFor={`${uid}-${field.key}`} className="text-sm font-medium">
                    {field.label}
                  </Label>
                  <Input
                    id={`${uid}-${field.key}`}
                    inputMode="decimal"
                    placeholder="Necunoscut"
                    value={fields[field.key] ?? ''}
                    onChange={(event) =>
                      setFields((prev) => ({ ...prev, [field.key]: event.target.value }))
                    }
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
          </div>
        ))}

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-border p-3">
            <p className="text-xs text-muted-foreground">
              Buget și preț maxim aritmetic · {SECTION_LABELS[result.sections.budget]}
            </p>
            <p className="mt-1 text-sm">
              Rată nouă susținută la pragul ales: {money(result.prequal.monthlyPaymentBudget)}
              <br />
              Preț maxim aritmetic: {money(result.prequal.maxPrice)}
              <br />
              Preț modelat: {money(result.price)}
              {result.priceVsMax.withinMax !== null ? (
                <>
                  {' '}
                  — {result.priceVsMax.withinMax ? 'în' : 'peste'} prețul maxim aritmetic
                  {result.priceVsMax.delta !== null
                    ? ` (diferență ${formatPrice(Math.abs(result.priceVsMax.delta), currency)})`
                    : ''}
                </>
              ) : null}
            </p>
          </div>
          <div className="rounded-md border border-border p-3">
            <p className="text-xs text-muted-foreground">
              Costuri de achiziție · {SECTION_LABELS[result.sections.upfront]}
            </p>
            <p className="mt-1 text-sm">
              Total cunoscut: {money(result.acquisition.knownTotal)}
              {partialTag(result.acquisition.isPartial)}
              <br />
              Numerar la semnare: {money(result.cashCheck.knownCashToClose)}
              {partialTag(result.cashCheck.needIsPartial)}
              <br />
              {result.cashCheck.gap !== null && result.cashCheck.gap < 0 ? (
                <>Lipsesc cel puțin {formatPrice(-result.cashCheck.gap, currency)}.</>
              ) : result.cashCheck.surplusClaimable ? (
                <>Rămân {formatPrice(result.cashCheck.gap ?? 0, currency)} după costurile introduse.</>
              ) : result.cashCheck.gap !== null ? (
                <>Numerarul acoperă costurile cunoscute; surplusul nu poate fi afirmat cât timp unele costuri sunt necunoscute.</>
              ) : (
                <>Comparația cu numerarul disponibil apare când ambele părți sunt cunoscute.</>
              )}
            </p>
          </div>
          <div className="rounded-md border border-border p-3">
            <p className="text-xs text-muted-foreground">
              Cost lunar · {SECTION_LABELS[result.sections.monthly]}
            </p>
            <p className="mt-1 text-sm">
              Rată de exemplu: {money(result.monthly.mortgagePayment)}
              <br />
              Total lunar cunoscut: {money(result.monthly.knownTotal)}
              {partialTag(result.monthly.isPartial)}
              {result.monthlyVsBudget.delta !== null ? (
                <>
                  <br />
                  {result.monthlyVsBudget.delta <= 0
                    ? `Cu ${formatPrice(-result.monthlyVsBudget.delta, currency)} sub bugetul lunar ales.`
                    : `Cu ${formatPrice(result.monthlyVsBudget.delta, currency)} peste bugetul lunar ales.`}
                  {result.monthlyVsBudget.isPartial
                    ? ' Comparația e parțială: unele costuri lunare sunt necunoscute.'
                    : ''}
                </>
              ) : null}
            </p>
          </div>
        </div>

        {result.unknowns.length > 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Necunoscute, neincluse în totaluri: {result.unknowns.join(', ')}.
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="button" onClick={saveLocal}>
            <Save className="mr-2 h-4 w-4" /> Salvează planul pe acest dispozitiv
          </Button>
          <Button type="button" variant="outline" onClick={clearLocal}>
            <Trash2 className="mr-2 h-4 w-4" /> Șterge planul salvat
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" /> Tipărește rezumatul
          </Button>
        </div>
      </div>
    </div>
  )
}
