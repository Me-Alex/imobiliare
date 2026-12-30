/**
 * Agent CRM pipeline board, stale queue and bulk-action planning (Phase 26).
 *
 * Canonical store is Supabase: `leads` (status NEW | CONTACTED | QUALIFIED |
 * VIEWING | OFFER | CONTRACT | WON | CLOSED | LOST, RLS: admin all, agent
 * own), `crm_follow_ups` (OPEN | DONE | CANCELLED, RLS: admin or assignee
 * updates) and `deal_rooms` (stage NEW..CLOSED_WON/CLOSED_LOST, moved only
 * through the guarded `update_deal_next_step` RPC, so deals are read-only
 * on the board — moving one here would have to invent/overwrite its
 * next-step fields). The legacy Prisma Lead/Offer behind /api/leads is a
 * separate store and is not read here.
 *
 * Lead stage moves are the real transition the CRM already performs
 * (`updateLeadStage`, a direct update the leads RLS + status check
 * constraint govern). This module only ever plans *adjacent* moves, never
 * terminal ones (WON/LOST stay deliberate single-lead decisions, and there
 * is no reopen), and never moves a lead whose stored status is unknown —
 * unknown rows are counted as unknown instead of being silently bucketed
 * as NEW the way `normalizeCrmStage` does for display.
 */

export const PIPELINE_STAGES = ['NEW', 'QUALIFIED', 'VIEWING', 'OFFER', 'CONTRACT'] as const
export type PipelineStage = (typeof PIPELINE_STAGES)[number]

export const TERMINAL_LEAD_STATUSES = ['WON', 'CLOSED', 'LOST'] as const
export type TerminalLeadStatus = (typeof TERMINAL_LEAD_STATUSES)[number]

/** Cards rendered per board column; the column count stays the true total. */
export const PIPELINE_COLUMN_CARD_LIMIT = 20
/** Deals loaded for the board (newest first); counts are of loaded rows. */
export const PIPELINE_DEAL_LIMIT = 200
/** Hard cap for one bulk action, whatever the selection size. */
export const BULK_ACTION_LIMIT = 25
/** Stale-queue entries returned by default; `total` keeps the true count. */
export const STALE_QUEUE_LIMIT = 50

/**
 * Explicit staleness thresholds, shown verbatim in the UI:
 * - an OPEN follow-up past due is overdue; ≥3 days past due is stale,
 *   ≥7 days past due is critical;
 * - an active lead with no recorded contact (last_contact_at, else
 *   created_at) for ≥7 days is stale, ≥14 days is critical.
 */
export const FOLLOW_UP_STALE_DAYS = 3
export const FOLLOW_UP_CRITICAL_DAYS = 7
export const LEAD_STALE_DAYS = 7
export const LEAD_CRITICAL_DAYS = 14

export const SNOOZE_DAY_OPTIONS = [1, 3, 7] as const
export type SnoozeDays = (typeof SNOOZE_DAY_OPTIONS)[number]

const DAY_MS = 24 * 60 * 60 * 1000

export interface PipelineLead {
  id: string
  name?: string | null
  status: string
  agent_id?: string | null
  created_at?: string | null
  last_contact_at?: string | null
  next_follow_up_at?: string | null
}

export interface PipelineDeal {
  id: string
  title: string
  stage: string
  status: string
  agent_id?: string | null
  next_step?: string | null
  next_step_due_at?: string | null
  updated_at?: string | null
}

export interface PipelineFollowUp {
  id: string
  lead_id: string
  assigned_to: string
  title?: string | null
  due_at: string
  status: string
}

export type LeadBucket =
  | { kind: 'stage'; stage: PipelineStage }
  | { kind: 'terminal'; status: TerminalLeadStatus }
  | { kind: 'unknown'; status: string }

/**
 * Exact classification of a stored lead status. CONTACTED is the legacy
 * synonym the board folds into QUALIFIED (same fold as normalizeCrmStage);
 * everything unrecognised is `unknown`, never guessed into a stage.
 */
export function classifyLeadStatus(status: string): LeadBucket {
  if (status === 'CONTACTED') return { kind: 'stage', stage: 'QUALIFIED' }
  if ((PIPELINE_STAGES as readonly string[]).includes(status)) {
    return { kind: 'stage', stage: status as PipelineStage }
  }
  if ((TERMINAL_LEAD_STATUSES as readonly string[]).includes(status)) {
    return { kind: 'terminal', status: status as TerminalLeadStatus }
  }
  return { kind: 'unknown', status }
}

export interface PipelineColumn {
  stage: PipelineStage
  leads: PipelineLead[]
  leadCount: number
  deals: PipelineDeal[]
  dealCount: number
}

