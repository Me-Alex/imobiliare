'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Calculator, CheckCircle2, CircleAlert, FileText, Info, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  PRICE_HISTORY_DETAIL_LIMIT,
  PRICE_HISTORY_SOURCE_LABELS,
  priceChangePercent,
  summarizePriceHistory,
} from '@/lib/price-history'
import { formatDateRO, formatPrice, formatPricePerSqm } from '@/lib/utils'
import type { Property } from '@/lib/types'
import { computeZoneEvidence, transactionKind } from '@/lib/zone-evidence'
import {
  daysOnMarket,
  declaredCommissionAmount,
  deriveTrustChecklist,
  documentsReadiness,
  mortgageEstimate,
  priceContext,
  rentalUpfrontCash,
  TRUST_STATUS_LABELS,
  unknownPurchaseCosts,
  unknownRentCosts,
  type TrustStatus,
} from '@/lib/listing-trust'

function StatusBadge({ status }: { status: TrustStatus }) {
  const styles: Record<TrustStatus, string> = {
    verificat: 'border-primary/40 text-primary',
    declarat: 'border-border text-foreground',
    necompletat: 'border-dashed border-amber-600/60 text-amber-700 dark:text-amber-400',
    demo: 'border-0 bg-amber-700 text-white',
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-medium ${styles[status]}`}
    >
      {status === 'verificat' ? <CheckCircle2 className="h-3 w-3" /> : null}
      {status === 'necompletat' ? <CircleAlert className="h-3 w-3" /> : null}
      {TRUST_STATUS_LABELS[status]}
    </span>
  )
}

export function TrustChecklist({ property }: { property: Property }) {
  const items = deriveTrustChecklist(property)
  // Phase 31: project/developer absence is not a missing verification
  // (most homes are not in a named project) — excluded from the count,
  // still shown as its own honest item below.
  const counted = items.filter((i) => i.key !== 'proiect')
  const missing = counted.filter((i) => i.status === 'necompletat').length
  return (
    <div>
      {property.isDemo ? (
        <div className="mb-4 flex items-start gap-3 rounded-lg border border-amber-600/50 bg-amber-500/10 p-4 text-sm leading-relaxed">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <p>
            <strong>Anunț demonstrativ.</strong> Proprietatea nu este reală, iar verificările de
            mai jos nu se aplică — sunt afișate ca să vezi cum arată lista pentru un anunț real.
          </p>
        </div>
      ) : missing > 0 ? (
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          {missing} din {counted.length} verificări nu sunt completate în anunț. Le marcăm explicit,
          ca să știi ce să ceri înainte de vizionare sau ofertă — nu presupunem nimic în locul
          proprietarului.
        </p>
      ) : null}
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {items.map((item) => (
          <li key={item.key} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{item.label}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.detail}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">Pas următor:</span> {item.nextStep}
              </p>
            </div>
            <StatusBadge status={item.status} />
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        Publicarea anunțului nu reprezintă o garanție juridică. Informațiile juridice, cadastrale
        și costurile finale se validează documentar înainte de semnarea unei tranzacții.
      </p>
    </div>
  )
}

const HISTORY_SHOWN = 10

function percentLabel(percent: number): string {
  const sign = percent > 0 ? '+' : ''
  return `${sign}${percent.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%`
}

/**
 * Recorded price history (Phase 5 slice 2). Absent history (pre-migration,
 * demo, D1 legacy) keeps the honest "Indisponibil" state; a lone initial
 * baseline says recording started then and claims no earlier knowledge.
 */
function PriceHistoryCell({ property }: { property: Property }) {
  const summary = property.priceHistory ? summarizePriceHistory(property.priceHistory) : null
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        Istoric de preț
      </p>
      {property.isDemo ? (
        <>
          <p className="mt-1 font-display text-xl font-medium">Demo</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Anunț demonstrativ — nu are istoric de preț.
          </p>
        </>
      ) : !summary ? (
        <>
          <p className="mt-1 font-display text-xl font-medium">Indisponibil</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Nu înregistrăm încă modificările de preț ale anunțurilor.
          </p>
        </>
      ) : summary.entries.length === 0 ? (
        <>
          <p className="mt-1 font-display text-xl font-medium">Fără înregistrări</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Acest anunț nu are încă o înregistrare în istoricul de preț.
          </p>
        </>
      ) : summary.onlyInitial ? (
        <>
          <p className="mt-1 font-display text-xl font-medium">Fără modificări</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Înregistrare din{' '}
            {summary.recordingSince ? formatDateRO(summary.recordingSince.slice(0, 10)) : '—'}.
            Nicio modificare de preț înregistrată; modificările dinaintea activării istoricului
            nu sunt cunoscute.
          </p>
        </>
      ) : (
        <>
          <p className="mt-1 font-display text-xl font-medium tabular-nums">
            {summary.lastChange?.priceChangePercent !== null &&
            summary.lastChange?.priceChangePercent !== undefined
              ? percentLabel(summary.lastChange.priceChangePercent)
              : `${summary.changeCount} ${summary.changeCount === 1 ? 'modificare' : 'modificări'}`}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.lastChange
              ? `Ultima modificare: ${formatPrice(summary.lastChange.previousPrice, summary.lastChange.previousCurrency)} → ${formatPrice(summary.lastChange.newPrice, summary.lastChange.currency)}, ${formatDateRO(summary.lastChange.priceLastChangeAt.slice(0, 10))}.`
              : null}
          </p>
        </>
      )}
    </div>
  )
}

function PriceHistoryList({ property }: { property: Property }) {
  if (property.isDemo || !property.priceHistory || property.priceHistory.length === 0) {
    return null
  }
  const summary = summarizePriceHistory(property.priceHistory)
  if (summary.onlyInitial) return null
  const shown = summary.entries.slice(0, HISTORY_SHOWN)
  const hiddenCount = summary.entries.length - shown.length
  const boundedOut =
    summary.entries.length >= PRICE_HISTORY_DETAIL_LIMIT && summary.recordingSince === null
  return (
    <div className="mt-4 border-t border-border pt-4">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        Modificări de preț înregistrate
      </p>
      <ul className="mt-2 divide-y divide-border">
        {shown.map((entry, index) => {
          const percent = priceChangePercent(
            entry.oldPrice,
            entry.newPrice,
            entry.oldCurrency ?? entry.currency,
            entry.currency,
          )
          return (
            <li
              key={entry.id ?? `${entry.changedAt}-${index}`}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"
            >
              <span className="text-muted-foreground tabular-nums">
                {formatDateRO(entry.changedAt.slice(0, 10))}
              </span>
              {entry.source === 'initial' || entry.oldPrice === null ? (
                <span className="tabular-nums">
                  Preț inițial înregistrat: {formatPrice(entry.newPrice, entry.currency)}
                </span>
              ) : (
                <span className="tabular-nums">
                  {formatPrice(entry.oldPrice, entry.oldCurrency ?? entry.currency)} →{' '}
                  <strong>{formatPrice(entry.newPrice, entry.currency)}</strong>
                  {percent !== null ? (
                    <span className={percent < 0 ? 'font-semibold text-primary' : 'font-semibold'}>
                      {' '}
                      ({percentLabel(percent)})
                    </span>
                  ) : null}
                </span>
              )}
              <span className="w-full text-xs text-muted-foreground sm:w-auto">
                {PRICE_HISTORY_SOURCE_LABELS[entry.source]}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        {hiddenCount > 0
          ? `+ încă ${hiddenCount} ${hiddenCount === 1 ? 'înregistrare mai veche' : 'înregistrări mai vechi'}. `
          : null}
        {boundedOut
          ? `Afișăm cele mai recente ${PRICE_HISTORY_DETAIL_LIMIT} de înregistrări. `
          : summary.recordingSince
            ? `Înregistrare din ${formatDateRO(summary.recordingSince.slice(0, 10))}; modificările dinaintea activării istoricului nu sunt cunoscute.`
            : 'Modificările dinaintea activării istoricului nu sunt cunoscute.'}
      </p>
    </div>
  )
}

export function PriceContextBlock({
  property,
  candidates,
}: {
  property: Property
  candidates: Property[]
}) {
  const evidence = useMemo(
    () => computeZoneEvidence(candidates, property.zone),
    [candidates, property.zone],
  )
  const ctx = priceContext(property, evidence.medianPricePerSqm, evidence.saleSample)
  const days = daysOnMarket(property.createdAt)
  const kind = transactionKind(property.transaction)

  return (
    <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Preț pe metru pătrat
          </p>
          <p className="mt-1 font-display text-xl font-medium tabular-nums">
            {property.areaSqm > 0 && property.currency === 'EUR'
              ? formatPricePerSqm(property.price / property.areaSqm)
              : '—'}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Timp în piață
          </p>
          <p className="mt-1 font-display text-xl font-medium tabular-nums">
            {property.isDemo
              ? 'Demo'
              : days === null
                ? 'Necunoscut'
                : days === 0
                  ? 'Publicat azi'
                  : `${days} ${days === 1 ? 'zi' : 'zile'}`}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">de la publicarea anunțului</p>
        </div>
        <PriceHistoryCell property={property} />
      </div>

      <PriceHistoryList property={property} />

      <div className="mt-4 border-t border-border pt-4 text-sm leading-relaxed">
        {property.isDemo ? (
          <p className="text-muted-foreground">
            Anunț demonstrativ — nu îl comparăm cu mediana zonei și nu intră în statisticile zonei.
          </p>
        ) : kind !== 'sale' ? (
          <p className="text-muted-foreground">
            Comparația €/m² cu mediana zonei se aplică vânzărilor; pentru închirieri vezi mediana
            chiriilor pe{' '}
            <Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/zone`}>
              pagina zonei
            </Link>
            .
          </p>
        ) : ctx ? (
          <p>
            Mediana zonei {property.zone} este{' '}
            <strong className="tabular-nums">{formatPricePerSqm(ctx.zoneMedianPricePerSqm)}</strong>{' '}
            (n={ctx.sample} anunțuri reale de vânzare, Demo exclus). Acest anunț este cu{' '}
            <strong className="tabular-nums">
              {Math.abs(ctx.deltaPercent).toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%
            </strong>{' '}
            {ctx.deltaPercent >= 0 ? 'peste' : 'sub'} mediană — diferența poate reflecta starea,
            etajul sau finisajele, nu automat o supraevaluare.
          </p>
        ) : (
          <p className="text-muted-foreground">
            Nu există încă suficiente anunțuri reale de vânzare în {property.zone} pentru o mediană
            credibilă (n={evidence.saleSample}), așa că nu afișăm o comparație de preț.
          </p>
        )}
      </div>
    </div>
  )
}

