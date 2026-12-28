/**
 * Per-deal messaging — pure logic (Phase 5 slice 5).
 *
 * Data reality: messages live in Supabase `deal_messages` (migration
 * 20261228150000_deal_messages.sql, applied manually by the user), scoped
 * by the same private.can_access_deal() boundary as the rest of the case
 * file. Read state is one last_read_at marker per participant
 * (`deal_message_reads`). This module holds only derivations and
 * validation — no I/O — so they are unit-testable without a database.
 *
 * Honesty rules carried from earlier slices:
 * - a message is "sent" only after the insert returns the row; retries
 *   reuse the same client_message_id so they cannot duplicate;
 * - pre-migration the Mesaje section says messaging is not activated
 *   yet and the composer stays disabled — never a fake thread;
 * - message bodies are private participant content: they never appear
 *   in the Cronologie timeline, notifications, emails, or logs. The
 *   timeline carries at most one summary entry (count + last sender).
 */

export const DEAL_MESSAGE_MAX_LENGTH = 4000
/** Thread page size; older messages load on demand. */
export const DEAL_MESSAGE_PAGE_SIZE = 100
/** Bounded poll while the Mesaje section is open (no realtime anywhere
 * in the client today; see PHASE5-SLICE5.md for the choice). */
export const DEAL_MESSAGE_POLL_MS = 15_000

export type DealParticipantRole = 'CLIENT' | 'OWNER' | 'AGENT' | 'ADMIN' | 'LEGAL' | 'OTHER'

export const DEAL_PARTICIPANT_ROLE_LABELS: Record<DealParticipantRole, string> = {
  CLIENT: 'Client',
  OWNER: 'Proprietar',
  AGENT: 'Agent',
  ADMIN: 'Administrator',
  LEGAL: 'Juridic',
  OTHER: 'Participant',
}

export function dealParticipantRoleLabel(role: string | null | undefined): string {
  const normalized = String(role || '').trim().toUpperCase() as DealParticipantRole
  return DEAL_PARTICIPANT_ROLE_LABELS[normalized] ?? 'Participant'
}

/** Explicit row shape for public.deal_messages (never inferred). */
export interface DealMessageRow {
  id: string
  deal_id: string
  sender_id: string | null
  sender_role: string | null
  body: string
  client_message_id: string | null
  created_at: string
}

/** Explicit row shape for public.deal_message_reads. */
export interface DealMessageReadRow {
  deal_id: string
  profile_id: string
  last_read_at: string
}

