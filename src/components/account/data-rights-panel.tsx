'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/auth-context'
import { DELETION_STATUS_LABELS, type DeletionRequestStatus } from '@/lib/data-export'
import { t, type Locale } from '@/lib/i18n'

/**
 * Data rights panel (Phase 69), account tab of the profile page:
 * GDPR JSON export download + deletion REQUEST flow. Copy is honest:
 * the export manifest states inclusions/exclusions/incomplete
 * sections, and deletion is a manually reviewed request — the UI
 * never claims the account was deleted.
 */

interface DeletionRequestInfo {
  id: string
  status: DeletionRequestStatus
  requested_at: string
}

export function DataRightsPanel({ locale }: { locale: Locale }) {
  const { session } = useAuth()
  const token = session?.access_token
  const [exportBusy, setExportBusy] = useState(false)
  const [exportMessage, setExportMessage] = useState('')
  const [exportError, setExportError] = useState('')
  const [requests, setRequests] = useState<DeletionRequestInfo[] | null>(null)
  const [deletionUnavailable, setDeletionUnavailable] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [reason, setReason] = useState('')
  const [deletionBusy, setDeletionBusy] = useState(false)
  const [deletionMessage, setDeletionMessage] = useState('')
  const [deletionError, setDeletionError] = useState('')
  const busyRef = useRef(false)

  const loadRequests = useCallback(async () => {
    if (!token) return
    try {
      const response = await fetch('/api/account/deletion-request', {
        headers: { Authorization: `Bearer ${token}` },
      })
      const body = (await response.json().catch(() => ({}))) as {
        requests?: DeletionRequestInfo[]
        code?: string
      }
      if (response.status === 503 && body.code === 'migration_pending') {
        setDeletionUnavailable(true)
        setRequests([])
        return
      }
      if (response.ok) setRequests(body.requests ?? [])
    } catch {
      // Leave requests unknown; the form still reports real errors.
    }
  }, [token])

  useEffect(() => {
    void loadRequests()
  }, [loadRequests])

  const downloadExport = async () => {
    if (!token || busyRef.current) return
    busyRef.current = true
    setExportBusy(true)
    setExportMessage('')
    setExportError('')
    try {
      const response = await fetch('/api/account/data-export', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error || t(locale, 'data.export.error'))
      }
      const blob = await response.blob()
      const disposition = response.headers.get('Content-Disposition') ?? ''
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'hqs-datele-mele.json'
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportMessage(t(locale, 'data.export.done'))
    } catch (failure) {
      setExportError(failure instanceof Error ? failure.message : t(locale, 'data.export.error'))
    } finally {
      busyRef.current = false
      setExportBusy(false)
    }
  }

  const submitDeletion = async () => {
    if (!token || deletionBusy) return
    setDeletionBusy(true)
    setDeletionMessage('')
    setDeletionError('')
    try {
      const response = await fetch('/api/account/deletion-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ confirmation, reason: reason.trim() || undefined }),
      })
      const body = (await response.json().catch(() => ({}))) as {
        error?: string
        code?: string
        request?: DeletionRequestInfo
      }
      if (response.status === 503 && body.code === 'migration_pending') {
        setDeletionUnavailable(true)
        setDeletionError(body.error || t(locale, 'data.deletion.unavailable'))
        return
      }
      if (!response.ok) throw new Error(body.error || t(locale, 'data.deletion.error'))
      setDeletionMessage(t(locale, 'data.deletion.done'))
      setFormOpen(false)
      setConfirmation('')
      setReason('')
      await loadRequests()
    } catch (failure) {
      setDeletionError(failure instanceof Error ? failure.message : t(locale, 'data.deletion.error'))
    } finally {
      setDeletionBusy(false)
    }
  }

  const openRequest = requests?.find(
    (request) => request.status === 'PENDING' || request.status === 'IN_REVIEW',
  )

  return (
    <div className="mt-8 border-t pt-6">
      <h3 className="font-medium">{t(locale, 'data.export.heading')}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(locale, 'data.export.help')}</p>
      <Button
        type="button"
        variant="outline"
        className="mt-4 min-h-11 gap-2"
        disabled={exportBusy || !token}
        onClick={() => void downloadExport()}
      >
        {exportBusy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4" aria-hidden="true" />
        )}
        {exportBusy ? t(locale, 'data.export.busy') : t(locale, 'data.export.button')}
      </Button>
      {exportMessage && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">{exportMessage}</p>
      )}
      {exportError && (
        <p role="alert" className="mt-2 text-sm text-destructive">{exportError}</p>
      )}

      <div className="mt-8 border-t pt-6">
        <h3 className="font-medium">{t(locale, 'data.deletion.heading')}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(locale, 'data.deletion.help')}</p>
        {deletionUnavailable && (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            {t(locale, 'data.deletion.unavailable')}
          </p>
        )}
        {openRequest && (
          <p role="status" className="mt-2 text-sm">
            {t(locale, 'data.deletion.existing')}{' '}
            <span className="font-medium">{DELETION_STATUS_LABELS[openRequest.status]}</span>
            {' · '}
            {new Date(openRequest.requested_at).toLocaleDateString(locale === 'en' ? 'en-GB' : 'ro-RO')}
          </p>
        )}
        {deletionMessage && (
          <p role="status" className="mt-2 text-sm">{deletionMessage}</p>
        )}
        {deletionError && (
          <p role="alert" className="mt-2 text-sm text-destructive">{deletionError}</p>
        )}
        {!openRequest && !formOpen && (
          <Button
            type="button"
            variant="outline"
            className="mt-4 min-h-11 gap-2 text-destructive hover:text-destructive"
            disabled={!token}
            onClick={() => setFormOpen(true)}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t(locale, 'data.deletion.open')}
          </Button>
        )}
        {formOpen && (
          <div className="mt-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="deletion-confirmation">{t(locale, 'data.deletion.confirmLabel')}</Label>
              <Input
                id="deletion-confirmation"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="off"
                className="min-h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="deletion-reason">{t(locale, 'data.deletion.reasonLabel')}</Label>
              <Textarea
                id="deletion-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={1000}
                rows={3}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="destructive"
                className="min-h-11 gap-2"
                disabled={deletionBusy || !confirmation.trim()}
                onClick={() => void submitDeletion()}
              >
                {deletionBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {deletionBusy ? t(locale, 'data.deletion.busy') : t(locale, 'data.deletion.submit')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                disabled={deletionBusy}
                onClick={() => setFormOpen(false)}
              >
                {t(locale, 'data.deletion.cancel')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
