'use client'

import { useId, useMemo, useState } from 'react'
import { Info, Link2, Printer, Save, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LS_KEYS } from '@/lib/constants'
import {
  DOCUMENT_TEMPLATE_DISCLAIMER,
  DOCUMENT_TEMPLATE_SOURCE_LABELS,
} from '@/lib/document-templates'
import {
  buildPrequalUrl,
  computePrequal,
  EMPTY_PREQUAL_INPUT,
  formatPrequalSummary,
  parsePrequalParams,
  parseSavedPrequalPlan,
  PREQUAL_DISCLAIMER,
  PREQUAL_DOCUMENTS,
  type PrequalInput,
  type SavedPrequalPlan,
} from '@/lib/prequalification'
import { formatPrice } from '@/lib/utils'

/**
 * Prequalification planner (Phase 15): affordability arithmetic near the
 * mortgage calculator. Bank-agnostic — no eligibility, approval odds
 * or bank criteria; the threshold/rate/term are editable examples and
 * the debt-to-income figure is shown as a plain ratio. Income,
 * obligations and down payment start empty (unknown, not 0). Saving is
 * explicit and browser-local only, labelled as such; the share link
 * carries the typed figures, so the UI warns before copying.
 */

type NumericKey = Exclude<keyof PrequalInput, 'currency'>

const FIELDS: Array<{ key: NumericKey; label: string; hint?: string; step?: string }> = [
  { key: 'monthlyIncome', label: 'Venit lunar net', hint: 'Venitul pe care îl iei în calcul, în moneda aleasă.' },
  { key: 'monthlyDebts', label: 'Obligații lunare existente', hint: 'Rate și obligații recurente. Scrie 0 dacă nu ai — gol înseamnă necunoscut.' },
  { key: 'downPayment', label: 'Avans disponibil', hint: 'Numerarul pe care îl poți pune la început.' },
  { key: 'targetPrice', label: 'Preț-țintă de testat (opțional)', hint: 'Gol = vezi doar bugetul și prețul maxim aritmetic.' },
]

const EXAMPLE_FIELDS: Array<{ key: NumericKey; label: string; step?: string }> = [
  { key: 'thresholdPercent', label: 'Prag de îndatorare ales de tine (% din venit)', step: '1' },
  { key: 'annualRatePercent', label: 'Dobândă anuală de exemplu (%)', step: '0.1' },
  { key: 'loanYears', label: 'Perioadă de exemplu (ani)', step: '1' },
]