export interface PipelineBoard {
  columns: PipelineColumn[]
  /** Active leads across the five stages (n= for the board). */
  activeLeadCount: number
  terminalLeadCounts: Record<TerminalLeadStatus, number>
  unknownLeadCount: number
  /** Deals in a terminal stage or CLOSED status, not shown as columns. */
  closedDealCount: number
  onHoldDealCount: number
  unknownDealCount: number
}

export function buildPipelineBoard(
  leads: readonly PipelineLead[],
  deals: readonly PipelineDeal[],
): PipelineBoard {
  const columns: PipelineColumn[] = PIPELINE_STAGES.map((stage) => ({
    stage, leads: [], leadCount: 0, deals: [], dealCount: 0,
  }))
  const byStage = new Map<PipelineStage, PipelineColumn>(
    columns.map((column) => [column.stage, column]),
  )
  const terminalLeadCounts: Record<TerminalLeadStatus, number> = { WON: 0, CLOSED: 0, LOST: 0 }
  let activeLeadCount = 0
  let unknownLeadCount = 0
  for (const lead of leads) {
    const bucket = classifyLeadStatus(lead.status)
    if (bucket.kind === 'stage') {
      const column = byStage.get(bucket.stage)
      if (column) column.leads.push(lead)
      activeLeadCount += 1
    } else if (bucket.kind === 'terminal') {
      terminalLeadCounts[bucket.status] += 1
    } else {
      unknownLeadCount += 1
    }
  }
  let closedDealCount = 0
  let onHoldDealCount = 0
  let unknownDealCount = 0
  for (const deal of deals) {
    if (deal.status === 'ON_HOLD') onHoldDealCount += 1
    if (deal.stage === 'CLOSED_WON' || deal.stage === 'CLOSED_LOST' || deal.status === 'CLOSED') {
      closedDealCount += 1
      continue
    }
    if ((PIPELINE_STAGES as readonly string[]).includes(deal.stage)) {
      byStage.get(deal.stage as PipelineStage)?.deals.push(deal)
    } else {
      unknownDealCount += 1
    }
  }
  for (const column of columns) {
    column.leadCount = column.leads.length
    column.dealCount = column.deals.length
  }
  return {
    columns, activeLeadCount, terminalLeadCounts, unknownLeadCount,
    closedDealCount, onHoldDealCount, unknownDealCount,
  }
}

/**
 * Adjacent stage moves a lead may make from the board/list. Terminal and
 * unknown leads get none; CONTRACT has no "next" here because closing
 * (WON/LOST) is not a board move.
 */
export function allowedLeadMoves(lead: PipelineLead): PipelineStage[] {
  const bucket = classifyLeadStatus(lead.status)
  if (bucket.kind !== 'stage') return []
  const index = PIPELINE_STAGES.indexOf(bucket.stage)
  const moves: PipelineStage[] = []
  const previous = PIPELINE_STAGES[index - 1]
  const next = PIPELINE_STAGES[index + 1]
  if (previous) moves.push(previous)
  if (next) moves.push(next)
  return moves
}

export type StaleSeverity = 'overdue' | 'stale' | 'critical'

export interface StaleQueueEntry {
  kind: 'follow_up' | 'lead'
  id: string
  leadId: string
  title: string
  severity: StaleSeverity
  /** Whole days past the relevant threshold anchor (due date / last contact). */
  ageDays: number
  /** ISO timestamp the age is measured from. */
  since: string
  hasOpenFollowUp: boolean
}

export interface StaleQueue {
  entries: StaleQueueEntry[]
  total: number
  counts: Record<StaleSeverity, number>
}

function parseTime(value?: string | null): number | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

const SEVERITY_RANK: Record<StaleSeverity, number> = { critical: 0, stale: 1, overdue: 2 }

/**
 * The stale follow-up queue: OPEN follow-ups past due (tiered at
 * FOLLOW_UP_STALE_DAYS / FOLLOW_UP_CRITICAL_DAYS) plus active leads with
 * no contact for ≥LEAD_STALE_DAYS (≥LEAD_CRITICAL_DAYS = critical),
 * flagging leads that have no OPEN follow-up at all. Sorted worst first,
 * then oldest. Rows with unparseable dates are skipped, never aged by
 * guesswork.
 */
