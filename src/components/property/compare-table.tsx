'use client'

import { useMemo, useState } from 'react'
import { MapPin, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import {
  buildCompareRows,
  deriveTradeoffs,
  differencesOnly,
  type CompareContext,
} from '@/lib/shortlist'
import type { Property } from '@/lib/types'
import { FallbackImage } from '@/components/property/fallback-image'

interface CompareTableProps {
  properties: Property[]
  /** Null while the catalogue (for zone medians) is still loading. */
  contexts: Record<string, CompareContext> | null
  onRemove?: (id: string) => void
}

/**
 * Shared by the compare sheet and the shareable /compara page.
 * Trade-off sentences first, then the ledger table; best-in-row is a
 * quiet accent wash, only for a unique best.
 */
export function CompareTable({ properties, contexts, onRemove }: CompareTableProps) {
  const [diffOnly, setDiffOnly] = useState(false)
  const effectiveContexts = useMemo(() => contexts ?? {}, [contexts])
  const tradeoffs = useMemo(
    () => deriveTradeoffs(properties, effectiveContexts),
    [properties, effectiveContexts],
  )
  const rows = useMemo(() => {
    const all = buildCompareRows(properties, effectiveContexts)
    return diffOnly ? differencesOnly(all) : all
  }, [properties, effectiveContexts, diffOnly])

  return (
    <div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {properties.map((property) => {
          const gallery: string[] = property.galleryUrls ? JSON.parse(property.galleryUrls) : []
          const coverImage = property.coverUrl || gallery[0] || '/property-placeholder.svg'
          return (
            <div key={property.id} className="overflow-hidden rounded-lg border bg-card">
              <div className="relative aspect-video">
                <FallbackImage variant="card" sizes="(min-width: 768px) 33vw, 100vw" loading="lazy" decoding="async" src={coverImage} alt={property.title} className="h-full w-full object-cover" />
                {onRemove && (
                  <Button
                    variant="secondary"
                    size="icon"
                    aria-label={`Scoate ${property.title} din comparație`}
                    className="absolute right-2 top-2 h-8 w-8"
                    onClick={() => onRemove(property.id)}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
              <div className="p-3">
                <h3 className="line-clamp-2 text-sm font-semibold">
                  <a href={`/proprietati/${encodeURIComponent(property.slug)}`} className="hover:underline">
                    {property.title}
                  </a>
                </h3>
                {property.isDemo && (
                  <span className="mt-1 inline-flex rounded-sm bg-amber-500 px-2 py-0.5 text-[10px] font-semibold text-white">
                    Demo
                  </span>
                )}
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="line-clamp-1">{property.zone}, București</span>
                </p>
              </div>
            </div>
          )
        })}
      </div>

      {tradeoffs.length > 0 && (
        <section aria-label="Compromisuri" className="mt-6 rounded-lg border bg-card p-4">
          <h3 className="eyebrow">Compromisuri, pe scurt</h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-6">
            {tradeoffs.map((sentence) => (
              <li key={sentence}>{sentence}</li>
            ))}
          </ul>
          {contexts === null && (
            <p className="mt-2 text-xs text-muted-foreground">
              Se calculează contextul de zonă din catalog…
            </p>
          )}
        </section>
      )}

      <div className="mt-6 flex items-center justify-between gap-3">
        <h3 className="eyebrow">Detalii, rând cu rând</h3>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={diffOnly}
          onClick={() => setDiffOnly((value) => !value)}
        >
          {diffOnly ? 'Arată toate rândurile' : 'Doar diferențele'}
        </Button>
      </div>

      <div className="mt-2 overflow-x-auto">
        <Table>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key}>
                <TableHead className="w-40 font-medium text-muted-foreground">{row.label}</TableHead>
                {row.values.map((value, index) => (
                  <TableCell
                    key={index}
                    className={cn(
                      'text-center font-medium tabular-nums',
                      row.bestIndex === index && 'bg-accent font-semibold text-accent-foreground',
                    )}
                  >
                    {value}
                    {row.bestIndex === index && (
                      <span className="block text-[11px] font-medium text-primary">cel mai bun</span>
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {diffOnly && rows.length === 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          Nicio diferență între proprietățile comparate pe rândurile de mai sus.
        </p>
      )}
    </div>
  )
}
