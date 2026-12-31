'use client'

import { useState } from 'react'
import { Flag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/auth-context'
import {
  REPORT_CATEGORIES,
  REPORT_CATEGORY_LABELS,
  type ReportCategory,
} from '@/lib/listing-moderation'
import { toast } from 'sonner'

/**
 * Report-a-listing (Phase 82). Signed-in only (attributable claim);
 * the copy states plainly that a human verifies and nothing is
 * withdrawn automatically. Pre-migration 503 is shown as-is.
 */
export function ReportListingButton({ propertyId }: { propertyId: string }) {
  const { session } = useAuth()
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState<ReportCategory>('indisponibil')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  if (sent) {
    return (
      <p role="status" className="text-xs leading-relaxed text-muted-foreground">
        Raportare înregistrată pentru verificare umană. Anunțul rămâne publicat până la o decizie a administratorului.
      </p>
    )
  }
  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" className="h-9 gap-1.5 text-muted-foreground" onClick={() => setOpen(true)}>
        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
        Raportează anunțul
      </Button>
    )
  }

  const submit = async () => {
    const token = session?.access_token
    if (!token) {
      toast.error('Autentifică-te pentru a raporta un anunț; raportările sunt atribuibile, nu anonime.')
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/listing-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ propertyId, category, details: details.trim() || null }),
      })
      const payload = await response.json().catch(() => ({})) as { error?: string; notice?: string }
      if (!response.ok) {
        toast.error(payload.error || 'Raportarea nu a putut fi înregistrată.')
        return
      }
      setSent(true)
      toast.success(payload.notice || 'Raportare înregistrată.')
    } catch {
      toast.error('Raportarea nu a putut fi înregistrată. Verifică conexiunea.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Un administrator verifică raportarea; anunțul nu este retras automat.
      </p>
      <label className="block text-xs font-medium">
        Motiv
        <select
          className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm"
          value={category}
          onChange={(event) => setCategory(event.target.value as ReportCategory)}
        >
          {REPORT_CATEGORIES.map((value) => (
            <option key={value} value={value}>{REPORT_CATEGORY_LABELS[value]}</option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-medium">
        Detalii (opțional, obligatoriu pentru „Alt motiv”)
        <textarea
          className="mt-1 w-full rounded-md border bg-background px-2 py-2 text-sm"
          rows={3}
          maxLength={1000}
          value={details}
          onChange={(event) => setDetails(event.target.value)}
        />
      </label>
      <div className="flex gap-2">
        <Button type="button" size="sm" className="h-9" disabled={busy} onClick={() => void submit()}>
          {busy ? 'Se trimite…' : 'Trimite raportarea'}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-9" disabled={busy} onClick={() => setOpen(false)}>
          Renunță
        </Button>
      </div>
    </div>
  )
}
