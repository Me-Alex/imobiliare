'use client'

import { useState } from 'react'
import { CalendarCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/auth-context'
import { assessFreshness } from '@/lib/listing-freshness'
import { toast } from 'sonner'

/**
 * Confirm-still-available (Phase 81) for the owner/agent managing a
 * listing. The server enforces ownership; a pre-migration 503 is
 * shown as-is ("nu a fost înregistrată"), never as success.
 */
export function ConfirmAvailabilityButton({
  propertyId,
  lastConfirmedAt,
  publishedAt,
  updatedAt,
  createdAt,
}: {
  propertyId: string
  lastConfirmedAt?: string | null
  publishedAt?: string | null
  updatedAt?: string | null
  createdAt?: string | null
}) {
  const { session } = useAuth()
  const [confirmedAt, setConfirmedAt] = useState<string | null>(lastConfirmedAt ?? null)
  const [busy, setBusy] = useState(false)
  const freshness = assessFreshness({ lastConfirmedAt: confirmedAt, publishedAt, updatedAt, createdAt })

  const confirm = async () => {
    const token = session?.access_token
    if (!token) {
      toast.error('Autentifică-te pentru a confirma disponibilitatea.')
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/properties/freshness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ propertyId }),
      })
      const payload = await response.json().catch(() => ({})) as {
        lastConfirmedAt?: string
        error?: string
      }
      if (!response.ok || !payload.lastConfirmedAt) {
        toast.error(payload.error || 'Confirmarea nu a putut fi înregistrată.')
        return
      }
      setConfirmedAt(payload.lastConfirmedAt)
      toast.success('Disponibilitate confirmată și înregistrată cu data de azi.')
    } catch {
      toast.error('Confirmarea nu a putut fi înregistrată. Verifică conexiunea.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="text-[11px] text-muted-foreground" title={freshness.detail}>
        {freshness.label}
        {freshness.ageDays !== null && freshness.state !== 'confirmed'
          ? ` · semnal acum ${freshness.ageDays} zile`
          : ''}
      </span>
      <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" disabled={busy} onClick={() => void confirm()}>
        <CalendarCheck className="h-3.5 w-3.5" aria-hidden="true" />
        {busy ? 'Se confirmă…' : 'Confirmă disponibilitatea'}
      </Button>
    </span>
  )
}
