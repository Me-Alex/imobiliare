'use client'

import { useEffect, useRef } from 'react'
import type { FormErrorEntry } from '@/lib/accessibility'

interface FormErrorSummaryProps {
  entries: FormErrorEntry[]
  /** Called with the entry's field key when its link is activated. */
  onSelectField: (field: string) => void
  heading?: string
}

/**
 * Form error summary (Phase 28): rendered after a failed submit,
 * takes focus itself (tabIndex -1) so keyboard/screen-reader users
 * land on the full list instead of hunting field by field, and each
 * entry is a button that moves focus to that field. Per-field
 * messages and aria-invalid stay in place; this complements them.
 * Renders nothing when there are no errors.
 */
export function FormErrorSummary({
  entries,
  onSelectField,
  heading = 'Verifică câmpurile marcate',
}: FormErrorSummaryProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const signature = entries.map((entry) => `${entry.field}:${entry.message}`).join('|')

  useEffect(() => {
    if (signature) ref.current?.focus()
  }, [signature])

  if (entries.length === 0) return null
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      aria-label={`${heading}: ${entries.length} ${entries.length === 1 ? 'eroare' : 'erori'}`}
      className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <p className="font-medium text-destructive">
        {heading} ({entries.length} {entries.length === 1 ? 'eroare' : 'erori'}):
      </p>
      <ul className="mt-1.5 list-disc space-y-1 pl-5">
        {entries.map((entry) => (
          <li key={entry.field}>
            <button
              type="button"
              onClick={() => onSelectField(entry.field)}
              className="text-left underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="font-medium">{entry.label}:</span> {entry.message}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
