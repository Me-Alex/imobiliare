'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Dialog } from '@/components/ui/dialog'
import { ViewingDialogContent } from '@/components/dialogs/viewing-dialog-content'
import type { Vizionare } from '@/lib/types'
import { toast } from 'sonner'

interface VizionareFeedbackDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  vizionare: Vizionare | null
  onSaved: (input: { rating: number | null; feedback: string; wouldProceed: boolean }) => Promise<void>
}

/** Mounted for one viewing by the parent; closing discards an unsaved draft. */
export function VizionareFeedbackDialog({ open, onOpenChange, vizionare, onSaved }: VizionareFeedbackDialogProps) {
  const [wouldProceed, setWouldProceed] = useState<boolean | null>(vizionare?.wouldProceed ?? null)
  const initialRating = vizionare?.rating
  const [rating, setRating] = useState(initialRating && Number.isInteger(initialRating) && initialRating >= 1 && initialRating <= 5 ? initialRating : 0)
  const [feedback, setFeedback] = useState(vizionare?.feedback || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const savingRef = useRef(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  if (!vizionare) return null
  const save = async () => {
    if (wouldProceed === null || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      await onSaved({ rating: rating || null, feedback, wouldProceed })
      if (!alive.current) return
      toast.success('Decizia a fost salvată.', { id: 'viewing-status' })
      onOpenChange(false)
    } catch { if (alive.current) setError('Decizia nu a putut fi salvată. Răspunsurile sunt încă aici; încearcă din nou.') }
    finally { savingRef.current = false; if (alive.current) setSaving(false) }
  }
  return <Dialog open={open} onOpenChange={value => { if (!savingRef.current) onOpenChange(value) }}>
    <ViewingDialogContent title="Decizia după vizionare" description="Alege dacă vrei să continui cu această proprietate." closeLabel="Închide decizia" busy={saving}
      footer={<><Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Renunță</Button><Button type="submit" form="viewing-feedback-form" disabled={saving || wouldProceed === null}>{saving ? 'Se salvează…' : 'Salvează decizia'}</Button></>}>
      <p className="border-y py-3 text-sm font-medium">{vizionare.propertyTitle}</p>
      <form id="viewing-feedback-form" className="space-y-5" onSubmit={event => { event.preventDefault(); void save() }}>
        <fieldset disabled={saving} className="min-w-0 space-y-2">
          <legend className="mb-3 text-sm font-medium">Vrei să continui cu această proprietate?</legend>
          {[{ value: true, label: 'Da, vreau să discut oferta' }, { value: false, label: 'Nu, proprietatea nu mi se potrivește' }].map(choice => <label key={String(choice.value)} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm">
            <input type="radio" name="viewing-decision" required checked={wouldProceed === choice.value} onChange={() => setWouldProceed(choice.value)} />
            {choice.label}
          </label>)}
        </fieldset>
        <details><summary className="min-h-11 cursor-pointer py-3 text-sm text-muted-foreground">Feedback (opțional)</summary>
          <div className="mt-3 space-y-4">
            <div><Label htmlFor="viewing-rating">Cum a fost vizita?</Label><select id="viewing-rating" disabled={saving} className="mt-2 h-11 w-full rounded-md border bg-background px-3 text-base" value={rating} onChange={event => setRating(Number(event.target.value))}><option value="0">Fără evaluare</option>{['Foarte slab', 'Slab', 'Mediu', 'Bun', 'Excelent'].map((label, index) => <option key={label} value={index + 1}>{index + 1} · {label}</option>)}</select></div>
            <div><Label htmlFor="viewing-feedback">Comentariu</Label><Textarea id="viewing-feedback" className="mt-2" value={feedback} onChange={event => setFeedback(event.target.value)} disabled={saving} rows={3} /></div>
          </div>
        </details>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
    </ViewingDialogContent>
  </Dialog>
}
