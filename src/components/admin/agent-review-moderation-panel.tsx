'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, RefreshCw, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { AgentReviewStatus } from '@/lib/agent-reviews'
import { toast } from 'sonner'

interface ModerationReview {
  id: string
  rating: number
  body: string | null
  reviewerDisplayName: string
  agentName: string | null
  propertyTitle: string | null
  status: AgentReviewStatus
  moderationNote: string | null
  createdAt: string
}

const QUEUE_TABS: { value: AgentReviewStatus; label: string }[] = [
  { value: 'PENDING', label: 'De moderat' },
  { value: 'APPROVED', label: 'Aprobate' },
  { value: 'REJECTED', label: 'Respinse' },
]

/**
 * Admin moderation queue for verified agent reviews (Phase 13).
 * Pending and rejected reviews are publicly hidden; approval publishes
 * on the opted-in agent's profile. The queue never shows reviewer
 * email/phone — moderation does not need them.
 */
export function AgentReviewModerationPanel({ accessToken }: { accessToken: string }) {
  const [queueStatus, setQueueStatus] = useState<AgentReviewStatus>('PENDING')
  const [reviews, setReviews] = useState<ModerationReview[]>([])
  const [state, setState] = useState<'loading' | 'ok' | 'migration_pending' | 'error'>('loading')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})

  const load = useCallback(
    async (status: AgentReviewStatus) => {
      if (!accessToken) return
      setState('loading')
      try {
        const response = await fetch(`/api/admin/agent-reviews?status=${status}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        if (!response.ok) throw new Error('queue')
        const data = (await response.json()) as {
          status: string
          reviews?: ModerationReview[]
        }
        if (data.status === 'migration_pending') {
          setState('migration_pending')
          setReviews([])
          return
        }
        setReviews(data.reviews || [])
        setState('ok')
      } catch {
        setState('error')
      }
    },
    [accessToken],
  )

  useEffect(() => {
    void load(queueStatus)
  }, [load, queueStatus])

  const moderate = async (review: ModerationReview, decision: 'APPROVE' | 'REJECT') => {
    setBusyId(review.id)
    try {
      const response = await fetch('/api/admin/agent-reviews', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          id: review.id,
          decision,
          currentStatus: review.status,
          note: notes[review.id] || '',
        }),
      })
      const data = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) throw new Error(data.error || 'Moderarea a eșuat.')
      toast.success(decision === 'APPROVE' ? 'Recenzie aprobată.' : 'Recenzie respinsă.')
      await load(queueStatus)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Moderarea a eșuat.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Recenzii verificate ale agenților</CardTitle>
        <CardDescription>
          Numai din vizionări finalizate, pentru agenți cu profil public. Cele în așteptare sau
          respinse nu sunt publice.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {QUEUE_TABS.map((tab) => (
            <Button
              key={tab.value}
              type="button"
              size="sm"
              variant={queueStatus === tab.value ? 'default' : 'outline'}
              className="min-h-11"
              onClick={() => setQueueStatus(tab.value)}
            >
              {tab.label}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-11 gap-2"
            onClick={() => void load(queueStatus)}
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Actualizează
          </Button>
        </div>

        {state === 'loading' && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            Încărcăm coada de moderare…
          </p>
        )}
        {state === 'migration_pending' && (
          <p className="text-sm text-muted-foreground">
            Recenziile verificate nu sunt încă activate (migrarea nu a fost aplicată).
          </p>
        )}
        {state === 'error' && (
          <p role="alert" className="text-sm text-destructive">
            Coada de moderare nu a putut fi încărcată.
          </p>
        )}
        {state === 'ok' && reviews.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nicio recenzie în această stare.
          </p>
        )}
        {state === 'ok' &&
          reviews.map((review) => (
            <article key={review.id} className="space-y-2 rounded-xl border p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold tabular-nums">{review.rating} din 5</span>
                <Badge variant="outline">{review.status}</Badge>
                <span className="text-muted-foreground">
                  {review.reviewerDisplayName} → {review.agentName || 'agent'}
                  {review.propertyTitle ? ` · ${review.propertyTitle}` : ''}
                </span>
              </div>
              {review.body ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{review.body}</p>
              ) : (
                <p className="text-sm text-muted-foreground">Fără comentariu.</p>
              )}
              <p className="text-xs text-muted-foreground">
                {new Date(review.createdAt).toLocaleDateString('ro-RO')}
                {review.moderationNote ? ` · Notă moderare: ${review.moderationNote}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label="Notă de moderare (opțional)"
                  placeholder="Notă de moderare (opțional)"
                  className="min-h-11 w-full sm:w-72"
                  maxLength={500}
                  value={notes[review.id] || ''}
                  onChange={(event) =>
                    setNotes((current) => ({ ...current, [review.id]: event.target.value }))
                  }
                />
                {review.status !== 'APPROVED' && (
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-11 gap-1"
                    disabled={busyId === review.id}
                    onClick={() => void moderate(review, 'APPROVE')}
                  >
                    <Check aria-hidden="true" className="size-4" />
                    Aprobă
                  </Button>
                )}
                {review.status !== 'REJECTED' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 gap-1"
                    disabled={busyId === review.id}
                    onClick={() => void moderate(review, 'REJECT')}
                  >
                    <X aria-hidden="true" className="size-4" />
                    {review.status === 'APPROVED' ? 'Retrage' : 'Respinge'}
                  </Button>
                )}
              </div>
            </article>
          ))}
      </CardContent>
    </Card>
  )
}
