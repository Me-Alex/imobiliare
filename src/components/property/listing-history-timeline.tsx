'use client'

import { useState } from 'react'
import { CircleAlert, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  buildListingHistory,
  LISTING_HISTORY_GAP_LABELS,
  type ListingHistoryEvent,
} from '@/lib/listing-history'
import { PRICE_HISTORY_SOURCE_LABELS } from '@/lib/price-history'
import { formatDateRO, formatPrice } from '@/lib/utils'
import type { Property } from '@/lib/types'

const HISTORY_SHOWN = 10

function percentLabel(percent: number): string {
  const sign = percent > 0 ? '+' : ''
  return `${sign}${percent.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%`
}

function eventTitle(event: ListingHistoryEvent): string {
  switch (event.kind) {
    case 'published':
      return 'Anunț publicat'
    case 'created':
      return 'Anunț creat în platformă'
    case 'price_initial':
      return 'Preț inițial înregistrat'
    case 'price_change':
      return 'Preț modificat'
    case 'verified':
      return 'Date verificate administrativ'
    case 'last_update':
      return 'Ultima actualizare înregistrată'
  }
}

function eventDetail(event: ListingHistoryEvent): string | null {
  switch (event.kind) {
    case 'published':
      return 'Data înregistrată la publicarea anunțului.'
    case 'created':
      return 'Data la care anunțul a fost creat în platformă.'
    case 'price_initial':
      return event.newPrice !== undefined
        ? formatPrice(event.newPrice, event.currency ?? 'EUR')
        : null
    case 'price_change': {
      if (event.oldPrice === null || event.oldPrice === undefined || event.newPrice === undefined) {
        return null
      }
      const base = `${formatPrice(event.oldPrice, event.oldCurrency ?? event.currency ?? 'EUR')} → ${formatPrice(event.newPrice, event.currency ?? 'EUR')}`
      const percent =
        event.percent !== null && event.percent !== undefined
          ? ` (${percentLabel(event.percent)})`
          : ''
      const source = event.source ? ` · ${PRICE_HISTORY_SOURCE_LABELS[event.source]}` : ''
      return `${base}${percent}${source}`
    }
    case 'verified':
      return 'Verificarea administrativă a datelor declarate, înregistrată la această dată.'
    case 'last_update':
      return 'Ce anume s-a modificat nu este înregistrat separat.'
  }
}

/**
 * Public listing history timeline (Phase 61): recorded changes only,
 * gaps stated. Replaces the price-only list that used to sit inside the
 * price-context block, so price events are shown once, in context.
 */
export function ListingHistoryTimeline({ property }: { property: Property }) {
  const history = buildListingHistory(property)
  const [expanded, setExpanded] = useState(false)

  if (history.isDemo) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-amber-600/50 bg-amber-500/10 p-4 text-sm leading-relaxed">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
        <p>{LISTING_HISTORY_GAP_LABELS.demo}</p>
      </div>
    )
  }

  const shown = expanded ? history.events : history.events.slice(0, HISTORY_SHOWN)
  const hiddenCount = history.events.length - shown.length

  return (
    <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <p className="text-sm leading-relaxed text-muted-foreground">
        Doar modificări înregistrate efectiv (n={history.events.length}{' '}
        {history.events.length === 1 ? 'eveniment' : 'evenimente'}), de la cel mai recent la cel
        mai vechi. Nu reconstruim un istoric complet din date pe care nu le avem.
      </p>

      {history.events.length === 0 ? (
        <p className="mt-4 text-sm font-medium">
          Niciun eveniment înregistrat pentru acest anunț.
        </p>
      ) : (
        <ol className="mt-4 space-y-0">
          {shown.map((event, index) => {
            const detail = eventDetail(event)
            return (
              <li key={event.id} className="relative flex gap-4 pb-5 last:pb-0">
                {index < shown.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-[5px] top-3 h-full w-px bg-border"
                  />
                ) : null}
                <span
                  aria-hidden="true"
                  className="relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full border-2 border-primary bg-card"
                />
                <div className="min-w-0">
                  <p className="text-sm">
                    <span className="font-semibold">{eventTitle(event)}</span>{' '}
                    <span className="text-muted-foreground tabular-nums">
                      · {formatDateRO(event.at.slice(0, 10))}
                    </span>
                  </p>
                  {detail ? (
                    <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground tabular-nums">
                      {detail}
                    </p>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {hiddenCount > 0 || expanded ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded
            ? 'Arată mai puține evenimente'
            : `Arată toate cele ${history.events.length} evenimente înregistrate (+${hiddenCount} mai vechi)`}
        </Button>
      ) : null}

      <div className="mt-5 border-t border-dashed border-border pt-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Ce nu știm din istoricul înregistrat
        </p>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-muted-foreground">
          {history.gaps.map((gap) => (
            <li key={gap} className="flex items-start gap-2">
              <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
              {LISTING_HISTORY_GAP_LABELS[gap]}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
