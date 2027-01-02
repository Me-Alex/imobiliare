'use client'

import { useMemo, useState } from 'react'
import { Calculator, CheckCircle2, Info, Landmark, Sparkles, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import {
  calculateRentScenario,
  calculateSaleScenario,
  isRentalProperty,
} from '@/lib/property-insights'
import { formatPrice } from '@/lib/utils'
import type { Property } from '@/lib/types'

interface PropertyCostSimulatorProps {
  property: Property
  onAskAi?: (prompt: string) => void
  embedded?: boolean
}

export function PropertyCostSimulator({ property, onAskAi, embedded = false }: PropertyCostSimulatorProps) {
  const rental = isRentalProperty(property)

  if (rental) {
    return <RentBudgetSimulator property={property} onAskAi={onAskAi} embedded={embedded} />
  }

  return <SaleFinancingSimulator property={property} onAskAi={onAskAi} embedded={embedded} />
}

function SaleFinancingSimulator({
  property,
  onAskAi,
  embedded,
}: {
  property: Property
  onAskAi?: (prompt: string) => void
  embedded: boolean
}) {
  const [downPaymentPercent, setDownPaymentPercent] = useState(20)
  const [loanYears, setLoanYears] = useState(25)
  const [annualInterestRate, setAnnualInterestRate] = useState(5.6)

  const scenario = useMemo(
    () =>
      calculateSaleScenario({
        price: property.price,
        downPaymentPercent,
        loanYears,
        annualInterestRate,
      }),
    [annualInterestRate, downPaymentPercent, loanYears, property.price],
  )

  return (
    <div className={embedded ? '' : 'rounded-2xl border bg-card p-5 shadow-xs sm:p-6'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1">
              <Calculator className="h-3 w-3 text-primary" aria-hidden="true" />
              Simulator achiziție
            </Badge>
            <span className="text-xs text-muted-foreground">
              Preț listare: {formatPrice(property.price, property.currency)}
            </span>
          </div>
          <h3 className="mt-2 text-lg font-semibold tracking-tight">
            Rată ipotecară și buget total la semnare
          </h3>
        </div>

        {onAskAi ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() =>
              onAskAi(
                `Simulează achiziția pentru ${formatPrice(property.price, property.currency)} cu avans ${downPaymentPercent}% pe ${loanYears} ani și explică-mi taxele notariale.`,
              )
            }
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Detaliază în AI
          </Button>
        ) : null}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        {/* Interactive Sliders */}
        <div className="space-y-5">
          {/* Down Payment */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <Label htmlFor="sim-down-payment" className="font-medium">
                Avans ({downPaymentPercent}%)
              </Label>
              <span className="font-semibold tabular-nums text-foreground">
                {formatPrice(scenario.downPaymentEur, property.currency)}
              </span>
            </div>
            <Slider
              id="sim-down-payment"
              aria-label="Procent avans"
              value={[downPaymentPercent]}
              onValueChange={([val]) => {
                if (typeof val === 'number') setDownPaymentPercent(val)
              }}
              min={15}
              max={60}
              step={5}
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {[15, 20, 30, 50].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDownPaymentPercent(preset)}
                  aria-pressed={downPaymentPercent === preset}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                    downPaymentPercent === preset
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>
          </div>

          {/* Loan Years */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <Label htmlFor="sim-loan-years" className="font-medium">
                Durată credit
              </Label>
              <span className="font-semibold tabular-nums text-foreground">{loanYears} ani</span>
            </div>
            <Slider
              id="sim-loan-years"
              aria-label="Durata creditului în ani"
              value={[loanYears]}
              onValueChange={([val]) => {
                if (typeof val === 'number') setLoanYears(val)
              }}
              min={10}
              max={30}
              step={5}
            />
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>10 ani</span>
              <span>20 ani</span>
              <span>30 ani</span>
            </div>
          </div>

          {/* Annual Interest Rate */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <Label htmlFor="sim-interest-rate" className="font-medium">
                Dobândă anuală estimată
              </Label>
              <span className="font-semibold tabular-nums text-foreground">
                {annualInterestRate.toFixed(1)}%
              </span>
            </div>
            <Slider
              id="sim-interest-rate"
              aria-label="Dobânda anuală estimată"
              value={[annualInterestRate]}
              onValueChange={([val]) => {
                if (typeof val === 'number') setAnnualInterestRate(val)
              }}
              min={3.5}
              max={9.0}
              step={0.1}
            />
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>3,5% (fixă promo)</span>
              <span>5,6% (reper piață)</span>
              <span>9,0%</span>
            </div>
          </div>
        </div>

        {/* Financial Breakdown Card */}
        <div className="flex flex-col justify-between rounded-xl border bg-muted/20 p-4 sm:p-5">
          <div>
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-center">
              <p className="text-xs font-medium text-muted-foreground">Rată lunară estimată</p>
              <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums text-primary">
                {formatPrice(scenario.monthlyPaymentEur, property.currency)}
                <span className="ml-1 text-sm font-normal text-muted-foreground">/ lună</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Credit finanțat: {formatPrice(scenario.loanAmountEur, property.currency)}
              </p>
            </div>

            <div className="mt-4 space-y-2.5 text-sm">
              <CostRow
                label={`Avans (${downPaymentPercent}%)`}
                value={formatPrice(scenario.downPaymentEur, property.currency)}
              />
              <CostRow
                label="Onorariu notarial estimat"
                value={`~${formatPrice(scenario.notaryEstimateEur, property.currency)}`}
              />
              <CostRow
                label="Taxă intabulare ANCPI (0,15%)"
                value={`~${formatPrice(scenario.ancpiFeeEur, property.currency)}`}
              />
              <div className="border-t pt-2.5">
                <CostRow
                  label="Disponibil estimat la semnare"
                  value={`~${formatPrice(scenario.totalUpfrontCashEur, property.currency)}`}
                  emphasized
                />
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-lg bg-background/80 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
            <Landmark className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Calcul orientativ în EUR, fără comisioane bancare, asigurări sau eventuală cotă TVA. Onorariul notarial exact se calculează la cursul BNR din ziua autentificării.
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

function RentBudgetSimulator({
  property,
  onAskAi,
  embedded,
}: {
  property: Property
  onAskAi?: (prompt: string) => void
  embedded: boolean
}) {
  const [depositMonths, setDepositMonths] = useState(1)
  const [contractMonths, setContractMonths] = useState(12)
  const [includeBrokerageHalfMonth, setIncludeBrokerageHalfMonth] = useState(false)

  const scenario = useMemo(
    () =>
      calculateRentScenario({
        monthlyRent: property.price,
        depositMonths,
        contractMonths,
        includeBrokerageHalfMonth,
      }),
    [contractMonths, depositMonths, includeBrokerageHalfMonth, property.price],
  )

  return (
    <div className={embedded ? '' : 'rounded-2xl border bg-card p-5 shadow-xs sm:p-6'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Badge variant="secondary" className="gap-1">
            <Wallet className="h-3 w-3 text-primary" aria-hidden="true" />
            Simulator buget închiriere
          </Badge>
          <h3 className="mt-2 text-lg font-semibold tracking-tight">
            Costuri inițiale la mutare și buget contractual
          </h3>
        </div>
        {onAskAi ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() =>
              onAskAi(
                `Ce clauze și acte verificăm la închirierea proprietății „${property.title}” (${formatPrice(property.price, property.currency)}/lună)?`,
              )
            }
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Întreabă AI despre contract
          </Button>
        ) : null}
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium">Garanție solicitată uzual</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { months: 1, label: '1 lună garanție (standard)' },
                { months: 2, label: '2 luni garanție (mobilier premium)' },
              ].map((option) => (
                <button
                  key={option.months}
                  type="button"
                  onClick={() => setDepositMonths(option.months)}
                  aria-pressed={depositMonths === option.months}
                  className={`rounded-xl border p-3 text-left text-xs font-medium transition-colors ${
                    depositMonths === option.months
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'bg-background text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Durată contract simulată</p>
            <div className="grid grid-cols-3 gap-2">
              {[6, 12, 24].map((months) => (
                <button
                  key={months}
                  type="button"
                  onClick={() => setContractMonths(months)}
                  aria-pressed={contractMonths === months}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                    contractMonths === months
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'bg-background text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {months} luni
                </button>
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border bg-muted/15 p-3 text-xs">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={includeBrokerageHalfMonth}
              onChange={(e) => setIncludeBrokerageHalfMonth(e.target.checked)}
            />
            <span>Include estimare comision intermediere (50% dintr-o chirie lunară)</span>
          </label>
        </div>

        <div className="flex flex-col justify-between rounded-xl border bg-muted/20 p-4 sm:p-5">
          <div>
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-center">
              <p className="text-xs font-medium text-muted-foreground">Buget estimat la semnare & mutare</p>
              <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums text-primary">
                {formatPrice(scenario.moveInTotalEur, property.currency)}
              </p>
            </div>

            <div className="mt-4 space-y-2.5 text-sm">
              <CostRow
                label="Chiria primei luni"
                value={formatPrice(scenario.firstMonthRentEur, property.currency)}
              />
              <CostRow
                label={`Garanție returnabilă (${depositMonths} ${depositMonths === 1 ? 'lună' : 'luni'})`}
                value={formatPrice(scenario.securityDepositEur, property.currency)}
              />
              {includeBrokerageHalfMonth ? (
                <CostRow
                  label="Comision intermediere (50%)"
                  value={formatPrice(scenario.brokerageEstimateEur, property.currency)}
                />
              ) : null}
              <div className="border-t pt-2.5">
                <CostRow
                  label={`Valoare totală (${contractMonths} luni)`}
                  value={formatPrice(scenario.contractTotalEur, property.currency)}
                  emphasized
                />
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-lg bg-background/80 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Utilitățile lunare și întreținerea se achită separat conform consumului și procesului-verbal de predare-primire semnat în HQS.
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

function CostRow({
  label,
  value,
  emphasized = false,
}: {
  label: string
  value: string
  emphasized?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={emphasized ? 'font-semibold text-foreground' : 'text-muted-foreground'}>
        {emphasized ? (
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {label}
          </span>
        ) : (
          label
        )}
      </span>
      <span className={`tabular-nums ${emphasized ? 'font-bold text-foreground' : 'font-medium'}`}>
        {value}
      </span>
    </div>
  )
}
