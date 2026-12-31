'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/auth-context'
import {
  REVIEW_BODY_MAX,
  REVIEW_STATUS_LABELS,
  type AgentReviewStatus,
} from '@/lib/agent-reviews'
import { reviewIneligibilityCopy } from '@/lib/review-collection'

interface EligibilityPayload {
  status: string
  eligible?: boolean
  reason?: string | null
  agentName?: string | null
  existingStatus?: AgentReviewStatus | null
}

/**
 * Review form for one completed viewing (Phase 13). Rendered only for
 * the viewing's client; the server re-checks eligibility (completed
 * viewing, recorded + opted-in agent, one review per viewing) and the
 * database trigger is the final authority. Submitted reviews are
 * PENDING and publicly hidden until admin moderation.
 */
export function AgentReviewForm({ appointmentId }: { appointmentId: string }) {
  const { session } = useAuth()
  const token = session?.access_token
  const [payload, setPayload] = useState<EligibilityPayload | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [rating, setRating] = useState(0)
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const savingRef = useRef(false)

  useEffect(() => {
    if (!token) return
    let active = true
    fetch(`/api/agent-reviews?appointmentId=${encodeURIComponent(appointmentId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('eligibility')
        return (await response.json()) as EligibilityPayload
      })
      .then((data) => {
        if (active) setPayload(data)
      })
      .catch(() => {
        if (active) setLoadFailed(true)
      })
    return () => {
      active = false
    }
  }, [appointmentId, token, attempt])

  if (!token) return null
  // Phase 86: a failed eligibility check is stated with a retry, not
  // silently hidden — the client completed a viewing and deserves to
  // know the review path exists but could not be verified just now.
  if (loadFailed) {
    return (
      <p className="mt-3 border-t border-border/60 pt-3 text-sm text-muted-foreground" role="status">
        Nu am putut verifica dacă poți lăsa o recenzie pentru această vizionare.{' '}
        <Button
          variant="link"
          className="min-h-11 px-0"
          onClick={() => { setLoadFailed(false); setAttempt((value) => value + 1) }}
        >
          Reîncearcă
        </Button>
      </p>
    )
  }
  if (!payload) return null
  if (payload.status === 'migration_pending') {
    return (
      <p className="mt-3 border-t border-border/60 pt-3 text-sm text-muted-foreground">
        Recenziile verificate pentru agenți nu sunt încă activate.
      </p>
    )
  }
  if (submitted || payload.existingStatus) {
    const status = submitted ? 'PENDING' : payload.existingStatus
    return (
      <p className="mt-3 border-t border-border/60 pt-3 text-sm text-muted-foreground" role="status">
        Recenzia ta pentru agent: {status ? REVIEW_STATUS_LABELS[status] : 'înregistrată'}.
      </p>
    )
  }
  // Not eligible: no form and no invented surface, but Phase 86 states
  // the reason honestly instead of rendering nothing.
  if (!payload.eligible) {
    const copy = reviewIneligibilityCopy(payload.reason)
    if (!copy) return null
    return (
      <p className="mt-3 border-t border-border/60 pt-3 text-sm text-muted-foreground" role="status">
        {copy}
      </p>
    )
  }

  const submit = async () => {
    if (!rating || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      const response = await fetch('/api/agent-reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ appointmentId, rating, body }),
      })
      const data = (await response.json().catch(() => ({}))) as {
        error?: string
        status?: string
      }
      if (!response.ok) throw new Error(data.error || 'Recenzia nu a putut fi salvată.')
      if (data.status === 'migration_pending') {
        setPayload({ status: 'migration_pending' })
        return
      }
      setSubmitted(true)
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'Recenzia nu a putut fi salvată.',
      )
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const ratingId = `agent-review-rating-${appointmentId}`
  const bodyId = `agent-review-body-${appointmentId}`
  return (
    <form
      className="mt-3 space-y-3 border-t border-border/60 pt-3"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <p className="text-sm font-medium">
        Recenzie verificată pentru {payload.agentName || 'agent'}
      </p>
      <p className="text-sm text-muted-foreground">
        Poți recenza agentul pentru că vizionarea a fost finalizată. Recenzia devine publică pe
        profilul agentului numai după moderare; numele afișat este prenumele și inițiala numelui.
      </p>
      <div>
        <Label htmlFor={ratingId}>Cum a fost colaborarea cu agentul?</Label>
        <select
          id={ratingId}
          required
          disabled={saving}
          className="mt-2 h-11 w-full rounded-md border bg-background px-3 text-base sm:w-64"
          value={rating}
          onChange={(event) => setRating(Number(event.target.value))}
        >
          <option value="0">Alege o evaluare</option>
          {['Foarte slab', 'Slab', 'Mediu', 'Bun', 'Excelent'].map((label, index) => (
            <option key={label} value={index + 1}>
              {index + 1} · {label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor={bodyId}>Comentariu (opțional)</Label>
        <Textarea
          id={bodyId}
          className="mt-2"
          rows={3}
          maxLength={REVIEW_BODY_MAX}
          disabled={saving}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <p className="mt-1 text-right text-xs text-muted-foreground">
          {body.length}/{REVIEW_BODY_MAX}
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="min-h-11" disabled={saving || !rating}>
        {saving ? 'Se trimite…' : 'Trimite recenzia la moderare'}
      </Button>
    </form>
  )
}
