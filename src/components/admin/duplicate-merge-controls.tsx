'use client'

import { useState } from 'react'
import { Loader2, Merge } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  duplicateMergeSummaryLines,
  parseDuplicateMergeResult,
  type DuplicateMergeResult,
} from '@/lib/duplicate-merge'
import { toast } from 'sonner'

interface MergeSide {
  id: string
  title: string
  status: string
}

/**
 * Admin duplicate merge execution (Phase 117), per duplicate pair.
 * Two explicit steps: dry-run preview (exact counts, writes nothing),
 * then execute with a mandatory reason. The duplicate is archived,
 * never deleted; re-running is idempotent. Before the migration the
 * API answers migration_pending and this says so plainly.
 */
export function DuplicateMergeControls({
  a,
  b,
  suggestedKeeperId,
  accessToken,
  onMerged,
}: {
  a: MergeSide
  b: MergeSide
  suggestedKeeperId: string | null
  accessToken: string
  onMerged: () => void
}) {
  const [canonicalId, setCanonicalId] = useState(suggestedKeeperId ?? a.id)
  const [reason, setReason] = useState('')
  const [preview, setPreview] = useState<DuplicateMergeResult | null>(null)
  const [busy, setBusy] = useState<'preview' | 'execute' | null>(null)
  const [pendingMigration, setPendingMigration] = useState(false)
  const duplicate = canonicalId === a.id ? b : a
  const canonical = canonicalId === a.id ? a : b

  const call = async (dryRun: boolean) => {
    if (!accessToken) {
      toast.error('Sesiunea de administrator nu este disponibilă; reîncarcă pagina.')
      return
    }
    setBusy(dryRun ? 'preview' : 'execute')
    try {
      const response = await fetch('/api/admin/duplicate-merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ canonicalId, duplicateId: duplicate.id, reason, dryRun }),
      })
      const payload = (await response.json().catch(() => ({}))) as {
        result?: unknown
        error?: string
        code?: string
      }
      if (response.status === 503 && payload.code === 'migration_pending') {
        setPendingMigration(true)
        setPreview(null)
        return
      }
      if (!response.ok) {
        toast.error(payload.error ?? 'Fuziunea nu a putut fi procesată.')
        return
      }
      const result = parseDuplicateMergeResult(payload.result)
      if (!result) {
        toast.error('Răspuns neașteptat; verifică anunțurile înainte de a reîncerca.')
        return
      }
      setPreview(result)
      if (!dryRun) {
        toast.success(
          result.alreadyMerged
            ? 'Duplicatul era deja fuzionat în acest anunț principal.'
            : 'Fuziune executată: duplicatul a fost arhivat, datele au fost mutate pe anunțul principal.',
        )
        onMerged()
      }
    } catch {
      toast.error('Fuziunea nu a putut fi procesată (eroare de rețea).')
    } finally {
      setBusy(null)
    }
  }

  if (pendingMigration) {
    return (
      <div className="rounded-xl border border-dashed p-3 text-xs leading-5 text-muted-foreground">
        <p className="font-semibold text-foreground">Fuziunea duplicatelor nu este încă activată</p>
        <p>
          Migrarea de fuziune este în coada de aplicare manuală; până atunci nimic nu se
          fuzionează din interfață și nicio previzualizare nu este inventată.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3 rounded-xl border p-3 text-xs leading-5">
      <p className="flex items-center gap-2 font-semibold">
        <Merge className="h-4 w-4 text-primary" aria-hidden="true" />
        Execută fuziunea (doar administrator, cu previzualizare)
      </p>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Anunțul principal păstrat">
        {[a, b].map((side) => (
          <label
            key={side.id}
            className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${canonicalId === side.id ? 'border-primary bg-primary/5' : ''}`}
          >
            <input
              type="radio"
              name={`merge-canonical-${a.id}-${b.id}`}
              checked={canonicalId === side.id}
              onChange={() => {
                setCanonicalId(side.id)
                setPreview(null)
              }}
              className="mt-0.5 h-4 w-4"
            />
            <span>
              <span className="font-medium text-foreground">Păstrează ca principal:</span> „{side.title}” ({side.status})
              {suggestedKeeperId === side.id ? ' — sugerat de analiza de mai sus' : ''}
            </span>
          </label>
        ))}
      </div>
      <p className="text-muted-foreground">
        „{duplicate.title}” va fi <strong className="text-foreground">arhivat, nu șters</strong>;
        favoritele, lead-urile, vizionările, ofertele și fotografiile lipsă se mută pe „{canonical.title}”.
        Dosarele de tranzacție și raportările rămân pe duplicatul arhivat.
      </p>
      <label className="block">
        <span className="font-medium text-foreground">Motivul fuziunii (obligatoriu la executare, minim 10 caractere)</span>
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={2}
          maxLength={1000}
          className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
          placeholder="Ex.: același apartament publicat de două ori, verificat cadastral și foto"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void call(true)}>
          {busy === 'preview' ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
          Previzualizează (nu schimbă nimic)
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={busy !== null || !preview || preview.dryRun === false || reason.trim().length < 10}
          onClick={() => void call(false)}
        >
          {busy === 'execute' ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
          Execută fuziunea
        </Button>
        {!preview ? (
          <span className="self-center text-muted-foreground">Executarea se activează după previzualizare.</span>
        ) : null}
      </div>
      {preview ? (
        <ul className="list-inside list-disc space-y-1 text-muted-foreground" aria-live="polite">
          {duplicateMergeSummaryLines(preview).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