export interface DealMessageParticipant {
  profileId: string
  role: string
  name: string | null
  email: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** True when the error means the deal_messages migration is not applied. */
export function isDealMessagesMissingError(error: unknown): boolean {
  const message =
    isRecord(error) && typeof error.message === 'string'
      ? error.message
      : typeof error === 'string'
        ? error
        : ''
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : ''
  if (!message.includes('deal_message')) return false
  return (
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    code === '42P01' ||
    /does not exist|schema cache|could not find/i.test(message)
  )
}

export type DealMessageValidation =
  | { ok: true; body: string }
  | { ok: false; error: string }

/** Mirrors the DB check: trimmed length 1..4000. */
export function validateDealMessageBody(input: string): DealMessageValidation {
  const body = input.trim()
  if (!body) return { ok: false, error: 'Scrie un mesaj înainte de a-l trimite.' }
  if (body.length > DEAL_MESSAGE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Mesajul are ${body.length} caractere; limita este ${DEAL_MESSAGE_MAX_LENGTH}. Scurtează-l sau trimite-l în două părți.`,
    }
  }
  return { ok: true, body }
}

/**
 * Closed deals are read-only. The thread remains readable as the record;
 * post-closing coordination happens outside the case file (documented
 * decision — a CLOSED_LOST thread must not become a pressure channel,
 * and one rule for both closed stages is legible). The DB trigger
 * enforces the same rule; this is only the UI mirror.
 */
export function isDealClosedForMessaging(room: { stage: string; status: string }): boolean {
  return room.stage === 'CLOSED_WON' || room.stage === 'CLOSED_LOST' || room.status === 'CLOSED'
}

function validTime(value: string | null | undefined): number | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

/** Chronological (oldest first), undated rows last in stable order. */
export function sortDealMessages(messages: DealMessageRow[]): DealMessageRow[] {
  return [...messages].sort((a, b) => {
    const left = validTime(a.created_at)
    const right = validTime(b.created_at)
    if (left === null && right === null) return a.id.localeCompare(b.id)
    if (left === null) return 1
    if (right === null) return -1
    return left - right || a.id.localeCompare(b.id)
  })
}

/**
 * Unread = messages from other people newer than my read marker.
 * No marker means everything from others is unread (first visit).
 * Own messages never count.
 */
export function countUnreadDealMessages(
  messages: Array<Pick<DealMessageRow, 'sender_id' | 'created_at'>>,
  userId: string,
  lastReadAt: string | null | undefined,
): number {
  const marker = validTime(lastReadAt)
  return messages.filter((message) => {
    if (!message.sender_id || message.sender_id === userId) return false
    const at = validTime(message.created_at)
    if (at === null) return false
    return marker === null || at > marker
  }).length
}

export interface DealMessageDayGroup {
  /** Local calendar day key, YYYY-MM-DD. */
  day: string
  label: string
  messages: DealMessageRow[]
}

/** Group a sorted thread by local calendar day for rendering. */
export function groupDealMessagesByDay(messages: DealMessageRow[]): DealMessageDayGroup[] {
  const groups: DealMessageDayGroup[] = []
  for (const message of sortDealMessages(messages)) {
    const at = validTime(message.created_at)
    const date = at === null ? null : new Date(at)
    const day = date
      ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      : 'fara-data'
    const last = groups[groups.length - 1]
    if (last && last.day === day) {
      last.messages.push(message)
    } else {
      groups.push({
        day,
        label: date
          ? new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
          : 'Dată indisponibilă',
        messages: [message],
      })
    }
  }
  return groups
}

export interface DealRoomParticipantSource {
  primary_client_id?: string | null
  owner_id?: string | null
  agent_id?: string | null
  next_step_owner_id?: string | null
  deal_participants?: Array<{
    profile_id: string
    participant_role: string
    profiles?:
      | { id?: string; full_name?: string | null; name?: string | null; email?: string | null }
      | Array<{ id?: string; full_name?: string | null; name?: string | null; email?: string | null }>
      | null
  }> | null
}

/**
 * Everyone who can read the thread, resolved from the room record:
 * deal_participants rows first (they carry names), then the room's
 * client/owner/agent ids if they have no participant row. Deduped by
 * profile id; a participant row's role wins over the room-field role.
 */
export function resolveDealParticipants(room: DealRoomParticipantSource): DealMessageParticipant[] {
  const byId = new Map<string, DealMessageParticipant>()
  for (const participant of room.deal_participants ?? []) {
    if (!participant.profile_id || byId.has(participant.profile_id)) continue
    const profile = Array.isArray(participant.profiles)
      ? participant.profiles[0] ?? null
      : participant.profiles ?? null
    byId.set(participant.profile_id, {
      profileId: participant.profile_id,
      role: participant.participant_role || 'OTHER',
      name: profile?.full_name || profile?.name || null,
      email: profile?.email?.trim().toLowerCase() || null,
    })
  }
  const roomRoles: Array<[string | null | undefined, DealParticipantRole]> = [
    [room.primary_client_id, 'CLIENT'],
    [room.owner_id, 'OWNER'],
    [room.agent_id, 'AGENT'],
    [room.next_step_owner_id, 'OTHER'],
  ]
  for (const [profileId, role] of roomRoles) {
    if (!profileId || byId.has(profileId)) continue
    byId.set(profileId, { profileId, role, name: null, email: null })
  }
  return [...byId.values()]
}

/**
 * Display identity for a message sender. Falls back honestly:
 * participant name → role label → „Participant”. Never an email address
 * in the thread UI.
 */
export function dealMessageSenderLabel(
  message: Pick<DealMessageRow, 'sender_id' | 'sender_role'>,
  participants: DealMessageParticipant[],
  userId: string,
): string {
  if (message.sender_id && message.sender_id === userId) return 'Tu'
  const participant = message.sender_id
    ? participants.find((item) => item.profileId === message.sender_id)
    : undefined
  const name = participant?.name
  const role = dealParticipantRoleLabel(participant?.role ?? message.sender_role)
  return name ? `${name} · ${role}` : role
}

export interface DealMessageSummary {
  count: number
  unread: number
  lastAt: string | null
  lastSenderLabel: string | null
}

/** Summary for the Cronologie entry + last-activity. No body, ever. */
export function summarizeDealMessages(
  messages: DealMessageRow[],
  participants: DealMessageParticipant[],
  userId: string,
  lastReadAt: string | null | undefined,
): DealMessageSummary {
  const sorted = sortDealMessages(messages)
  const last = sorted[sorted.length - 1]
  return {
    count: sorted.length,
    unread: countUnreadDealMessages(sorted, userId, lastReadAt),
    lastAt: last && validTime(last.created_at) !== null ? last.created_at : null,
    lastSenderLabel: last ? dealMessageSenderLabel(last, participants, userId) : null,
  }
}

/**
 * Notification recipients for a new message: every other participant
 * with a known email, deduped by email. The sender is never notified
 * about their own message. Participants without an email on the room
 * record are skipped (counted by the caller, never invented).
 */
export function dealMessageNotificationRecipients(
  participants: DealMessageParticipant[],
  senderId: string,
): Array<{ profileId: string; email: string; role: string }> {
  const seen = new Set<string>()
  const recipients: Array<{ profileId: string; email: string; role: string }> = []
  for (const participant of participants) {
    if (participant.profileId === senderId) continue
    const email = participant.email?.trim().toLowerCase()
    if (!email || seen.has(email)) continue
    seen.add(email)
    recipients.push({ profileId: participant.profileId, email, role: participant.role })
  }
  return recipients
}

/** UNIQUE dedupe key in the slice-3 AlertNotification store. */
export function dealMessageDedupeKey(messageId: string, email: string): string {
  return `dealmsg:${messageId}:${email.trim().toLowerCase()}`
}

/**
 * Notification/email copy. Contains no message body — only that a new
 * message exists in the case file and where to read it.
 */
export function dealMessageNotificationCopy(input: {
  senderLabel: string
  propertyTitle: string
}): { title: string; message: string } {
  return {
    title: 'Mesaj nou în dosarul de tranzacție',
    message: `${input.senderLabel} a scris în dosarul „${input.propertyTitle}”. Deschide dosarul pentru a citi mesajul.`,
  }
}
