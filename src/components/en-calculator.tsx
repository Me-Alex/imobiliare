'use client'

import { useMemo, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { t, type ChromeKey } from '@/lib/i18n'
import {
  computeAcquisition,
  computeMonthlyOwnership,
  EMPTY_OFFER_INPUT,
  type CostLineKey,
  type OfferCostsInput,
} from '@/lib/offer-costs'
import { formatPrice } from '@/lib/utils'

/**
 * English mortgage + total-acquisition calculator (Phase 10 slice 2).
 * Same pure libs as the Romanian calculator (offer-costs +
 * mortgageEstimate); only the labels are English. Fee inputs start
 * empty: unknown, never defaulted, totals labelled partial.
 */

const LINE_LABEL_KEYS: Record<CostLineKey, ChromeKey> = {
  pret: 'calculator.price',
  comision: 'calculator.commissionPercent',
  notar: 'calculator.notary',
  'carte-funciara': 'calculator.landBook',
  evaluare: 'calculator.evaluation',
  banca: 'calculator.bankFees',
  asigurari: 'calculator.unknown',
  'alte-costuri': 'calculator.unknown',
}

type NumericField = {
  key: keyof OfferCostsInput
  labelKey: ChromeKey
  step: string
}

const FIELDS: NumericField[] = [
  { key: 'askingPrice', labelKey: 'calculator.price', step: '1000' },
  { key: 'downPaymentPercent', labelKey: 'calculator.downPaymentPercent', step: '1' },
  { key: 'loanYears', labelKey: 'calculator.years', step: '1' },
  { key: 'annualRatePercent', labelKey: 'calculator.rate', step: '0.1' },
  { key: 'commissionPercent', labelKey: 'calculator.commissionPercent', step: '0.1' },
  { key: 'notary', labelKey: 'calculator.notary', step: '50' },
  { key: 'landBook', labelKey: 'calculator.landBook', step: '50' },
  { key: 'evaluation', labelKey: 'calculator.evaluation', step: '50' },
  { key: 'bankFees', labelKey: 'calculator.bankFees', step: '50' },
  { key: 'monthlyCosts', labelKey: 'calculator.monthlyCosts', step: '10' },
]

function parseField(value: string): number | null {
  if (!value.trim()) return null
  const parsed = Number(value.replace(',', '.'))
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

export function EnCalculator() {
  const [values, setValues] = useState<Record<string, string>>({})
  const input: OfferCostsInput = useMemo(() => {
    const next = { ...EMPTY_OFFER_INPUT }
    for (const field of FIELDS) {
      const parsed = parseField(values[field.key] ?? '')
      ;(next[field.key] as number | null) = parsed
    }
    return next
  }, [values])

  const acquisition = computeAcquisition(input)
  const monthly = computeMonthlyOwnership(input, acquisition.mortgage)
  const hasPrice = input.askingPrice !== null && input.askingPrice > 0

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <form
        aria-label={t('en', 'calculator.title')}
        className="grid gap-5 sm:grid-cols-2"
        onSubmit={(event) => event.preventDefault()}
      >
        {FIELDS.map((field) => (
          <div key={field.key} className="space-y-2">
            <Label htmlFor={`en-calc-${field.key}`}>{t('en', field.labelKey)}</Label>
            <Input
              id={`en-calc-${field.key}`}
              inputMode="decimal"
              type="number"
              min="0"
              step={field.step}
              value={values[field.key] ?? ''}
              onChange={(event) =>
                setValues((current) => ({ ...current, [field.key]: event.target.value }))
              }
              className="min-h-11"
            />
          </div>
        ))}
      </form>

      <div aria-live="polite">
        {!hasPrice ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t('en', 'calculator.enterPrice')}
          </p>
        ) : (
          <>
            <dl className="space-y-3">
              {acquisition.lines.map((line) => (
                <div key={line.key} className="flex items-baseline justify-between gap-4 border-b border-border/60 pb-2">
                  <dt className="text-sm text-muted-foreground">
                    {line.key === 'pret'
                      ? t('en', 'calculator.price')
                      : line.key === 'comision'
                        ? 'Buyer commission'
                        : line.key === 'asigurari'
                          ? 'Upfront insurance'
                          : line.key === 'alte-costuri'
                            ? 'Other acquisition costs'
                            : t('en', LINE_LABEL_KEYS[line.key])}
                  </dt>
                  <dd className="tabular-nums">
                    {line.amount !== null
                      ? formatPrice(Math.round(line.amount), 'EUR')
                      : t('en', 'calculator.unknown')}
                  </dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 pt-1">
                <dt className="font-medium">{t('en', 'calculator.knownTotal')}</dt>
                <dd className="font-medium tabular-nums">
                  {acquisition.knownTotal !== null
                    ? formatPrice(Math.round(acquisition.knownTotal), 'EUR')
                    : t('en', 'calculator.unknown')}
                  {acquisition.isPartial ? (
                    <span className="block text-xs font-normal text-muted-foreground">
                      {t('en', 'calculator.partial')}
                    </span>
                  ) : null}
                </dd>
              </div>
            </dl>

            {acquisition.mortgage ? (
              <dl className="mt-8 space-y-3">
                {(
                  [
                    [t('en', 'calculator.monthlyPayment'), acquisition.mortgage.monthlyPayment],
                    [t('en', 'calculator.loanAmount'), acquisition.mortgage.loanAmount],
                    [t('en', 'calculator.downPayment'), acquisition.mortgage.downPayment],
                    [t('en', 'calculator.totalInterest'), acquisition.mortgage.totalInterest],
                    ...(acquisition.knownCashToClose !== null
                      ? [[t('en', 'calculator.cashToClose'), acquisition.knownCashToClose] as const]
                      : []),
                    ...(monthly.knownTotal !== null
                      ? [[t('en', 'calculator.monthlyTotal'), monthly.knownTotal] as const]
                      : []),
                  ] as ReadonlyArray<readonly [string, number]>
                ).map(([label, amount]) => (
                  <div key={label} className="flex items-baseline justify-between gap-4">
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="tabular-nums">{formatPrice(Math.round(amount), 'EUR')}</dd>
                  </div>
                ))}
                {(acquisition.cashIsPartial || monthly.isPartial) && (
                  <p className="text-xs text-muted-foreground">{t('en', 'calculator.partial')}</p>
                )}
              </dl>
            ) : (
              <p className="mt-8 text-sm leading-relaxed text-muted-foreground">
                {t('en', 'calculator.mortgageNeedsInputs')}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
