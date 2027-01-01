'use client'

import { Info } from 'lucide-react'
import { explainCatalogSort } from '@/lib/search-ranking'
import { describeSearchExpansion } from '@/lib/search-relevance'

interface SortTransparencyProps {
  sort: string
  featuredOnly: boolean
  hasQuery: boolean
  /** Raw query text, for disclosing synonym expansion (Phase 119). */
  query?: string
}

/**
 * User-visible explanation of the current catalog order (Phase 51).
 * The rule and the no-boost statement are always visible; the full factor
 * list is one tap away. Copy comes from the same lib that sorts, so the
 * explanation cannot drift from the behaviour.
 */
export function SortTransparency({ sort, featuredOnly, hasQuery, query = '' }: SortTransparencyProps) {
  const explanation = explainCatalogSort(sort, { featuredOnly, hasQuery })
  const expansions = hasQuery ? describeSearchExpansion(query) : []
  return (
    <div className="mt-3 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm" role="note" aria-label="Cum sunt ordonate rezultatele">
      <p className="flex items-start gap-2">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span>
          <span className="font-medium">{explanation.title}.</span>{' '}
          <span className="text-muted-foreground">{explanation.rule} {explanation.noBoost}</span>
        </span>
      </p>
      <details className="mt-1.5 pl-6">
        <summary className="min-h-6 cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
          Ce influențează ordinea — și ce nu
        </summary>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-5 text-muted-foreground">
          {explanation.factors.map((factor) => (
            <li key={factor}>{factor}</li>
          ))}
          <li>
            Sub fiecare anunț vezi valoarea criteriului care l-a așezat pe poziția lui, ca să poți verifica ordinea.
          </li>
          {expansions.length > 0 ? (
            <li>
              Sinonime aplicate căutării tale: {expansions.join('; ')}. Căutarea ignoră
              diacriticele și cere ca toate cuvintele să apară în anunț.
            </li>
          ) : null}
        </ul>
      </details>
    </div>
  )
}
