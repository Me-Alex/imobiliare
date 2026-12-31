'use client'

import { useCallback, useEffect, useState } from 'react'
import { Flag } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  REPORT_CATEGORY_LABELS,
  REPORT_STATUS_LABELS,
  type AdminModerationAction,
  type ReportCategory,
  type ReportStatus,
} from '@/lib/listing-moderation'
import { toast } from 'sonner'

interface ModerationReport {
  id: string
  property_id: string
  category: ReportCategory
  details: string | null
  status: ReportStatus
  decision_reason: string | null
  appeal_reason: string | null
  created_at: string
  propertyTitle: string | null
  propertySlug: string | null
  propertyStatus: string | null
  signals?: { lines: string[] }
}

const ACTIONS: { action: AdminModerationAction; label: string; from: ReportStatus[] }[] = [
  { action: 'takedown', label: 'Retrage anunțul', from: ['OPEN'] },
  { action: 'dismiss', label: 'Respinge raportarea', from: ['OPEN'] },
  { action: 'restore', label: 'Republică anunțul', from: ['ACTIONED', 'APPEALED'] },
  { action: 'reject_appeal', label: 'Respinge contestația', from: ['APPEALED'] },
]

/**
 * Admin listing-moderation queue (Phase 82). Human decisions with a
 * mandatory recorded reason; audit-logged by trigger. Before the
 * migration the panel says so instead of showing an empty queue.
 */
export function ListingModerationPanel({ accessToken }: { accessToken: string }) {
  const [reports, setReports] = useState<ModerationReport[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'migration-pending' | 'error'>('loading')
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!accessToken) return
    try {
      const response = await fetch('/api/admin/listing-reports', {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const payload = await response.json().catch(() => ({})) as {
        reports?: ModerationReport[]
        code?: string
      }
      if (response.status === 503 && payload.code === 'migration_pending') {
        setState('migration-pending')
        return
      }
      if (!response.ok) {
        setState('error')
        return
      }
      setReports(payload.reports ?? [])
      setState('ready')
    } catch {
      setState('error')
    }
  }, [accessToken])

  useEffect(() => { void load() }, [load])

  const decide = async (report: ModerationReport, action: AdminModerationAction) => {
    const reason = (reasons[report.id] ?? '').trim()
    if (reason.length < 10) {
      toast.error('Scrie motivul deciziei (cel puțin 10 caractere); rămâne înregistrat.')
      return
    }
    setBusyId(report.id)
    try {
      const response = await fetch('/api/admin/listing-reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ reportId: report.id, action, reason }),
      })
      const payload = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) {
        toast.error(payload.error || 'Decizia nu a putut fi înregistrată.')
        return
      }
      toast.success('Decizie înregistrată și auditată.')
      await load()
    } catch {
      toast.error('Decizia nu a putut fi înregistrată. Verifică conexiunea.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Flag className="h-5 w-5 text-primary" aria-hidden="true" />
          Moderare anunțuri raportate
        </CardTitle>
        <CardDescription>
          Raportări de la utilizatori autentificați. Retragerea și republicarea sunt decizii umane cu motiv înregistrat și audit; nimic nu se retrage automat.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {state === 'loading' && <p className="text-sm text-muted-foreground">Încărcăm coada de moderare…</p>}
        {state === 'migration-pending' && (
          <p className="text-sm text-muted-foreground">
            Moderarea anunțurilor nu este încă activă în baza de date (migrare în așteptare: 20261231040000). Raportările nu pot fi înregistrate încă.
          </p>
        )}
        {state === 'error' && (
          <p className="text-sm text-destructive">Coada de moderare nu a putut fi încărcată. <button type="button" className="underline" onClick={() => void load()}>Reîncearcă</button></p>
        )}
        {state === 'ready' && reports.length === 0 && (
          <p className="text-sm text-muted-foreground">Nicio raportare înregistrată.</p>
        )}
        {reports.map((report) => (
          <article key={report.id} className="space-y-2 rounded-xl border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{REPORT_STATUS_LABELS[report.status] ?? report.status}</Badge>
              <Badge variant="secondary">{REPORT_CATEGORY_LABELS[report.category] ?? report.category}</Badge>
              <span className="text-xs text-muted-foreground">
                {new Date(report.created_at).toLocaleDateString('ro-RO')}
                {report.propertyStatus ? ` · anunț: ${report.propertyStatus}` : ''}
              </span>
            </div>
            <p className="text-sm font-medium">
              {report.propertySlug ? (
                <a className="underline" href={`/proprietati/${encodeURIComponent(report.propertySlug)}`}>
                  {report.propertyTitle ?? report.propertySlug}
                </a>
              ) : (report.propertyTitle ?? 'Anunț necunoscut')}
            </p>
            {report.signals && report.signals.lines.length > 0 && (
              <ul className="space-y-1 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                {report.signals.lines.map((line) => <li key={line}>Semnal: {line}. Context pentru verificare manuală, nu un verdict automat.</li>)}
              </ul>
            )}
            {report.details && <p className="text-sm text-muted-foreground">Raportare: {report.details}</p>}
            {report.decision_reason && <p className="text-sm text-muted-foreground">Motiv decizie: {report.decision_reason}</p>}
            {report.appeal_reason && <p className="text-sm text-muted-foreground">Contestație: {report.appeal_reason}</p>}
            <label className="block text-xs font-medium">
              Motivul deciziei (obligatoriu, înregistrat)
              <textarea
                className="mt-1 w-full rounded-md border bg-background px-2 py-2 text-sm"
                rows={2}
                maxLength={1000}
                value={reasons[report.id] ?? ''}
                onChange={(event) => setReasons((current) => ({ ...current, [report.id]: event.target.value }))}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {ACTIONS.filter((item) => item.from.includes(report.status)).map((item) => (
                <Button
                  key={item.action}
                  type="button"
                  size="sm"
                  variant={item.action === 'takedown' ? 'destructive' : 'outline'}
                  className="h-9"
                  disabled={busyId === report.id}
                  onClick={() => void decide(report, item.action)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </article>
        ))}
      </CardContent>
    </Card>
  )
}
