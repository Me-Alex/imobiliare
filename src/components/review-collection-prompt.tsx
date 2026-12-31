'use client'

import { useState } from 'react'
import { Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDateRO } from '@/lib/utils'
import {
  REVIEW_PROMPT_DISMISSED_KEY,
  parseDismissedReviewPrompts,
  reviewPromptHeadline,
  reviewPromptState,
  serializeDismissedReviewPrompts,
  type ReviewPromptCandidate,
} from '@/lib/review-collection'

function readDismissed(): Set<string> {
  try {
    return parseDismissedReviewPrompts(window.localStorage.getItem(REVIEW_PROMPT_DISMISSED_KEY))
  } catch {
    return new Set()
  }
}

/**
 * Post-viewing review collection prompt (Phase 86). Lists the client's
 * own completed viewings and jumps to each viewing card, where the
 * Phase 13 form re-checks eligibility server-side. The prompt claims
 * nothing about eligibility or reviews received; "Mai târziu" is a
 * local dismissal that can be undone, never a deletion.
 */
export function ReviewCollectionPrompt({ candidates }: { candidates: ReviewPromptCandidate[] }) {
  const [dismissed, setDismissed] = useState<Set<string>>(() => readDismissed())
  const state = reviewPromptState(candidates, dismissed)

  const persist = (next: Set<string>) => {
    setDismissed(next)
    try {
      window.localStorage.setItem(REVIEW_PROMPT_DISMISSED_KEY, serializeDismissedReviewPrompts(next))
    } catch {
      // Local preference only; failing to persist just re-prompts.
    }
  }
  const dismiss = (id: string) => persist(new Set([...dismissed, id]))
  const restoreAll = () => persist(new Set())
  const jumpTo = (id: string) => {
    document.getElementById(`viewing-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  if (state.kind === 'none') return null
  if (state.kind === 'dismissed') {
    return (
      <p className="mb-5 text-sm text-muted-foreground" role="status">
        Ai amânat recenziile pentru {state.candidates.length}{' '}
        {state.candidates.length === 1 ? 'vizionare finalizată' : 'vizionări finalizate'}.{' '}
        <Button variant="link" className="min-h-11 px-0" onClick={restoreAll}>
          Arată din nou
        </Button>
      </p>
    )
  }
  return (
    <section aria-label="Recenzii după vizionare" className="mb-5 rounded-lg border border-border p-4">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Star className="size-4" aria-hidden="true" />
        {reviewPromptHeadline(state.candidates.length)}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        Recenzia este posibilă numai după o vizionare finalizată și devine publică pe profilul
        agentului numai după moderare. Dacă agentul nu are profil public, formularul îți spune
        acest lucru în loc să dispară.
      </p>
      <ul className="mt-3 space-y-2">
        {state.candidates.map((candidate) => (
          <li key={candidate.appointmentId} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">
              {candidate.propertyTitle} · {formatDateRO(candidate.date)}
            </span>
            <Button variant="outline" className="min-h-11" onClick={() => jumpTo(candidate.appointmentId)}>
              Recenzează
            </Button>
            <Button variant="ghost" className="min-h-11" onClick={() => dismiss(candidate.appointmentId)}>
              Mai târziu
            </Button>
          </li>
        ))}
      </ul>
      {state.dismissedCount > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {state.dismissedCount} amânate local.{' '}
          <Button variant="link" className="min-h-11 px-0 text-xs" onClick={restoreAll}>
            Arată toate
          </Button>
        </p>
      )}
    </section>
  )
}
