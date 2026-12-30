'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, ChevronLeft, ChevronRight, Download, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import {
  AUDIT_SOURCE_LABELS,
  knownAuditActions,
  type AuditEntry,
  type AuditPagination,
  type AuditSource,
} from '@/lib/admin-audit-log'

/**
 * Admin audit log viewer (Phase 39). Reads /api/admin/audit-log
 * (admin-only server-side); this panel only renders what the API
 * returns — real rows, exact totals, stated coverage gaps.
 */

interface AuditLogResponse {
  source: AuditSource
  entries: AuditEntry[]
  pagination: AuditPagination
  coverageGaps: string[]
}

interface AuditFilters {
  source: AuditSource
  actor: string
  action: string
  from: string
  to: string
}

const EMPTY_FILTERS: AuditFilters = { source: 'admin', actor: '', action: '', from: '', to: '' }

function buildParams(filters: AuditFilters, page: number): URLSearchParams {
  const params = new URLSearchParams({ source: filters.source, page: String(page) })
  if (filters.actor.trim()) params.set('actor', filters.actor.trim())
  if (filters.action) params.set('action', filters.action)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  return params
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value || 'Dată indisponibilă'
  return date.toLocaleString('ro-RO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function AuditLogPanel({ accessToken }: { accessToken: string }) {
  const [draft, setDraft] = useState<AuditFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<AuditFilters>(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<AuditLogResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (filters: AuditFilters, nextPage: number) => {
    if (!accessToken) return
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/admin/audit-log?${buildParams(filters, nextPage)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      })
      const payload = await response.json() as AuditLogResponse & { error?: string }
      if (!response.ok) throw new Error(payload.error || 'Jurnalul de audit nu a putut fi încărcat.')
      setData(payload)
      setPage(nextPage)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Eroare de conexiune.')
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void load(EMPTY_FILTERS, 1)
  }, [load])

  const applyFilters = () => {
    setApplied(draft)
    void load(draft, 1)
  }

  const exportCsv = async () => {
    if (!accessToken) return
    setExporting(true)
    try {
      const params = buildParams(applied, 1)
      params.set('format', 'csv')
      const response = await fetch(`/api/admin/audit-log?${params}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null
        throw new Error(payload?.error || 'Exportul CSV a eșuat.')
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `audit-${applied.source}.csv`
      link.click()
      URL.revokeObjectURL(url)
      const exported = response.headers.get('X-Audit-Exported')
      const total = response.headers.get('X-Audit-Total')
      const truncated = response.headers.get('X-Audit-Truncated') === 'true'
      toast.success(
        truncated
          ? `Export trunchiat: ${exported} din ${total} rânduri filtrate (limita pe export). Restrânge filtrele pentru restul.`
          : `Export CSV: ${exported} rânduri filtrate.`,
      )
    } catch (exportError) {
      toast.error('Export CSV eșuat', {
        description: exportError instanceof Error ? exportError.message : undefined,
      })
    } finally {
      setExporting(false)
    }
  }

  const pagination = data?.pagination

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1 text-xs font-medium">
              Sursă
              <select
                className="h-10 w-full rounded-md border bg-background px-2 text-sm"
                value={draft.source}
                onChange={(event) => setDraft({
                  ...draft,
                  source: event.target.value as AuditSource,
                  action: '',
                  actor: '',
                })}
              >
                {(Object.keys(AUDIT_SOURCE_LABELS) as AuditSource[]).map((source) => (
                  <option key={source} value={source}>{AUDIT_SOURCE_LABELS[source]}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium">
              {draft.source === 'admin' ? 'Actor (email, fragment)' : 'Actor (UUID utilizator)'}
              <Input
                value={draft.actor}
                onChange={(event) => setDraft({ ...draft, actor: event.target.value })}
                placeholder={draft.source === 'admin' ? 'admin@…' : 'xxxxxxxx-xxxx-…'}
              />
            </label>
            <label className="space-y-1 text-xs font-medium">
              Acțiune
              <select
                className="h-10 w-full rounded-md border bg-background px-2 text-sm"
                value={draft.action}
                onChange={(event) => setDraft({ ...draft, action: event.target.value })}
              >
                <option value="">Toate acțiunile cunoscute</option>
                {knownAuditActions(draft.source).map((action) => (
                  <option key={action} value={action}>{action}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium">
              De la (zi UTC)
              <Input
                type="date"
                value={draft.from}
                onChange={(event) => setDraft({ ...draft, from: event.target.value })}
              />
            </label>
            <label className="space-y-1 text-xs font-medium">
              Până la (zi UTC, inclusiv)
              <Input
                type="date"
                value={draft.to}
                onChange={(event) => setDraft({ ...draft, to: event.target.value })}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={applyFilters} disabled={loading}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Aplică filtrele
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setDraft(EMPTY_FILTERS)
                setApplied(EMPTY_FILTERS)
                void load(EMPTY_FILTERS, 1)
              }}
              disabled={loading}
            >
              Resetează
            </Button>
            <Button variant="outline" onClick={() => void exportCsv()} disabled={exporting || loading}>
              {exporting
                ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                : <Download className="mr-2 h-4 w-4" />}
              Export CSV (filtrat)
            </Button>
            <p className="text-xs text-muted-foreground">
              Exportul conține aceleași câmpuri ca lista; detaliile trec printr-o listă
              de chei permise, fără note libere sau alte date personale în afara actorului.
            </p>
          </div>
          {error ? (
            <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
              {error}
            </p>
          ) : null}
          {pagination ? (
            <p className="text-xs text-muted-foreground">
              {pagination.basis}{' '}
              {pagination.total > 0
                ? `Afișate rândurile ${pagination.rangeFrom}–${pagination.rangeTo}, pagina ${pagination.page} din ${pagination.totalPages}.`
                : 'Niciun rând pentru filtrele curente.'}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-2 p-4 sm:p-6">
          {data?.entries.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-start"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Activity className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {entry.action.replaceAll('_', ' ')}
                    <Badge variant="secondary">{entry.entity}</Badge>
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {entry.actor || 'actor neînregistrat'}
                    {entry.entityId ? ` · ${entry.entityId}` : ''}
                  </p>
                  {Object.keys(entry.details).length > 0 ? (
                    <p className="break-words text-xs text-muted-foreground">
                      {Object.entries(entry.details)
                        .map(([key, value]) => `${key}: ${String(value)}`)
                        .join(' · ')}
                    </p>
                  ) : null}
                  {entry.redactedKeys.length > 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      Câmpuri neexpuse: {entry.redactedKeys.join(', ')}
                    </p>
                  ) : null}
                </div>
              </div>
              <span className="pl-11 text-[11px] text-muted-foreground sm:pl-0">
                {formatTimestamp(entry.createdAt)}
              </span>
            </div>
          ))}
          {data && data.entries.length === 0 && !loading ? (
            <p className="p-3 text-sm text-muted-foreground">
              {applied.source === 'document'
                ? 'Nicio înregistrare. Așteptat: document_audit_log nu are scriitor în aplicație (vezi limitele de acoperire de mai jos).'
                : 'Nicio înregistrare pentru filtrele curente.'}
            </p>
          ) : null}
          {pagination && pagination.totalPages > 1 ? (
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!pagination.hasPrevious || loading}
                onClick={() => void load(applied, page - 1)}
              >
                <ChevronLeft className="mr-1 h-4 w-4" /> Pagina anterioară
              </Button>
              <span className="text-xs text-muted-foreground">
                Pagina {pagination.page} / {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={!pagination.hasNext || loading}
                onClick={() => void load(applied, page + 1)}
              >
                Pagina următoare <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {data ? (
        <Card>
          <CardContent className="space-y-2 p-4 sm:p-6">
            <h2 className="text-sm font-semibold">Limite de acoperire (ce NU conține jurnalul)</h2>
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              {data.coverageGaps.map((gap) => <li key={gap}>{gap}</li>)}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