function toFields(input: PrequalInput): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const field of [...FIELDS, ...EXAMPLE_FIELDS]) {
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

function percentLabel(value: number | null): string {
  return value === null
    ? 'necunoscut'
    : `${value.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%`
}

export function PrequalificationPlanner() {
  const uid = useId()
  // URL state wins; otherwise an explicitly saved browser-local plan.
  // Lazy initializer mirrors OfferCostsCalculator's URL read.
  const [initial] = useState<{
    input: PrequalInput
    checkedDocuments: string[]
    savedNote: string | null
  }>(() => {
    if (typeof window === 'undefined') {
      return { input: EMPTY_PREQUAL_INPUT, checkedDocuments: [], savedNote: null }
    }
    const fromUrl = parsePrequalParams(new URLSearchParams(window.location.search))
    if (Object.keys(fromUrl).length > 0) {
      return {
        input: { ...EMPTY_PREQUAL_INPUT, ...fromUrl },
        checkedDocuments: [],
        savedNote: null,
      }
    }
    let saved: SavedPrequalPlan | null = null
    try {
      saved = parseSavedPrequalPlan(window.localStorage.getItem(LS_KEYS.PREQUAL_PLAN))
    } catch {
      saved = null
    }
    if (saved) {
      return {
        input: saved.input,
        checkedDocuments: saved.checkedDocuments,
        savedNote: `Plan încărcat din browserul acestui dispozitiv (salvat la ${new Date(saved.savedAt).toLocaleString('ro-RO')}). Nu a fost trimis pe server.`,
      }
    }
    return { input: EMPTY_PREQUAL_INPUT, checkedDocuments: [], savedNote: null }
  })
  const [fields, setFields] = useState<Record<string, string>>(() => toFields(initial.input))
  const [currency, setCurrency] = useState<PrequalInput['currency']>(initial.input.currency)
  const [checkedDocs, setCheckedDocs] = useState<string[]>(initial.checkedDocuments)
  const [savedNote, setSavedNote] = useState<string | null>(initial.savedNote)
  const [copied, setCopied] = useState(false)

  const input = useMemo<PrequalInput>(() => {
    const next: PrequalInput = { ...EMPTY_PREQUAL_INPUT, currency }
    for (const field of [...FIELDS, ...EXAMPLE_FIELDS]) {
      next[field.key] = parseField(fields[field.key] ?? '')
    }
    return next
  }, [fields, currency])

  const result = useMemo(() => computePrequal(input), [input])
  const summary = useMemo(
    () =>
      formatPrequalSummary({
        plan: input,
        result,
        checkedDocuments: checkedDocs,
        printedAt: new Date().toLocaleString('ro-RO'),
      }),
    [input, result, checkedDocs],
  )

  const setField = (key: string, value: string) => {
    setCopied(false)
    setFields((prev) => ({ ...prev, [key]: value }))
  }

  const toggleDoc = (documentType: string) => {
    setCheckedDocs((prev) =>
      prev.includes(documentType)
        ? prev.filter((doc) => doc !== documentType)
        : [...prev, documentType],
    )
  }

  const saveLocal = () => {
    const plan: SavedPrequalPlan = {
      input,
      checkedDocuments: checkedDocs,
      savedAt: new Date().toISOString(),
    }
    try {
      window.localStorage.setItem(LS_KEYS.PREQUAL_PLAN, JSON.stringify(plan))
      setSavedNote(
        'Salvat doar în browserul acestui dispozitiv — nu este trimis pe server și nu este o cerere de credit.',
      )
    } catch {
      setSavedNote('Browserul a refuzat salvarea locală; planul rămâne doar pe această pagină.')
    }
  }

  const clearLocal = () => {
    try {
      window.localStorage.removeItem(LS_KEYS.PREQUAL_PLAN)
    } catch {
      // Clearing the in-memory note below is enough.
    }
    setSavedNote('Planul salvat local a fost șters de pe acest dispozitiv.')
  }

  const copyShareLink = async () => {
    const url = `${window.location.origin}${buildPrequalUrl(input)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      window.prompt('Copiază linkul cu planul (conține cifrele introduse):', url)
    }
  }

  const renderFields = (defs: typeof FIELDS) => (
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

  const money = (value: number | null) =>
    value === null ? (
      <span className="text-amber-700 dark:text-amber-400">necunoscut</span>
    ) : (
      formatPrice(value, currency)
    )

  return (
    <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <div className="hidden print:block">
        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{summary}</pre>
      </div>

      <div className="print:hidden">
        <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          {PREQUAL_DISCLAIMER}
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
            onChange={(event) => setCurrency(event.target.value as PrequalInput['currency'])}
            className="mt-1.5 block w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            <option value="EUR">EUR</option>
            <option value="RON">RON</option>
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            Toate sumele sunt în aceeași monedă; nu convertim între monede.
          </p>
        </div>

        <h3 className="mt-6 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Datele tale ({currency})
        </h3>
        <div className="mt-3">{renderFields(FIELDS)}</div>

        <h3 className="mt-6 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Valori de exemplu, editabile
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Pragul, dobânda și perioada sunt precompletate ca exemplu de calcul. Pragul nu este un
          criteriu bancar, iar dobânda nu este o ofertă — înlocuiește-le cu cifrele tale și cu
          oferta concretă a băncii.
        </p>
        <div className="mt-3">{renderFields(EXAMPLE_FIELDS)}</div>
      </div>

      <div className="mt-6 border-t border-border pt-5 print:hidden" aria-live="polite">
        <h3 className="font-display text-lg font-medium">Bugetul tău aritmetic</h3>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted-foreground">
              Raport actual obligații / venit (simplu raport aritmetic)
            </dt>
            <dd className="font-medium tabular-nums">{percentLabel(result.currentDtiPercent)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted-foreground">
              Buget lunar pentru o rată nouă, la pragul ales de tine
            </dt>
            <dd className="font-medium tabular-nums">{money(result.monthlyPaymentBudget)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted-foreground">Credit maxim aritmetic la acest buget</dt>
            <dd className="font-medium tabular-nums">{money(result.maxLoan)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3">
            <dt className="font-semibold">Preț maxim aritmetic (credit + avans cunoscut)</dt>
            <dd className="font-display text-xl font-medium tabular-nums">{money(result.maxPrice)}</dd>
          </div>
        </dl>
        {result.budgetExhausted ? (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-400" role="alert">
            Obligațiile existente ating deja pragul ales de tine, deci bugetul pentru o rată nouă
            este zero sau negativ în acest calcul. Poți schimba pragul — este alegerea ta, nu o
            regulă a vreunei bănci.
          </p>
        ) : null}
        {result.unknowns.length > 0 ? (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Necunoscute, neincluse în calcul: {result.unknowns.join(', ')}.
          </p>
        ) : null}

        {input.targetPrice !== null ? (
          <dl className="mt-5 space-y-2 border-t border-border pt-4 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">
                Preț-țintă testat ({formatPrice(input.targetPrice, currency)})
              </dt>
              <dd className="font-medium tabular-nums">
                {result.target
                  ? `credit necesar ${formatPrice(result.target.loanNeeded, currency)} · avans ${percentLabel(result.target.downPaymentSharePercent)}`
                  : 'credit necunoscut fără avans'}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">Rată estimată la dobânda de exemplu</dt>
              <dd className="font-medium tabular-nums">{money(result.target?.payment ?? null)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">
                Raport aritmetic (obligații + rată) / venit
              </dt>
              <dd className="font-medium tabular-nums">{percentLabel(result.target?.dtiPercent ?? null)}</dd>
            </div>
          </dl>
        ) : null}

        {result.scenarios.length > 0 ? (
          <div className="mt-5 border-t border-border pt-4">
            <h4 className="font-display text-base font-medium">Scenarii de stres</h4>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Aceleași date, cu dobânda de exemplu mărită cu 1 și 2 puncte procentuale — ca să
              vezi cât de sensibil este bugetul, nu ca prognoză.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-[0.08em] text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-semibold">Scenariu</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Preț maxim aritmetic</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Rată la prețul-țintă</th>
                    <th scope="col" className="py-2 font-semibold">Raport obligații+rată / venit</th>
                  </tr>
                </thead>
                <tbody>
                  {result.scenarios.map((scenario) => (
                    <tr key={scenario.key} className="border-b border-border/60">
                      <th scope="row" className="py-2 pr-3 text-left font-medium">{scenario.label}</th>
                      <td className="py-2 pr-3 tabular-nums">{money(scenario.maxPrice)}</td>
                      <td className="py-2 pr-3 tabular-nums">
                        {input.targetPrice === null ? '—' : money(scenario.targetPayment)}
                      </td>
                      <td className="py-2 tabular-nums">
                        {input.targetPrice === null ? '—' : percentLabel(scenario.targetDtiPercent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>

      <div className="mt-6 border-t border-border pt-5 print:hidden">
        <h3 className="font-display text-lg font-medium">
          Pregătirea documentelor ({checkedDocs.length}/{PREQUAL_DOCUMENTS.length} bifate de tine)
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {DOCUMENT_TEMPLATE_DISCLAIMER} Bifarea este doar evidența ta locală — platforma nu
          verifică documentele aici.
        </p>
        <ul className="mt-3 space-y-2">
          {PREQUAL_DOCUMENTS.map((doc) => (
            <li key={doc.documentType} className="flex items-start gap-3 text-sm">
              <input
                id={`${uid}-doc-${doc.documentType}`}
                type="checkbox"
                checked={checkedDocs.includes(doc.documentType)}
                onChange={() => toggleDoc(doc.documentType)}
                className="mt-1 h-4 w-4 shrink-0"
              />
              <label htmlFor={`${uid}-doc-${doc.documentType}`} className="leading-relaxed">
                <span className="font-medium">{doc.label}</span>
                <span className="block text-xs text-muted-foreground">
                  {doc.note} ({DOCUMENT_TEMPLATE_SOURCE_LABELS[doc.source]})
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 flex flex-wrap gap-2 print:hidden">
        <Button type="button" variant="outline" className="gap-2" onClick={saveLocal}>
          <Save className="h-4 w-4" /> Salvează pe acest dispozitiv
        </Button>
        <Button type="button" variant="outline" className="gap-2" onClick={clearLocal}>
          <Trash2 className="h-4 w-4" /> Șterge planul salvat local
        </Button>
        <Button type="button" variant="outline" className="gap-2" onClick={copyShareLink}>
          <Link2 className="h-4 w-4" /> {copied ? 'Link copiat' : 'Copiază linkul cu planul'}
        </Button>
        <Button type="button" variant="outline" className="gap-2" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Tipărește rezumatul
        </Button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground print:hidden">
        Salvarea este doar în browserul acestui dispozitiv, la cererea ta. Atenție: linkul copiat
        conține cifrele introduse, inclusiv venitul — trimite-l doar cui vrei să le vadă.
      </p>
    </div>
  )
}
