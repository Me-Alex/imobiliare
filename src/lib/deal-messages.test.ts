import { describe, expect, it } from 'vitest'
import {
  countUnreadDealMessages,
  dealMessageDedupeKey,
  dealMessageNotificationCopy,
  dealMessageNotificationRecipients,
  dealMessageSenderLabel,
  groupDealMessagesByDay,
  isDealClosedForMessaging,
  isDealMessagesMissingError,
  resolveDealParticipants,
  sortDealMessages,
  summarizeDealMessages,
  validateDealMessageBody,
  type DealMessageRow,
} from './deal-messages'

function message(overrides: Partial<DealMessageRow>): DealMessageRow {
  return {
    id: 'm1',
    deal_id: 'deal-1',
    sender_id: 'client-1',
    sender_role: 'CLIENT',
    body: 'Bună ziua',
    client_message_id: null,
    created_at: '2026-12-28T08:00:00.000Z',
    ...overrides,
  }
}

describe('validateDealMessageBody', () => {
  it('trims and accepts a normal message', () => {
    expect(validateDealMessageBody('  Bună ziua  ')).toEqual({ ok: true, body: 'Bună ziua' })
  })
  it('rejects empty and whitespace-only', () => {
    expect(validateDealMessageBody('').ok).toBe(false)
    expect(validateDealMessageBody('   \n ').ok).toBe(false)
  })
  it('rejects over 4000 chars, accepts exactly 4000', () => {
    expect(validateDealMessageBody('a'.repeat(4000)).ok).toBe(true)
    expect(validateDealMessageBody('a'.repeat(4001)).ok).toBe(false)
  })
})

describe('isDealClosedForMessaging', () => {
  it('closed stages and status are read-only, active stages are not', () => {
    expect(isDealClosedForMessaging({ stage: 'CLOSED_WON', status: 'CLOSED' })).toBe(true)
    expect(isDealClosedForMessaging({ stage: 'CLOSED_LOST', status: 'ACTIVE' })).toBe(true)
    expect(isDealClosedForMessaging({ stage: 'CONTRACT', status: 'CLOSED' })).toBe(true)
    expect(isDealClosedForMessaging({ stage: 'OFFER', status: 'ACTIVE' })).toBe(false)
    expect(isDealClosedForMessaging({ stage: 'VIEWING', status: 'ON_HOLD' })).toBe(false)
  })
})

describe('isDealMessagesMissingError', () => {
  it('recognizes pre-migration errors only for deal_message tables', () => {
    expect(isDealMessagesMissingError({ code: 'PGRST205', message: "Could not find the table 'public.deal_messages' in the schema cache" })).toBe(true)
    expect(isDealMessagesMissingError({ code: '42P01', message: 'relation "public.deal_message_reads" does not exist' })).toBe(true)
    expect(isDealMessagesMissingError({ code: 'PGRST205', message: "Could not find the table 'public.saved_searches'" })).toBe(false)
    expect(isDealMessagesMissingError({ code: '42501', message: 'permission denied for table deal_messages' })).toBe(false)
    expect(isDealMessagesMissingError(null)).toBe(false)
  })
})

describe('sortDealMessages / groupDealMessagesByDay', () => {
  it('sorts oldest first and groups by local day', () => {
    const rows = [
      message({ id: 'b', created_at: '2026-12-28T10:00:00.000Z' }),
      message({ id: 'a', created_at: '2026-12-27T10:00:00.000Z' }),
      message({ id: 'c', created_at: '2026-12-28T09:00:00.000Z' }),
    ]
    expect(sortDealMessages(rows).map((row) => row.id)).toEqual(['a', 'c', 'b'])
    const groups = groupDealMessagesByDay(rows)
    expect(groups).toHaveLength(2)
    expect(groups[1]?.messages.map((row) => row.id)).toEqual(['c', 'b'])
  })
})

describe('countUnreadDealMessages', () => {
  const rows = [
    message({ id: '1', sender_id: 'agent-1', created_at: '2026-12-28T08:00:00.000Z' }),
    message({ id: '2', sender_id: 'client-1', created_at: '2026-12-28T09:00:00.000Z' }),
    message({ id: '3', sender_id: 'agent-1', created_at: '2026-12-28T10:00:00.000Z' }),
  ]
  it('no marker: everything from others is unread, own never counts', () => {
    expect(countUnreadDealMessages(rows, 'client-1', null)).toBe(2)
  })
  it('marker excludes older and equal timestamps', () => {
    expect(countUnreadDealMessages(rows, 'client-1', '2026-12-28T08:00:00.000Z')).toBe(1)
    expect(countUnreadDealMessages(rows, 'client-1', '2026-12-28T10:00:00.000Z')).toBe(0)
  })
})