export function buildStaleQueue(
  leads: readonly PipelineLead[],
  followUps: readonly PipelineFollowUp[],
  now: Date = new Date(),
  limit: number = STALE_QUEUE_LIMIT,
): StaleQueue {
  const nowMs = now.getTime()
  const leadById = new Map(leads.map((lead) => [lead.id, lead]))
  const openFollowUpLeadIds = new Set(
    followUps.filter((item) => item.status === 'OPEN').map((item) => item.lead_id),
  )
  const entries: StaleQueueEntry[] = []

  for (const item of followUps) {
    if (item.status !== 'OPEN') continue
    const dueMs = parseTime(item.due_at)
    if (dueMs === null || dueMs >= nowMs) continue
    const ageDays = Math.floor((nowMs - dueMs) / DAY_MS)
    const severity: StaleSeverity = ageDays >= FOLLOW_UP_CRITICAL_DAYS
      ? 'critical'
      : ageDays >= FOLLOW_UP_STALE_DAYS ? 'stale' : 'overdue'
    entries.push({
      kind: 'follow_up', id: item.id, leadId: item.lead_id,
      title: item.title?.trim() || leadById.get(item.lead_id)?.name?.trim() || 'Contactare planificată',
      severity, ageDays, since: item.due_at, hasOpenFollowUp: true,
    })
  }

  for (const lead of leads) {
    if (classifyLeadStatus(lead.status).kind !== 'stage') continue
    const contactMs = parseTime(lead.last_contact_at) ?? parseTime(lead.created_at)
    if (contactMs === null) continue
    const ageDays = Math.floor((nowMs - contactMs) / DAY_MS)
    if (ageDays < LEAD_STALE_DAYS) continue
    entries.push({
      kind: 'lead', id: lead.id, leadId: lead.id,
      title: lead.name?.trim() || 'Client fără nume',
      severity: ageDays >= LEAD_CRITICAL_DAYS ? 'critical' : 'stale',
      ageDays,
      since: lead.last_contact_at ?? lead.created_at ?? '',
      hasOpenFollowUp: openFollowUpLeadIds.has(lead.id),
    })
  }

  entries.sort((a, b) =>
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || b.ageDays - a.ageDays
    || a.id.localeCompare(b.id))
  const counts: Record<StaleSeverity, number> = { overdue: 0, stale: 0, critical: 0 }
  for (const entry of entries) counts[entry.severity] += 1
  return { entries: entries.slice(0, Math.max(0, limit)), total: entries.length, counts }
}

export type BulkSkipReason =
  | 'not_found' | 'terminal' | 'unknown_status' | 'not_adjacent' | 'not_open' | 'over_limit'

export interface BulkPlan<T> {
  eligible: T[]
  skipped: Array<{ id: string; reason: BulkSkipReason }>
}

function dedupeIds(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))]
}

/**
 * Plan a bulk stage move: only leads for which `target` is an adjacent
 * move are eligible; the rest are reported with a reason, and anything
 * past BULK_ACTION_LIMIT eligible rows is skipped as over_limit rather
 * than silently dropped. Nothing here writes — the caller confirms the
 * plan, then executes and reports the rows the database actually updated.
 */
export function planBulkLeadMove(
  leads: readonly PipelineLead[],
  ids: readonly string[],
  target: PipelineStage,
): BulkPlan<PipelineLead> {
  const byId = new Map(leads.map((lead) => [lead.id, lead]))
  const eligible: PipelineLead[] = []
  const skipped: BulkPlan<PipelineLead>['skipped'] = []
  for (const id of dedupeIds(ids)) {
    const lead = byId.get(id)
    if (!lead) { skipped.push({ id, reason: 'not_found' }); continue }
    const bucket = classifyLeadStatus(lead.status)
    if (bucket.kind === 'terminal') { skipped.push({ id, reason: 'terminal' }); continue }
    if (bucket.kind === 'unknown') { skipped.push({ id, reason: 'unknown_status' }); continue }
    if (!allowedLeadMoves(lead).includes(target)) {
      skipped.push({ id, reason: 'not_adjacent' }); continue
    }
    if (eligible.length >= BULK_ACTION_LIMIT) {
      skipped.push({ id, reason: 'over_limit' }); continue
    }
    eligible.push(lead)
  }
  return { eligible, skipped }
}

/** Plan a bulk follow-up action (complete / snooze): OPEN rows only. */
export function planBulkFollowUpAction(
  followUps: readonly PipelineFollowUp[],
  ids: readonly string[],
): BulkPlan<PipelineFollowUp> {
  const byId = new Map(followUps.map((item) => [item.id, item]))
  const eligible: PipelineFollowUp[] = []
  const skipped: BulkPlan<PipelineFollowUp>['skipped'] = []
  for (const id of dedupeIds(ids)) {
    const item = byId.get(id)
    if (!item) { skipped.push({ id, reason: 'not_found' }); continue }
    if (item.status !== 'OPEN') { skipped.push({ id, reason: 'not_open' }); continue }
    if (eligible.length >= BULK_ACTION_LIMIT) {
      skipped.push({ id, reason: 'over_limit' }); continue
    }
    eligible.push(item)
  }
  return { eligible, skipped }
}

/**
 * Snooze target: `days` from today at 10:00 local, matching the existing
 * "remind me tomorrow at 10:00" convention. Null for unsupported spans.
 */
export function snoozeDueAt(days: number, now: Date = new Date()): string | null {
  if (!(SNOOZE_DAY_OPTIONS as readonly number[]).includes(days)) return null
  const due = new Date(now)
  due.setDate(due.getDate() + days)
  due.setHours(10, 0, 0, 0)
  return due.toISOString()
}
