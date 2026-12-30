'use client'

import { useId, useMemo, useState } from 'react'
import { CircleAlert, Info, Link2, Plus, Printer, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  buildMortgageComparisonUrl,
  computeMortgageComparison,
  defaultScenarioLabel,
  emptyScenario,
  MAX_LABEL_LENGTH,
  MAX_SCENARIOS,
  MIN_SCENARIOS,
  parseMortgageComparisonParams,
  SCENARIO_FIELD_LABELS,
  usableScenarioValue,
  type MortgageComparisonInput,
  type MortgageScenarioInput,
  type ScenarioDelta,
  type ScenarioNumericKey,
  type ScenarioResult,
} from '@/lib/mortgage-comparison'
import { formatPrice } from '@/lib/utils'

/**
 * Side-by-side mortgage scenario comparison (Phase 33).
 *
 * No bank rates, lender names or ranking anywhere: every number is typed
 * by the user from their own offers, scenario labels are theirs, and
 * nothing is sorted or badged as best. Fields start empty (unknown) —
 * an explicitly typed 0 means "confirmed none". Totals missing inputs
 * are labelled partial, and a difference versus the baseline scenario
 * only appears when both sides are complete for that metric.
 */

const FIELD_GROUPS: Array<{ title: string; keys: ScenarioNumericKey[] }> = [
  { title: 'Credit', keys: ['annualRatePercent', 'loanYears', 'downPaymentPercent'] },
  {
    title: 'La semnare',
    keys: ['bankFeesUpfront', 'insuranceUpfront', 'otherUpfrontFees'],
  },
  { title: 'Lunar', keys: ['monthlyFees', 'insuranceMonthly', 'otherMonthlyFees'] },
]

const ALL_KEYS = FIELD_GROUPS.flatMap((group) => group.keys)
const MONEY_KEYS = new Set<ScenarioNumericKey>([
  'bankFeesUpfront',
  'insuranceUpfront',
  'otherUpfrontFees',
  'monthlyFees',
  'insuranceMonthly',
  'otherMonthlyFees',
])

type FieldValues = Record<ScenarioNumericKey, string>

function toFieldValues(scenario: MortgageScenarioInput): FieldValues {
  const values = {} as FieldValues
  for (const key of ALL_KEYS) {
    values[key] = scenario[key] === null ? '' : String(scenario[key])
  }
  return values
}