describe('resolveDealParticipants', () => {
  it('participant rows win, room ids fill gaps, deduped', () => {
    const participants = resolveDealParticipants({
      primary_client_id: 'client-1',
      owner_id: 'owner-1',
      agent_id: 'agent-1',
      next_step_owner_id: 'agent-1',
      deal_participants: [
        {
          profile_id: 'client-1',
          participant_role: 'CLIENT',
          profiles: { id: 'client-1', full_name: 'Ana Client', email: 'Ana@Example.com' },
        },
        {
          profile_id: 'agent-1',
          participant_role: 'AGENT',
          profiles: [{ id: 'agent-1', full_name: 'Dan Agent', email: 'dan@example.com' }],
        },
      ],
    })
    expect(participants).toHaveLength(3)
    expect(participants.find((p) => p.profileId === 'client-1')?.email).toBe('ana@example.com')
    expect(participants.find((p) => p.profileId === 'owner-1')).toEqual({
      profileId: 'owner-1', role: 'OWNER', name: null, email: null,
    })
  })
})

describe('dealMessageSenderLabel', () => {
  const participants = resolveDealParticipants({
    deal_participants: [
      { profile_id: 'agent-1', participant_role: 'AGENT', profiles: { full_name: 'Dan Agent' } },
    ],
  })
  it('own message is Tu, named participant shows name and role', () => {
    expect(dealMessageSenderLabel(message({ sender_id: 'client-1' }), participants, 'client-1')).toBe('Tu')
    expect(dealMessageSenderLabel(message({ sender_id: 'agent-1', sender_role: 'AGENT' }), participants, 'client-1')).toBe('Dan Agent · Agent')
  })
  it('unknown sender falls back to role snapshot, never email', () => {
    expect(dealMessageSenderLabel(message({ sender_id: 'x', sender_role: 'OWNER' }), participants, 'client-1')).toBe('Proprietar')
    expect(dealMessageSenderLabel(message({ sender_id: null, sender_role: null }), participants, 'client-1')).toBe('Participant')
  })
})

describe('summarizeDealMessages', () => {
  it('summary carries count/unread/last sender and no body', () => {
    const rows = [
      message({ id: '1', sender_id: 'agent-1', sender_role: 'AGENT', body: 'secret', created_at: '2026-12-28T08:00:00.000Z' }),
    ]
    const summary = summarizeDealMessages(rows, [], 'client-1', null)
    expect(summary).toEqual({ count: 1, unread: 1, lastAt: '2026-12-28T08:00:00.000Z', lastSenderLabel: 'Agent' })
    expect(JSON.stringify(summary)).not.toContain('secret')
  })
})

describe('notification recipients + copy', () => {
  const participants = resolveDealParticipants({
    deal_participants: [
      { profile_id: 'client-1', participant_role: 'CLIENT', profiles: { email: 'ana@example.com' } },
      { profile_id: 'agent-1', participant_role: 'AGENT', profiles: { email: 'dan@example.com' } },
      { profile_id: 'owner-1', participant_role: 'OWNER', profiles: { email: 'DAN@example.com' } },
      { profile_id: 'legal-1', participant_role: 'LEGAL', profiles: { email: null } },
    ],
  })
  it('excludes sender, dedupes by email, skips missing email', () => {
    expect(dealMessageNotificationRecipients(participants, 'client-1')).toEqual([
      { profileId: 'agent-1', email: 'dan@example.com', role: 'AGENT' },
    ])
  })
  it('dedupe key and copy contain no body', () => {
    expect(dealMessageDedupeKey('m1', 'Dan@Example.com')).toBe('dealmsg:m1:dan@example.com')
    const copy = dealMessageNotificationCopy({ senderLabel: 'Dan Agent · Agent', propertyTitle: 'Apartament Aviatorilor' })
    expect(copy.title).toContain('Mesaj nou')
    expect(copy.message).toContain('Apartament Aviatorilor')
  })
})
