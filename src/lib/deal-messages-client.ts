/**
 * Client data layer for per-deal messaging (Phase 5 slice 5).
 *
 * Reads/writes go straight to Supabase under RLS (participant boundary);
 * the only server route is the notification fan-out, because writing
 * another user's D1 notification row must be verified server-side.
 * Every function distinguishes "migration not applied" from real
 * errors so the UI can show the honest unavailable state.
 */
import { supabase } from '@/lib/supabase'
import {
  DEAL_MESSAGE_PAGE_SIZE,
  countUnreadDealMessages,
  isDealMessagesMissingError,
  sortDealMessages,
  type DealMessageReadRow,
  type DealMessageRow,
} from '@/lib/deal-messages'

export type DealThreadResult =
  | { status: 'ok'; messages: DealMessageRow[]; lastReadAt: string | null; hasOlder: boolean }
  | { status: 'unavailable' }
  | { status: 'error'; message: string }

const MESSAGE_COLUMNS = 'id,deal_id,sender_id,sender_role,body,client_message_id,created_at'

/**
 * Latest page of the thread (oldest-first for rendering) plus my read
 * marker. `before` pages backwards for "mesaje mai vechi".
 */
export async function fetchDealThread(
  dealId: string,
  userId: string,
  before?: string,
): Promise<DealThreadResult> {
  let query = supabase
    .from('deal_messages')
    .select(MESSAGE_COLUMNS)
    .eq('deal_id', dealId)
    .order('created_at', { ascending: false })
    .limit(DEAL_MESSAGE_PAGE_SIZE + 1)
  if (before) query = query.lt('created_at', before)

  const [messagesResult, readResult] = await Promise.all([
    query,
    supabase
      .from('deal_message_reads')
      .select('deal_id,profile_id,last_read_at')
      .eq('deal_id', dealId)
      .eq('profile_id', userId)
      .maybeSingle(),
  ])

  if (messagesResult.error) {
    if (isDealMessagesMissingError(messagesResult.error)) return { status: 'unavailable' }
    return { status: 'error', message: 'Nu am putut încărca mesajele. Reîncearcă.' }
  }
  const rows = (messagesResult.data ?? []) as unknown as DealMessageRow[]
  const hasOlder = rows.length > DEAL_MESSAGE_PAGE_SIZE
  const page = hasOlder ? rows.slice(0, DEAL_MESSAGE_PAGE_SIZE) : rows
  const read = readResult.error
    ? null
    : ((readResult.data ?? null) as unknown as DealMessageReadRow | null)
  return {
    status: 'ok',
    messages: sortDealMessages(page),
    lastReadAt: read?.last_read_at ?? null,
    hasOlder,
  }
}

export type SendDealMessageResult =
  | { status: 'sent'; message: DealMessageRow }
  | { status: 'unavailable' }
  | { status: 'error'; message: string }

/**
 * Insert one message. The caller generates clientMessageId once per
 * draft and reuses it on retry: a unique conflict then means the first
 * attempt actually landed, so we fetch and return that row instead of
 * duplicating. A message is only reported sent with the stored row.
 */
export async function sendDealMessage(input: {
  dealId: string
  userId: string
  body: string
  clientMessageId: string
}): Promise<SendDealMessageResult> {
  const { data, error } = await supabase
    .from('deal_messages')
    .insert({
      deal_id: input.dealId,
      sender_id: input.userId,
      body: input.body,
      client_message_id: input.clientMessageId,
    })
    .select(MESSAGE_COLUMNS)
    .single()

  if (!error && data) {
    return { status: 'sent', message: data as unknown as DealMessageRow }
  }
  if (error && isDealMessagesMissingError(error)) return { status: 'unavailable' }

  const code = error && typeof error.code === 'string' ? error.code : ''
  const message = error?.message ?? ''
  if (code === '23505') {
    // Idempotent retry: the row already exists from the first attempt.
    const existing = await supabase
      .from('deal_messages')
      .select(MESSAGE_COLUMNS)
      .eq('deal_id', input.dealId)
      .eq('sender_id', input.userId)
      .eq('client_message_id', input.clientMessageId)
      .maybeSingle()
    if (!existing.error && existing.data) {
      return { status: 'sent', message: existing.data as unknown as DealMessageRow }
    }
    return { status: 'error', message: 'Mesajul pare deja trimis, dar nu îl putem confirma. Reîncarcă firul înainte de a retrimite.' }
  }
  if (message.includes('deal_closed_read_only')) {
    return { status: 'error', message: 'Dosarul este închis; mesajele sunt doar pentru consultare.' }
  }
  if (message.includes('deal_message_rate_limited')) {
    return { status: 'error', message: 'Ai trimis multe mesaje în ultima oră în acest dosar. Așteaptă puțin și reîncearcă.' }
  }
  return { status: 'error', message: 'Mesajul nu a putut fi trimis. Textul rămâne aici; încearcă din nou.' }
}

/** Upsert my read marker to now. Best-effort; failure only leaves unread counts stale. */
export async function markDealMessagesRead(dealId: string, userId: string): Promise<boolean> {
  const { error } = await supabase.from('deal_message_reads').upsert(
    { deal_id: dealId, profile_id: userId, last_read_at: new Date().toISOString() },
    { onConflict: 'deal_id,profile_id' },
  )
  return !error
}

/**
 * Unread counts for the case-file list. Bounded read (latest 1000
 * message headers across my deals); pre-migration returns {} so the
 * list renders exactly as before.
 */
export async function fetchDealUnreadCounts(
  dealIds: string[],
  userId: string,
): Promise<Record<string, number>> {
  if (dealIds.length === 0) return {}
  const [messagesResult, readsResult] = await Promise.all([
    supabase
      .from('deal_messages')
      .select('deal_id,sender_id,created_at')
      .in('deal_id', dealIds)
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase
      .from('deal_message_reads')
      .select('deal_id,profile_id,last_read_at')
      .eq('profile_id', userId)
      .in('deal_id', dealIds),
  ])
  if (messagesResult.error || readsResult.error) return {}
  const headers = (messagesResult.data ?? []) as unknown as Array<
    Pick<DealMessageRow, 'deal_id' | 'sender_id' | 'created_at'>
  >
  const reads = (readsResult.data ?? []) as unknown as DealMessageReadRow[]
  const markerByDeal = new Map(reads.map((row) => [row.deal_id, row.last_read_at]))
  const counts: Record<string, number> = {}
  for (const dealId of dealIds) {
    const count = countUnreadDealMessages(
      headers.filter((header) => header.deal_id === dealId),
      userId,
      markerByDeal.get(dealId) ?? null,
    )
    if (count > 0) counts[dealId] = count
  }
  return counts
}

/**
 * Ask the server to notify the other participants (in-app + email
 * honesty). Best-effort: the message is already stored; a failure here
 * never turns a sent message into a failed one, and the UI never
 * claims a notification was delivered.
 */
export async function requestDealMessageNotifications(input: {
  dealId: string
  messageId: string
  accessToken: string
}): Promise<void> {
  try {
    await fetch('/api/deals/messages/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.accessToken}`,
      },
      body: JSON.stringify({ dealId: input.dealId, messageId: input.messageId }),
    })
  } catch {
    // Notification fan-out is best-effort; the thread itself is the record.
  }
}