const DOWN_PAYMENT_OPTIONS = [10, 15, 20, 25, 30]
const YEAR_OPTIONS = [15, 20, 25, 30]

function KnownDeclaredCosts({ property }: { property: Property }) {
  const commission = declaredCommissionAmount(property)
  const monthlyKnown = property.monthlyCosts !== null && property.monthlyCosts !== undefined
  if (!commission && !monthlyKnown) return null
  const verified = property.trustVerificationStatus === 'VERIFIED' && Boolean(property.verifiedAt)
  const provenance = verified ? 'verificat administrativ' : 'declarat în anunț, neverificat'
  return (
    <div className="mt-5 border-t border-border pt-4">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        Costuri cunoscute din anunț
      </p>
      <dl className="mt-2 space-y-2 text-sm">
        {commission ? (
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted-foreground">
              Comision de intermediere <span className="text-xs">({provenance})</span>
            </dt>
            <dd className="font-medium tabular-nums">
              {commission.amount === 0 ? 'Fără comision' : formatPrice(commission.amount, commission.currency)}
            </dd>
          </div>
        ) : null}
        {monthlyKnown ? (
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted-foreground">
              Costuri lunare (întreținere + utilități) <span className="text-xs">({provenance})</span>
            </dt>
            <dd className="font-medium tabular-nums">
              {formatPrice(property.monthlyCosts ?? 0, property.monthlyCostsCurrency ?? property.currency)} / lună
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  )
}

/**
 * Cash needed at signing for a rental (Phase 21), declared lines only:
 * deposit + rent in advance + tenant commission. Partial totals are
 * labelled and the unknown lines stay listed, never treated as 0.
 */
function RentalUpfrontCash({ property }: { property: Property }) {
  const upfront = rentalUpfrontCash(property)
  return (
    <div className="mt-5 border-t border-border pt-4">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        Numerar necesar la semnare{upfront.isPartial ? ' (parțial)' : ''}
      </p>
      <dl className="mt-2 space-y-2 text-sm">
        {upfront.lines.map((line) => (
          <div key={line.label} className="flex items-baseline justify-between gap-4">
            <dt className="text-muted-foreground">{line.label}</dt>
            <dd className="font-medium tabular-nums">
              {line.amount === null
                ? <span className="text-amber-700 dark:text-amber-400">necunoscut</span>
                : formatPrice(line.amount, property.currency)}
            </dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 border-t border-border pt-2">
          <dt className="font-semibold">
            {upfront.isPartial ? 'Total cunoscut la semnare' : 'Total la semnare'}
          </dt>
          <dd className="font-display text-lg font-medium tabular-nums">
            {upfront.knownTotal === null ? '—' : formatPrice(upfront.knownTotal, property.currency)}
          </dd>
        </div>
      </dl>
      {upfront.isPartial ? (
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Total parțial: nu include {upfront.unknownLabels.join(', ').toLowerCase()}. Confirmă
          sumele în scris înainte de semnare.
        </p>
      ) : null}
    </div>
  )
}

export function AffordabilityBlock({ property }: { property: Property }) {
  const kind = transactionKind(property.transaction)
  const [downPct, setDownPct] = useState(20)
  const [years, setYears] = useState(25)
  const [rate, setRate] = useState('5.5')
  const rateNum = Number(rate.replace(',', '.'))
  const estimate = useMemo(
    () =>
      mortgageEstimate({
        price: property.price,
        downPaymentPercent: downPct,
        years,
        annualRatePercent: Number.isFinite(rateNum) ? rateNum : 0,
      }),
    [property.price, downPct, years, rateNum],
  )

  if (kind === 'rent') {
    return (
      <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Chirie lunară
            </p>
            <p className="mt-1 font-display text-2xl font-medium tabular-nums">
              {formatPrice(property.price, property.currency)}
              <span className="text-sm text-muted-foreground"> / lună</span>
            </p>
          </div>
          <p className="pb-1 text-sm text-muted-foreground">
            {property.monthlyCosts != null
              ? 'Costurile lunare declarate sunt mai jos; totalul depinde și de costurile rămase necunoscute.'
              : 'Totalul lunar real depinde de costurile nepublicate mai jos.'}
          </p>
        </div>
        <KnownDeclaredCosts property={property} />
        <RentalUpfrontCash property={property} />
        <UnknownCosts title="Costuri necunoscute, de confirmat" items={unknownRentCosts(property)} />
      </div>
    )
  }

  const calculatorHref = `/calculator-ipotecar?pret=${Math.round(property.price)}&avans=${downPct}&ani=${years}&dobanda=${Number.isFinite(rateNum) ? rateNum : ''}`

  return (
    <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <div>
            <Label className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Avans
            </Label>
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Procent avans">
              {DOWN_PAYMENT_OPTIONS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  aria-pressed={downPct === pct}
                  onClick={() => setDownPct(pct)}
                  className={`rounded-md border px-3 py-1.5 text-sm tabular-nums transition-colors ${
                    downPct === pct
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background hover:bg-accent'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Perioadă credit
            </Label>
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Perioadă credit în ani">
              {YEAR_OPTIONS.map((y) => (
                <button
                  key={y}
                  type="button"
                  aria-pressed={years === y}
                  onClick={() => setYears(y)}
                  className={`rounded-md border px-3 py-1.5 text-sm tabular-nums transition-colors ${
                    years === y
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background hover:bg-accent'
                  }`}
                >
                  {y} ani
                </button>
              ))}
            </div>
          </div>
          <div className="max-w-[220px]">
            <Label htmlFor="listing-rate" className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Dobândă anuală (%)
            </Label>
            <Input
              id="listing-rate"
              inputMode="decimal"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
              className="mt-2 tabular-nums"
              aria-describedby="listing-rate-hint"
            />
            <p id="listing-rate-hint" className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Valoare de exemplu — înlocuiește-o cu dobânda din oferta băncii tale.
            </p>
          </div>
        </div>

        <div aria-live="polite">
          {estimate ? (
            <dl className="space-y-3 text-sm">
              <div className="flex items-baseline justify-between gap-4 border-b border-border pb-3">
                <dt className="text-muted-foreground">Rată lunară estimată</dt>
                <dd className="font-display text-2xl font-medium tabular-nums">
                  {formatPrice(estimate.monthlyPayment, property.currency)}
                </dd>
              </div>
              <Row label={`Avans (${downPct}%)`} value={formatPrice(estimate.downPayment, property.currency)} />
              <Row label="Sumă împrumutată" value={formatPrice(estimate.loanAmount, property.currency)} />
              <Row label="Dobândă totală estimată" value={formatPrice(estimate.totalInterest, property.currency)} />
              <Row label="Total plătit băncii" value={formatPrice(estimate.totalPaid, property.currency)} />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">Prețul anunțului nu permite o estimare.</p>
          )}
          <Button asChild variant="outline" className="mt-4 gap-2">
            <Link href={calculatorHref}>
              <Calculator className="h-4 w-4" /> Deschide calculatorul complet
            </Link>
          </Button>
        </div>
      </div>

      <KnownDeclaredCosts property={property} />
      <UnknownCosts title="Costuri de achiziție neincluse în estimare" items={unknownPurchaseCosts(property)} />
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Estimare orientativă, nu ofertă de credit. Rata reală depinde de bancă, DAE, eligibilitate
        și evaluarea proprietății.
      </p>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  )
}

function UnknownCosts({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <div className="mt-5 border-t border-dashed border-border pt-4">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{title}</p>
      <ul className="mt-2 grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2">
            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function DocumentsReadiness({
  property,
  isAuthenticated,
  onRequestDocuments,
}: {
  property: Property
  isAuthenticated: boolean
  onRequestDocuments: () => void
}) {
  const docs = documentsReadiness(property)
  return (
    <div>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {docs.map((doc) => (
          <li key={doc.key} className="flex items-center justify-between gap-4 p-4">
            <div className="flex min-w-0 items-start gap-3">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="text-sm font-semibold">{doc.label}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{doc.detail}</p>
              </div>
            </div>
            <StatusBadge status={doc.status} />
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" onClick={onRequestDocuments}>
          Solicită documentele disponibile
        </Button>
        {isAuthenticated ? (
          <Button asChild variant="ghost">
            <Link href="/cont/documente">Documentele mele</Link>
          </Button>
        ) : null}
        {isAuthenticated ? (
          <Button asChild variant="ghost">
            <Link href="/cont/tranzactii">Dosarul de tranzacție</Link>
          </Button>
        ) : null}
      </div>
      {!isAuthenticated ? (
        <p className="mt-2 text-xs text-muted-foreground">
          După autentificare, documentele și semnăturile se urmăresc în cont, în dosarul de
          tranzacție.
        </p>
      ) : null}
    </div>
  )
}
