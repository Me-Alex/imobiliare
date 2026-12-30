'use client'

import { useState, useEffect, useCallback } from 'react'
import { History, Trash2, XCircle, Clock, Building2, MapPin, Euro } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { LS_KEYS } from '@/lib/constants'
import { loadFromLS, saveToLS } from '@/lib/storage'
import { toast } from 'sonner'
import type { ValuationFormData } from './valuation-form'
import type { ValuationResultData } from './valuation-result'

export interface ValuationHistoryEntry {
  id: string
  date: string
  formData: ValuationFormData
  result: ValuationResultData
  /** True for pre-Phase-7 entries produced by the old AI estimator. */
  legacy?: boolean
}

const MAX_ENTRIES = 20

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Entries saved before Phase 7 slice 3 came from an AI estimator that
 * invented its comparables. They are kept (they are the user's records)
 * but flagged legacy so they are never presented as comparable-based.
 */
export function sanitizeHistory(raw: unknown): ValuationHistoryEntry[] {
  if (!Array.isArray(raw)) return []
  const entries: ValuationHistoryEntry[] = []
  for (const item of raw) {
    if (!isRecord(item) || !isRecord(item.formData) || !isRecord(item.result)) continue
    if (typeof item.id !== 'string' || typeof item.date !== 'string') continue
    // comparables-v1 (Phase 7) and comparables-v2 (Phase 41 bands /
    // sensitivity table / export) are both comparable-based; anything
    // else is the pre-Phase-7 AI estimator.
    const legacy =
      item.result.method !== 'comparables-v1' &&
      item.result.method !== 'comparables-v2'
    entries.push({
      id: item.id,
      date: item.date,
      formData: item.formData as unknown as ValuationFormData,
      result: item.result as unknown as ValuationResultData,
      legacy,
    })
  }
  return entries.slice(0, MAX_ENTRIES)
}

export function loadValuationHistory(): ValuationHistoryEntry[] {
  return sanitizeHistory(loadFromLS<unknown>(LS_KEYS.VALUATION_HISTORY, []))
}

/** Saves a fresh result to browser-local history and notifies listeners. */
export function saveValuationToHistory(
  formData: ValuationFormData,
  result: ValuationResultData,
): void {
  const history = loadValuationHistory()
  history.unshift({
    id: `val-${Date.now()}`,
    date: new Date().toISOString(),
    formData,
    result,
  })
  saveToLS(LS_KEYS.VALUATION_HISTORY, history.slice(0, MAX_ENTRIES))
  window.dispatchEvent(new Event('pm-valuation-history-updated'))
}

interface ValuationHistoryProps {
  onSelect: (entry: ValuationHistoryEntry) => void
}

export function ValuationHistory({ onSelect }: ValuationHistoryProps) {
  const [history, setHistory] = useState<ValuationHistoryEntry[]>(() => loadValuationHistory())

  const refresh = useCallback(() => {
    setHistory(loadValuationHistory())
  }, [])

  useEffect(() => {
    const handler = () => refresh()
    window.addEventListener('pm-valuation-history-updated', handler)
    window.addEventListener('storage', handler)
    return () => {
      window.removeEventListener('pm-valuation-history-updated', handler)
      window.removeEventListener('storage', handler)
    }
  }, [refresh])

  function deleteEntry(id: string) {
    try {
      saveToLS(
        LS_KEYS.VALUATION_HISTORY,
        loadValuationHistory().filter((e) => e.id !== id),
      )
      refresh()
      window.dispatchEvent(new Event('pm-valuation-history-updated'))
      toast.success('Evaluare ștearsă din istoric')
    } catch {
      toast.error('Eroare la ștergere')
    }
  }

  function clearAll() {
    try {
      saveToLS(LS_KEYS.VALUATION_HISTORY, [])
      refresh()
      window.dispatchEvent(new Event('pm-valuation-history-updated'))
      toast.success('Istoricul a fost șters')
    } catch {
      toast.error('Eroare la ștergerea istoricului')
    }
  }

  function formatDate(isoString: string) {
    return new Date(isoString).toLocaleDateString('ro-RO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  function entrySummary(entry: ValuationHistoryEntry): string {
    if (entry.legacy) return 'metodă veche (AI) — neverificată'
    if (entry.result.status === 'insufficient_data') return 'date insuficiente'
    return `${entry.result.estimatedValue.toLocaleString('ro-RO')} EUR · n=${entry.result.sample}`
  }

  if (history.length === 0) {
    return (
      <div className="animate-rise-in glass-card rounded-2xl p-8 text-center">
        <History className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
        <h3 className="mb-1 text-base font-semibold">Nicio evaluare salvată</h3>
        <p className="text-sm text-muted-foreground">
          Estimările tale se salvează automat aici, în browserul tău.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <History className="h-5 w-5 text-primary" />
          Istoric evaluări
          <span className="text-sm font-normal text-muted-foreground">({history.length})</span>
        </h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={clearAll}
          className="text-muted-foreground hover:text-destructive"
        >
          <XCircle className="mr-1 h-4 w-4" />
          Șterge tot
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Istoricul este salvat doar în acest browser, nu în contul tău.
      </p>

      <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
        {history.map((entry) => (
          <div
            key={entry.id}
            className="animate-rise-in glass-card glass-card-interactive group flex cursor-pointer items-center gap-4 rounded-xl p-4"
            onClick={() => onSelect(entry)}
          >
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1 text-sm font-medium">
                  <Building2 className="h-3.5 w-3.5 text-primary" />
                  {entry.formData.type}
                </span>
                <span className="text-xs text-muted-foreground">{entry.formData.transaction}</span>
                {entry.legacy && (
                  <Badge variant="outline" className="text-[11px] text-amber-700">
                    metodă veche
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {entry.formData.zone}
                </span>
                <span className="flex items-center gap-1">
                  <Euro className="h-3 w-3" />
                  {entrySummary(entry)}
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatDate(entry.date)}
                </span>
              </div>
            </div>

            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"
              aria-label="Șterge evaluarea din istoric"
              onClick={(e) => {
                e.stopPropagation()
                deleteEntry(entry.id)
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  )
}
