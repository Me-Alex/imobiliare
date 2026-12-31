'use client'

import { useCallback, useEffect, useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/auth-context'
import { REPORT_STATUS_LABELS, type ReportStatus } from '@/lib/listing-moderation'
import { toast } from 'sonner'

interface OwnReport {
  id: string
  property_id: string
  status: ReportStatus
  decision_reason: string | null
  appeal_reason: string | null
  created_at: string
}

/**
 * Owner/agent view of moderation on their listings (Phase 82):
 * takedown reason is visible, appeal is possible once from ACTIONED.
 * Renders nothing when there are no reports or moderation is not yet
 * activated (pre-migration) — no fake empty claim either way; the
 * admin panel and report button state the pending migration.
 */
export function ListingAppealPanel() {
  const { session } = useAuth()
  const [reports, setReports] = useState<OwnReport[]>([])
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const token = session?.access_token
    if (!token) return
    try {
      const response = await fetch('/api/listing-reports', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) return
      const payload = await response.json().catch(() => ({})) as { reports?: OwnReport[] }
      // Only reports about own listings matter here; own reports about
      // others also return, filtered by decision/appeal relevance.
      setReports((payload.reports ?? []).filter(
        (report) => report.status === 'ACTIONED' || report.status === 'APPEALED',
      ))
    } catch {
      // Silent: this panel is supplementary; failures surface on appeal.
    }
  }, [session?.access_token])

  useEffect(() => { void load() }, [load])

  if (reports.length === 0) return null

  const appeal = async (report: OwnReport) => {
    const token = session?.access_token
    const reason = (reasons[report.id] ?? '').trim()
    if (!token) return
    if (reason.length < 10) {
      toast.error('Explică contestația în cel puțin 10 caractere.')
      return
    }
    setBusyId(report.id)
    try {
      const response = await fetch('/api/listing-reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reportId: report.id, reason }),
      })
      const payload = await response.json().catch(() => ({})) as { error?: string; notice?: string }
      if (!response.ok) {
        toast.error(payload.error || 'Contestația nu a putut fi înregistrată.')
        return
      }
      toast.success(payload.notice || 'Contestație înregistrată.')
      await load()
    } catch {
      toast.error('Contestația nu a putut fi înregistrată. Verifică conexiunea.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section aria-label="Moderare anunțuri" className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50/60 p-4 dark:border-amber-800 dark:bg-amber-950/30">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
        Anunțuri retrase de administrator
      </h3>
      {reports.map((report) => (
        <article key={report.id} className="space-y-2 rounded-xl border bg-card p-3">
          <Badge variant="outline">{REPORT_STATUS_LABELS[report.status] ?? report.status}</Badge>
          {report.decision_reason && (
            <p className="text-sm text-muted-foreground">Motivul retragerii: {report.decision_reason}</p>
          )}
          {report.status === 'APPEALED' ? (
            <p className="text-sm text-muted-foreground">
              Contestația ta este în verificare. Anunțul rămâne retras până la decizie.
            </p>
          ) : (
            <>
              <label className="block text-xs font-medium">
                Motivul contestației
                <textarea
                  className="mt-1 w-full rounded-md border bg-background px-2 py-2 text-sm"
                  rows={2}
                  maxLength={1000}
                  value={reasons[report.id] ?? ''}
                  onChange={(event) => setReasons((current) => ({ ...current, [report.id]: event.target.value }))}
                />
              </label>
              <Button type="button" size="sm" className="h-9" disabled={busyId === report.id} onClick={() => void appeal(report)}>
                Contestă retragerea
              </Button>
            </>
          )}
        </article>
      ))}
    </section>
  )
}
