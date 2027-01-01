'use client'

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getAllProperties } from '@/lib/api'
import { previewSavedSearchMatches } from '@/lib/saved-search-preview'
import type { SavedSearch } from '@/lib/types'
import { formatPrice } from '@/lib/utils'

/**
 * Instant match preview (Phase 109): current real/demo match count and
 * examples for the filters being saved/edited, computed from the real
 * catalogue. Zero matches show the diagnosis instead of silence.
 */
export function SavedSearchPreview({ filters }: { filters: SavedSearch['filters'] }) {
  const query = useQuery({
    queryKey: ['saved-search-preview-catalogue'],
    queryFn: () => getAllProperties(),
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  const preview = useMemo(
    () => previewSavedSearchMatches(query.data ?? null, filters),
    [query.data, filters],
  )

  if (query.isError) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Potrivirile curente nu au putut fi încărcate; căutarea se poate salva oricum.
      </p>
    )
  }
  return (
    <div className="rounded-md border bg-muted/40 p-3" role="status" aria-live="polite">
      <p className="text-sm font-medium">Potriviri acum</p>
      <p className="mt-1 text-sm text-muted-foreground">{preview.label}</p>
      {preview.examples.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {preview.examples.map((example) => (
            <li key={example.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {example.title}
                {example.isDemo && <span className="ml-1 text-xs font-medium text-amber-700 dark:text-amber-400">(demo)</span>}
                <span className="text-muted-foreground"> · {example.zone} · {example.rooms} camere</span>
              </span>
              <span className="shrink-0 tabular-nums">{formatPrice(example.price, example.currency)}</span>
            </li>
          ))}
        </ul>
      )}
      {preview.state === 'matches' && (
        <p className="mt-2 text-xs text-muted-foreground">
          Calculat din catalogul publicat acum ({preview.catalogueReal} reale
          {preview.catalogueDemo > 0 ? `, ${preview.catalogueDemo} demo` : ''}); se poate schimba până la salvare.
        </p>
      )}
    </div>
  )
}
