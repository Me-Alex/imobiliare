'use client'

import { Gauge } from 'lucide-react'
import { useReducedData } from '@/hooks/use-reduced-data'

/**
 * Manual reduced-data toggle (Phase 28), in the footer next to the
 * other preference controls. Turning it on stops this app from
 * loading catalog card photos and map background tiles until asked;
 * it does not promise a measured saving. When Save-Data enabled the
 * mode automatically, that source is named instead of pretending the
 * user chose it here.
 */
export function ReducedDataToggle() {
  const { enabled, source, ready, setManual } = useReducedData()
  if (!ready) return null
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <button
        type="button"
        aria-pressed={enabled}
        onClick={() => setManual(!enabled)}
        className="inline-flex min-h-11 items-center gap-1.5 hover:text-foreground hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
        Date reduse: {enabled ? 'pornit' : 'oprit'}
      </button>
      {enabled && source === 'save-data' && (
        <span className="text-xs">(activat de Save-Data din browser)</span>
      )}
    </span>
  )
}
