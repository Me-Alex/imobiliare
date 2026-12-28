'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/auth-context'
import {
  DEAL_MESSAGE_MAX_LENGTH,
  DEAL_MESSAGE_POLL_MS,
  dealMessageSenderLabel,
  groupDealMessagesByDay,
  isDealClosedForMessaging,
  resolveDealParticipants,
  summarizeDealMessages,
  validateDealMessageBody,
  type DealMessageRow,
  type DealMessageSummary,
} from '@/lib/deal-messages'
import {
  fetchDealThread,
  markDealMessagesRead,
  requestDealMessageNotifications,
  sendDealMessage,
} from '@/lib/deal-messages-client'
import type { DealRoom } from '@/lib/transaction-workspace'
import { formatTransactionDate } from './transaction-list'

type ThreadState = 'loading' | 'ok' | 'unavailable' | 'error'

/**
 * Mesaje section of the case file (Phase 5 slice 5).
 *
 * - Thread loads only when the section is opened; while open it polls
 *   every 15s and on window focus (no realtime anywhere in the client
 *   today — bounded polling, documented in PHASE5-SLICE5.md).
 * - A message appears as sent only after the insert returns the stored
 *   row. Failures keep the draft and offer retry with the same
 *   client_message_id, so a retry cannot duplicate.
 * - Pre-migration: honest unavailable state, composer disabled.
 * - Closed deal: thread readable, composer replaced by the reason.
 * - No attachments here; documents have their own section.
 */