function parseField(raw: string): number | null {
  if (raw.trim() === '') return null
  const value = Number(raw.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(value) ? value : null
}

function signedMoney(value: number, currency: string): string {
  return value > 0 ? `+${formatPrice(value, currency)}` : formatPrice(value, currency)
}

export function MortgageComparison() {
  const uid = useId()
  const [initial] = useState<MortgageComparisonInput>(() =>
    typeof window === 'undefined'
      ? parseMortgageComparisonParams(new URLSearchParams())
      : parseMortgageComparisonParams(new URLSearchParams(window.location.search)),
  )
  const [priceField, setPriceField] = useState(
    initial.price === null ? '' : String(initial.price),
  )
  const [currency, setCurrency] = useState(initial.currency)
  const [labels, setLabels] = useState(initial.scenarios.map((s) => s.label))
  const [fields, setFields] = useState<FieldValues[]>(() =>
    initial.scenarios.map(toFieldValues),
  )
  const [baselineIndex, setBaselineIndex] = useState(initial.baselineIndex)
  const [copied, setCopied] = useState(false)

  const input = useMemo<MortgageComparisonInput>(() => {
    const scenarios = fields.map((fieldValues, index) => {
      const scenario = emptyScenario(index)
      scenario.label = labels[index] ?? defaultScenarioLabel(index)
      for (const key of ALL_KEYS) scenario[key] = parseField(fieldValues[key])
      return scenario
    })
    return { price: parseField(priceField), currency, scenarios, baselineIndex }
  }, [priceField, currency, fields, labels, baselineIndex])

  const result = useMemo(() => computeMortgageComparison(input), [input])
  const baselineLabel = result.scenarios[result.baselineIndex]?.label ?? 'referință'

  const invalidLabels = fields.map((fieldValues, index) => {
    const scenario = input.scenarios[index]
    if (!scenario) return []
    return ALL_KEYS.filter(
      (key) =>
        fieldValues[key].trim() !== '' &&
        (parseField(fieldValues[key]) === null ||
          usableScenarioValue(scenario, key) === null),
    ).map((key) => SCENARIO_FIELD_LABELS[key])
  })
  const priceInvalid =
    priceField.trim() !== '' && result.price === null

  const setField = (index: number, key: ScenarioNumericKey, value: string) => {
    setCopied(false)
    setFields((prev) =>
      prev.map((fieldValues, i) =>
        i === index ? { ...fieldValues, [key]: value } : fieldValues,
      ),
    )
  }

  const addScenario = () => {
    if (fields.length >= MAX_SCENARIOS) return
    setCopied(false)
    const used = new Set(labels)
    let label = defaultScenarioLabel(fields.length)
    for (let i = 0; i < MAX_SCENARIOS; i++) {
      if (!used.has(defaultScenarioLabel(i))) {
        label = defaultScenarioLabel(i)
        break
      }
    }
    setLabels((prev) => [...prev, label])
    setFields((prev) => [...prev, toFieldValues(emptyScenario(prev.length))])
  }

  const removeScenario = (index: number) => {
    if (fields.length <= MIN_SCENARIOS) return
    setCopied(false)
    setLabels((prev) => prev.filter((_, i) => i !== index))
    setFields((prev) => prev.filter((_, i) => i !== index))
    setBaselineIndex((prev) =>
      prev === index ? 0 : prev > index ? prev - 1 : prev,
    )
  }

  const copyShareLink = async () => {
    const url = `${window.location.origin}${buildMortgageComparisonUrl(input)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      window.prompt('Copiază linkul cu comparația:', url)
    }
  }

  const money = (value: number | null, partial = false) =>
    value === null ? (
      <span className="text-amber-700 dark:text-amber-400">necunoscut</span>
    ) : (
      <>
        {formatPrice(value, currency)}
        {partial ? <span className="text-muted-foreground"> (parțial)</span> : null}
      </>
    )

  const deltaCell = (value: number | null, isBaseline: boolean) =>
    isBaseline ? (
      <span className="text-muted-foreground">referință</span>
    ) : value === null ? (
      <span className="text-muted-foreground">—</span>
    ) : (
      signedMoney(value, currency)
    )

  const inputCell = (scenario: MortgageScenarioInput, key: ScenarioNumericKey) => {
    const value = usableScenarioValue(scenario, key)
    if (value === null) {
      return <span className="text-amber-700 dark:text-amber-400">necunoscut</span>
    }
    if (key === 'annualRatePercent' || key === 'downPaymentPercent') return `${value}%`
    if (key === 'loanYears') return `${value} ani`
    return formatPrice(value, currency)
  }

  const rows: Array<{
    label: string
    strong?: boolean
    cell: (
      entry: ScenarioResult,
      scenario: MortgageScenarioInput,
      delta: ScenarioDelta,
    ) => React.ReactNode
  }> = [
    ...ALL_KEYS.map((key) => ({
      label: SCENARIO_FIELD_LABELS[key],
      cell: (_entry: ScenarioResult, scenario: MortgageScenarioInput) =>
        inputCell(scenario, key),
    })),
    {
      label: 'Avans (sumă)',
      cell: (entry) => money(entry.mortgage?.downPayment ?? null),
    },
    {
      label: 'Sumă împrumutată',
      cell: (entry) => money(entry.mortgage?.loanAmount ?? null),
    },
    {
      label: 'Numerar necesar la semnare',
      cell: (entry) => money(entry.knownCashToClose, entry.cashIsPartial),
    },
    {
      label: 'Rată lunară (capital + dobândă)',
      cell: (entry) => money(entry.mortgage?.monthlyPayment ?? null),
    },
    {
      label: 'Total lunar cunoscut (rată + comisioane + asigurare)',
      strong: true,
      cell: (entry) => money(entry.knownMonthlyTotal, entry.monthlyIsPartial),
    },
    {
      label: 'Dobândă totală pe toată perioada',
      cell: (entry) => money(entry.totalInterest),
    },
    {
      label: 'Costul creditului cunoscut (dobândă + comisioane + asigurări)',
      cell: (entry) => money(entry.knownCreditCost, entry.totalIsPartial),
    },
    {
      label: 'Cost total cunoscut, cu prețul proprietății inclus',
      strong: true,
      cell: (entry) => money(entry.knownTotalCost, entry.totalIsPartial),
    },
    {
      label: `Diferență total lunar față de ${baselineLabel}`,
      cell: (entry, _scenario, delta) => deltaCell(delta.monthlyTotal, entry.isBaseline),
    },
    {
      label: `Diferență dobândă totală față de ${baselineLabel}`,
      cell: (entry, _scenario, delta) => deltaCell(delta.totalInterest, entry.isBaseline),
    },
    {
      label: `Diferență cost total față de ${baselineLabel}`,
      cell: (entry, _scenario, delta) => deltaCell(delta.totalCost, entry.isBaseline),
    },
    {
      label: `Diferență numerar la semnare față de ${baselineLabel}`,
      cell: (entry, _scenario, delta) => deltaCell(delta.cashToClose, entry.isBaseline),
    },
  ]

  return (
    <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <div className="hidden print:block">
        <p className="font-display text-xl font-medium">Comparație scenarii de credit ipotecar</p>
        <p className="mt-1 text-sm">
          {result.price === null
            ? 'Preț proprietate necunoscut'
            : `Preț proprietate: ${formatPrice(result.price, currency)}`}{' '}
          · Scenariu de referință: {baselineLabel} · Calculat pe HQS Imobiliare din
          valorile introduse de utilizator
        </p>
      </div>

      <div className="print:hidden">
        <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          Compari ofertele primite de tine, pentru aceeași proprietate. Nu afișăm dobânzi
          de bancă, nume de bănci sau clasamente: completezi fiecare scenariu din oferta
          concretă, iar scenariile nu sunt ordonate și niciunul nu este marcat ca „cel mai
          bun”. O rată lunară mai mică poate însemna o perioadă mai lungă și un cost total
          mai mare — vezi ambele cifre.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Câmp gol = necunoscut, nu zero. Scrie <strong>0</strong> doar dacă oferta
          confirmă că acel comision sau acea asigurare nu există. Totalurile cu
          necunoscute sunt etichetate parțiale, iar diferența față de scenariul de
          referință apare doar când ambele părți sunt complete pentru acea cifră.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${uid}-pret`} className="text-sm font-medium">
              Prețul proprietății (același pentru toate scenariile)
            </Label>
            <Input
              id={`${uid}-pret`}
              inputMode="decimal"
              placeholder="Necunoscut"
              value={priceField}
              onChange={(event) => {
                setCopied(false)
                setPriceField(event.target.value)
              }}
              className="mt-1.5 tabular-nums"
              aria-invalid={priceInvalid || undefined}
            />
            {priceInvalid ? (
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-400" role="alert">
                Prețul trebuie să fie un număr pozitiv; până atunci rămâne necunoscut.
              </p>
            ) : null}
          </div>
          <div>
            <Label htmlFor={`${uid}-moneda`} className="text-sm font-medium">
              Moneda tuturor valorilor
            </Label>
            <select
              id={`${uid}-moneda`}
              value={currency}
              onChange={(event) => {
                setCopied(false)
                setCurrency(event.target.value)
              }}
              className="mt-1.5 block w-full rounded-md border border-border bg-background px-3 py-2 text-sm sm:w-auto"
            >
              <option value="EUR">EUR</option>
              <option value="RON">RON</option>
            </select>
            <p className="mt-1 text-xs text-muted-foreground">
              Nu convertim între monede; introdu toate valorile în moneda aleasă.
            </p>
          </div>
        </div>

        <div
          className={`mt-6 grid gap-4 md:grid-cols-2 ${
            fields.length > 2 ? 'xl:grid-cols-4' : ''
          }`}
        >
          {fields.map((fieldValues, index) => {
            const entry = result.scenarios[index]
            return (
              <fieldset
                key={index}
                className="rounded-lg border border-border p-4"
                aria-label={entry?.label ?? defaultScenarioLabel(index)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <Label htmlFor={`${uid}-s${index}-eticheta`} className="text-sm font-medium">
                      Eticheta scenariului
                    </Label>
                    <Input
                      id={`${uid}-s${index}-eticheta`}
                      value={labels[index] ?? ''}
                      maxLength={MAX_LABEL_LENGTH}
                      onChange={(event) => {
                        setCopied(false)
                        setLabels((prev) =>
                          prev.map((label, i) => (i === index ? event.target.value : label)),
                        )
                      }}
                      className="mt-1.5"
                    />
                  </div>
                  {fields.length > MIN_SCENARIOS ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="mt-6 shrink-0"
                      onClick={() => removeScenario(index)}
                      aria-label={`Elimină ${entry?.label ?? defaultScenarioLabel(index)}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>

                <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={`${uid}-baza`}
                    checked={baselineIndex === index}
                    onChange={() => {
                      setCopied(false)
                      setBaselineIndex(index)
                    }}
                    className="h-4 w-4"
                  />
                  Scenariu de referință pentru diferențe
                </label>

                {FIELD_GROUPS.map((group) => (
                  <div key={group.title} className="mt-5">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      {group.title}
                    </h3>
                    <div className="mt-3 space-y-3">
                      {group.keys.map((key) => (
                        <div key={key}>
                          <Label
                            htmlFor={`${uid}-s${index}-${key}`}
                            className="text-sm font-medium"
                          >
                            {SCENARIO_FIELD_LABELS[key]}
                            {MONEY_KEYS.has(key) ? ` (${currency})` : ''}
                          </Label>
                          <Input
                            id={`${uid}-s${index}-${key}`}
                            inputMode="decimal"
                            step={key === 'annualRatePercent' ? '0.01' : '1'}
                            placeholder="Necunoscut"
                            value={fieldValues[key]}
                            onChange={(event) => setField(index, key, event.target.value)}
                            className="mt-1.5 tabular-nums"
                            aria-invalid={
                              invalidLabels[index]?.includes(SCENARIO_FIELD_LABELS[key]) ||
                              undefined
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                {(invalidLabels[index]?.length ?? 0) > 0 ? (
                  <p
                    className="mt-4 flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400"
                    role="alert"
                  >
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    Valori neacceptate (rămân necunoscute, nu sunt corectate automat):{' '}
                    {invalidLabels[index]?.join(', ')}. Dobândă 0–30%, perioadă întreagă
                    1–35 ani, avans 0–90%, comisioane și asigurări cel puțin 0.
                  </p>
                ) : null}
              </fieldset>
            )
          })}
        </div>

        {fields.length < MAX_SCENARIOS ? (
          <Button type="button" variant="outline" className="mt-4 gap-2" onClick={addScenario}>
            <Plus className="h-4 w-4" /> Adaugă un scenariu (maxim {MAX_SCENARIOS})
          </Button>
        ) : null}
      </div>

      <div className="mt-6 border-t border-border pt-5" aria-live="polite">
        <h3 className="font-display text-lg font-medium">
          Comparație față de {baselineLabel}
        </h3>
        <div className="mt-3 overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[560px] text-sm print:min-w-0 print:text-xs">
            <thead>
              <tr className="border-b border-border text-left">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  {result.price === null
                    ? 'Preț proprietate: necunoscut'
                    : `Preț proprietate: ${formatPrice(result.price, currency)}`}
                </th>
                {result.scenarios.map((entry) => (
                  <th key={entry.index} scope="col" className="py-2 pr-3 font-semibold">
                    {entry.label}
                    {entry.isBaseline ? (
                      <span className="block text-xs font-normal text-muted-foreground">
                        scenariu de referință
                      </span>
                    ) : null}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {entry.isComplete ? 'complet' : 'parțial'}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-b border-border/60">
                  <th
                    scope="row"
                    className={`py-2 pr-3 text-left align-top ${
                      row.strong ? 'font-semibold' : 'font-medium text-muted-foreground'
                    }`}
                  >
                    {row.label}
                  </th>
                  {result.scenarios.map((entry) => (
                    <td
                      key={entry.index}
                      className={`py-2 pr-3 align-top tabular-nums ${
                        row.strong ? 'font-semibold' : ''
                      }`}
                    >
                      {row.cell(
                        entry,
                        input.scenarios[entry.index] ?? emptyScenario(entry.index),
                        result.deltasVsBaseline[entry.index] ?? {
                          monthlyTotal: null,
                          totalInterest: null,
                          totalCost: null,
                          cashToClose: null,
                        },
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {result.scenarios.map((entry) =>
          entry.unknownLabels.length > 0 || entry.issues.length > 0 ? (
            <p key={entry.index} className="mt-2 text-xs leading-relaxed text-muted-foreground">
              <strong>{entry.label}:</strong>{' '}
              {[
                ...entry.issues,
                entry.unknownLabels.length > 0
                  ? `Necunoscute, neincluse în totalurile parțiale: ${entry.unknownLabels
                      .join(', ')
                      .toLowerCase()}.`
                  : '',
              ]
                .filter(Boolean)
                .join(' ')}
            </p>
          ) : null,
        )}
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Diferența „—” înseamnă că cel puțin o parte este parțială pentru acea cifră, deci
          comparația ar fi înșelătoare. Dobânda totală se compară și cu comisioane
          necunoscute, pentru că depinde doar de preț, avans, perioadă și dobândă.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap gap-2 print:hidden">
        <Button type="button" variant="outline" className="gap-2" onClick={copyShareLink}>
          <Link2 className="h-4 w-4" /> {copied ? 'Link copiat' : 'Copiază linkul cu comparația'}
        </Button>
        <Button type="button" variant="outline" className="gap-2" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Tipărește comparația
        </Button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Estimare orientativă din valorile introduse de tine, nu ofertă de credit și nu DAE.
        Calculul presupune dobânda, comisioanele lunare și asigurarea neschimbate pe toată
        perioada și fără rambursare anticipată; dobânda variabilă, asigurările reînnoite
        anual și comisioanele reale pot schimba totalul. Confirmă fiecare cifră în oferta
        scrisă a băncii înainte să decizi.
      </p>
    </div>
  )
}