export function DealMessages({ room, userId, open, onSummary }: {
  room: DealRoom
  userId: string
  open: boolean
  onSummary: (summary: DealMessageSummary) => void
}) {
  const { session } = useAuth()
  const [state, setState] = useState<ThreadState>('loading')
  const [messages, setMessages] = useState<DealMessageRow[]>([])
  const [hasOlder, setHasOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const draftIdRef = useRef<string | null>(null)
  const aliveRef = useRef(true)
  const summaryRef = useRef(onSummary)
  useEffect(() => { summaryRef.current = onSummary }, [onSummary])

  const participants = useMemo(() => resolveDealParticipants(room), [room])
  const closed = isDealClosedForMessaging(room)

  const reportSummary = useCallback((rows: DealMessageRow[], lastReadAt: string | null) => {
    summaryRef.current(summarizeDealMessages(rows, participants, userId, lastReadAt))
  }, [participants, userId])

  const load = useCallback(async () => {
    const result = await fetchDealThread(room.id, userId)
    if (!aliveRef.current) return
    if (result.status === 'unavailable') {
      setState('unavailable')
      return
    }
    if (result.status === 'error') {
      setState((previous) => (previous === 'ok' ? previous : 'error'))
      return
    }
    setState('ok')
    setHasOlder(result.hasOlder)
    setMessages((previous) => {
      // Keep any older pages already loaded; merge by id.
      const byId = new Map(previous.map((row) => [row.id, row]))
      for (const row of result.messages) byId.set(row.id, row)
      return [...byId.values()]
    })
    reportSummary(result.messages, result.lastReadAt)
    // Viewing the open thread marks it read (own marker only).
    void markDealMessagesRead(room.id, userId).then((marked) => {
      if (marked && aliveRef.current) {
        reportSummary(result.messages, new Date().toISOString())
      }
    })
  }, [room.id, userId, reportSummary])

  useEffect(() => {
    aliveRef.current = true
    return () => { aliveRef.current = false }
  }, [])

  useEffect(() => {
    if (!open) return
    queueMicrotask(() => { void load() })
    const timer = window.setInterval(() => { void load() }, DEAL_MESSAGE_POLL_MS)
    const onFocus = () => { void load() }
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [open, load])

  const loadOlder = async () => {
    const oldest = messages[0]
    if (!oldest || loadingOlder) return
    setLoadingOlder(true)
    const result = await fetchDealThread(room.id, userId, oldest.created_at)
    setLoadingOlder(false)
    if (!aliveRef.current || result.status !== 'ok') return
    setHasOlder(result.hasOlder)
    setMessages((previous) => {
      const byId = new Map(previous.map((row) => [row.id, row]))
      for (const row of result.messages) byId.set(row.id, row)
      return [...byId.values()]
    })
  }

  const handleSend = async () => {
    if (sending || closed || state !== 'ok') return
    const validation = validateDealMessageBody(draft)
    if (!validation.ok) {
      setSendError(validation.error)
      return
    }
    setSendError('')
    setSending(true)
    if (!draftIdRef.current) draftIdRef.current = crypto.randomUUID()
    const result = await sendDealMessage({
      dealId: room.id,
      userId,
      body: validation.body,
      clientMessageId: draftIdRef.current,
    })
    if (!aliveRef.current) return
    setSending(false)
    if (result.status === 'unavailable') {
      setState('unavailable')
      return
    }
    if (result.status === 'error') {
      // Draft and its id stay put: retry cannot duplicate the message.
      setSendError(result.message)
      return
    }
    draftIdRef.current = null
    setDraft('')
    setMessages((previous) =>
      previous.some((row) => row.id === result.message.id)
        ? previous
        : [...previous, result.message],
    )
    void markDealMessagesRead(room.id, userId)
    const token = session?.access_token
    if (token) {
      void requestDealMessageNotifications({
        dealId: room.id,
        messageId: result.message.id,
        accessToken: token,
      })
    }
  }

  if (state === 'loading') {
    return <p role="status" className="py-3 text-sm text-muted-foreground">Încărcăm mesajele…</p>
  }
  if (state === 'unavailable') {
    return (
      <div className="space-y-3 py-3">
        <p className="text-sm text-muted-foreground">
          Mesageria în dosar nu este activată încă pe această instalare. Discuția cu
          agentul se poartă în afara platformei, iar deciziile importante — ofertă,
          documente, semnături — se înregistrează aici, în cronologie.
        </p>
        <div>
          <Label htmlFor="deal-message-draft">Mesaj</Label>
          <Textarea id="deal-message-draft" className="mt-1" rows={3} disabled
            placeholder="Mesageria va fi disponibilă după activare." />
        </div>
      </div>
    )
  }
  if (state === 'error') {
    return (
      <div className="space-y-3 py-3">
        <p role="alert" className="text-sm">Nu am putut încărca mesajele acestui dosar.</p>
        <Button variant="outline" className="min-h-11" onClick={() => void load()}>
          Reîncearcă
        </Button>
      </div>
    )
  }

  const groups = groupDealMessagesByDay(messages)

  return (
    <div className="space-y-4 py-3">
      <p className="text-sm text-muted-foreground">
        Discuție între participanții dosarului. Mesajele rămân în dosar ca înregistrare
        și nu pot fi modificate sau șterse. Atașamentele se încarcă la Documente.
      </p>
      {hasOlder && (
        <Button variant="outline" className="min-h-11" disabled={loadingOlder}
          onClick={() => void loadOlder()}>
          {loadingOlder ? 'Se încarcă…' : 'Mesaje mai vechi'}
        </Button>
      )}
      {messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Niciun mesaj încă. Primul mesaj poate fi o întrebare despre vizionare, ofertă
          sau documente.
        </p>
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <div key={group.day} className="space-y-3">
              <p className="text-xs font-medium text-muted-foreground">{group.label}</p>
              {group.messages.map((message) => {
                const own = message.sender_id === userId
                return (
                  <div key={message.id} className={own ? 'ml-auto max-w-[85%] sm:max-w-[75%]' : 'mr-auto max-w-[85%] sm:max-w-[75%]'}>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {dealMessageSenderLabel(message, participants, userId)}
                      </span>
                      {' · '}
                      <span className="tabular-nums">{formatTransactionDate(message.created_at)}</span>
                    </p>
                    <p className={`mt-1 whitespace-pre-wrap rounded-lg border px-3 py-2 text-sm ${own ? 'bg-muted/60' : 'bg-background'}`}>
                      {message.body}
                    </p>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      )}
      {closed ? (
        <p className="rounded-lg border p-3 text-sm text-muted-foreground">
          Dosarul este închis, așa că firul este doar pentru consultare. Pentru
          coordonare după încheiere, contactează agentul în afara platformei.
        </p>
      ) : (
        <form
          aria-label="Trimite un mesaj în dosar"
          aria-describedby={sendError ? 'deal-message-error' : undefined}
          className="space-y-2"
          onSubmit={(event) => { event.preventDefault(); void handleSend() }}
        >
          <Label htmlFor="deal-message-draft">Mesaj pentru participanții dosarului</Label>
          <Textarea
            id="deal-message-draft"
            className="mt-1"
            rows={3}
            maxLength={DEAL_MESSAGE_MAX_LENGTH + 500}
            value={draft}
            disabled={sending}
            aria-invalid={Boolean(sendError)}
            aria-describedby={sendError ? 'deal-message-error' : undefined}
            placeholder="Scrie un mesaj…"
            onChange={(event) => {
              setDraft(event.target.value)
              // Editing after a failed send starts a new draft identity
              // only when the text actually changes from what failed.
              if (sendError) draftIdRef.current = null
            }}
          />
          <p className="text-xs tabular-nums text-muted-foreground">
            {draft.trim().length} / {DEAL_MESSAGE_MAX_LENGTH} caractere
          </p>
          {sendError && (
            <p id="deal-message-error" role="alert"
              className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">
              {sendError}
            </p>
          )}
          <Button type="submit" className="min-h-11" disabled={sending} aria-busy={sending}>
            {sending ? 'Se trimite…' : sendError ? 'Reîncearcă trimiterea' : 'Trimite mesajul'}
          </Button>
        </form>
      )}
    </div>
  )
}
