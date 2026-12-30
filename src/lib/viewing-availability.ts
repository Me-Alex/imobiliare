/**
 * Real viewing availability (Phase 7 slice 7).
 *
 * Slots are generated only from agent-declared weekly windows and
 * exceptions (migration 20261229030000), minus existing active
 * appointments. Nothing here invents staff, windows or free time:
 * no windows in, no slots out — the UI then falls back to an honest
 * "request a time" flow instead of promising a person or an hour.
 *
 * All wall-clock times are Europe/Bucharest. Slot start/end are
 * returned as UTC instants plus Bucharest date/time labels so DST
 * transitions cannot shift a booking by an hour.
 */

export const VIEWING_TIME_ZONE = 'Europe/Bucharest'
export const VIEWING_LEAD_TIME_MINUTES = 120
export const VIEWING_HORIZON_DAYS = 14

export interface ViewingAgent {
  id: string
  name: string
  role: 'AGENT' | 'ADMIN'
}

export interface AvailabilityWindow {
  agentId: string
  /** ISO weekday: 1 = Monday … 7 = Sunday. */
  weekday: number
  /** Bucharest wall time "HH:mm". */
  startTime: string
  endTime: string
  slotMinutes: number
  bufferMinutes: number
}

export interface AvailabilityException {
  agentId: string
  /** Bucharest date "YYYY-MM-DD". */
  date: string
  /** true = whole day off; false = extra window startTime–endTime. */
  isOff: boolean
  startTime: string | null
  endTime: string | null
  slotMinutes: number
  bufferMinutes: number
}

/**
 * A recurring exception (Phase 35): e.g. every Friday off, or an extra
 * Saturday window every second week, between startDate and endDate
 * (inclusive; endDate null = open-ended). Occurrences are anchorDate
 * plus multiples of intervalWeeks — anchorDate must itself fall on
 * `weekday`, otherwise the rule is invalid and expands to nothing
 * (never guessed). A one-off exception for the same agent and date
 * overrides the recurring rule for that date.
 */
export interface RecurringAvailabilityException {
  agentId: string
  /** ISO weekday: 1 = Monday … 7 = Sunday. */
  weekday: number
  /** 1 = weekly, 2 = every second week (max 4). */
  intervalWeeks: number
  /** Bucharest date "YYYY-MM-DD" of a reference occurrence. */
  anchorDate: string
  startDate: string
  endDate: string | null
  isOff: boolean
  startTime: string | null
  endTime: string | null
  slotMinutes: number
  bufferMinutes: number
}

export interface BusyRange {
  agentId: string
  startAt: string
  endAt: string
}

export interface ViewingSlot {
  /** Stable id: agentId + start instant. */
  id: string
  agentId: string
  agentName: string
  /** Bucharest date "YYYY-MM-DD". */
  date: string
  /** Bucharest wall times "HH:mm". */
  startTime: string
  endTime: string
  startAt: string
  endAt: string
}

export interface AvailabilityPayload {
  agents: ViewingAgent[]
  windows: AvailabilityWindow[]
  exceptions: AvailabilityException[]
  /** Phase 35; absent pre-migration (old RPC) = none declared. */
  recurringExceptions?: RecurringAvailabilityException[]
  busy: BusyRange[]
  preferredAgentId: string | null
}

// ─── Bucharest wall-clock <-> instant ─────────────────────────────────────

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: VIEWING_TIME_ZONE,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
})

function zonedParts(instant: Date): Record<string, number> {
  const parts: Record<string, number> = {}
  for (const part of partsFormatter.formatToParts(instant)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }
  return parts
}

/** Offset (ms) of Europe/Bucharest ahead of UTC at the given instant. */
export function bucharestOffsetMs(instant: Date): number {
  const p = zonedParts(instant)
  const asUtc = Date.UTC(p.year ?? 1970, (p.month ?? 1) - 1, p.day ?? 1, p.hour ?? 0, p.minute ?? 0, p.second ?? 0)
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000
}

/**
 * Instant for a Bucharest wall time. Returns null for wall times that
 * do not exist (spring-forward gap). Ambiguous fall-back times resolve
 * to the first occurrence.
 */
export function bucharestWallToInstant(date: string, time: string): Date | null {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  if (!year || !month || !day || hour === undefined || minute === undefined) return null
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute)
  // Try offsets sampled either side of the guess so ambiguous
  // fall-back times yield both candidates; keep the earliest valid
  // one. Nonexistent spring-forward times yield none.
  const offsets = new Set([
    bucharestOffsetMs(new Date(guessUtc - 3 * 3600_000)),
    bucharestOffsetMs(new Date(guessUtc)),
    bucharestOffsetMs(new Date(guessUtc + 3 * 3600_000)),
  ])
  const candidates = [...offsets]
    .map((offset) => guessUtc - offset)
    .filter((instant) => {
      const back = zonedParts(new Date(instant))
      return back.year === year && back.month === month && back.day === day
        && back.hour === hour && back.minute === minute
    })
    .sort((a, b) => a - b)
  const first = candidates[0]
  return first === undefined ? null : new Date(first)
}

export function bucharestDateOf(instant: Date): string {
  const p = zonedParts(instant)
  const mm = String(p.month ?? 1).padStart(2, '0')
  const dd = String(p.day ?? 1).padStart(2, '0')
  return `${p.year}-${mm}-${dd}`
}

/** Bucharest wall date + "HH:mm" for an instant (feed/display use). */
export function bucharestWallParts(instant: Date): { date: string; time: string } {
  const p = zonedParts(instant)
  const mm = String(p.month ?? 1).padStart(2, '0')
  const dd = String(p.day ?? 1).padStart(2, '0')
  const hh = String(p.hour ?? 0).padStart(2, '0')
  const min = String(p.minute ?? 0).padStart(2, '0')
  return { date: `${p.year}-${mm}-${dd}`, time: `${hh}:${min}` }
}

/**
 * Explicit timezone label for a Bucharest calendar date, e.g.
 * "Europe/Bucharest (EEST, UTC+3)" in summer, "(EET, UTC+2)" in
 * winter. Sampled at local noon so DST transition days still resolve.
 * Invalid dates fall back to the bare zone name — never a guessed offset.
 */
export function bucharestTimeZoneLabel(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return VIEWING_TIME_ZONE
  const noon = bucharestWallToInstant(date, '12:00')
  if (!noon) return VIEWING_TIME_ZONE
  const offsetHours = Math.round(bucharestOffsetMs(noon) / 3600_000)
  const abbreviation = offsetHours === 3 ? 'EEST' : offsetHours === 2 ? 'EET' : null
  const sign = offsetHours >= 0 ? '+' : ''
  return abbreviation
    ? `${VIEWING_TIME_ZONE} (${abbreviation}, UTC${sign}${offsetHours})`
    : `${VIEWING_TIME_ZONE} (UTC${sign}${offsetHours})`
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const next = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days))
  return next.toISOString().slice(0, 10)
}

/** ISO weekday (1=Mon … 7=Sun) for a calendar date. */
export function isoWeekday(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  const jsDay = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).getUTCDay()
  return jsDay === 0 ? 7 : jsDay
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isRealCalendarDate(date: string): boolean {
  if (!DATE_RE.test(date)) return false
  const [year = 0, month = 0, day = 0] = date.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day
}

function daysBetween(from: string, to: string): number {
  const [fy = 1970, fm = 1, fd = 1] = from.split('-').map(Number)
  const [ty = 1970, tm = 1, td = 1] = to.split('-').map(Number)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}

/**
 * Expand recurring exceptions into dated exceptions inside
 * [fromDate, toDate] (inclusive). Invalid rules (anchor not on the
 * declared weekday, bad interval, end before start, extra window
 * without times) expand to nothing. Bounded by the range, so an
 * open-ended rule cannot loop forever.
 */
export function expandRecurringExceptions(
  recurring: readonly RecurringAvailabilityException[],
  fromDate: string,
  toDate: string,
): AvailabilityException[] {
  if (!isRealCalendarDate(fromDate) || !isRealCalendarDate(toDate) || toDate < fromDate) return []
  const expanded: AvailabilityException[] = []
  for (const rule of recurring) {
    if (!Number.isInteger(rule.weekday) || rule.weekday < 1 || rule.weekday > 7) continue
    if (!Number.isInteger(rule.intervalWeeks) || rule.intervalWeeks < 1 || rule.intervalWeeks > 4) continue
    if (!isRealCalendarDate(rule.anchorDate) || !isRealCalendarDate(rule.startDate)) continue
    if (rule.endDate !== null && !isRealCalendarDate(rule.endDate)) continue
    if (rule.endDate !== null && rule.endDate < rule.startDate) continue
    if (isoWeekday(rule.anchorDate) !== rule.weekday) continue
    if (!rule.isOff && (!rule.startTime || !rule.endTime)) continue

    const rangeStart = fromDate > rule.startDate ? fromDate : rule.startDate
    const rangeEnd = rule.endDate !== null && rule.endDate < toDate ? rule.endDate : toDate
    if (rangeEnd < rangeStart) continue

    // First occurrence on/after rangeStart: anchor + k * intervalWeeks.
    const stepDays = 7 * rule.intervalWeeks
    const offset = daysBetween(rule.anchorDate, rangeStart)
    const firstK = Math.ceil(offset / stepDays)
    for (let date = addDays(rule.anchorDate, firstK * stepDays); date <= rangeEnd; date = addDays(date, stepDays)) {
      if (date < rangeStart) continue
      expanded.push({
        agentId: rule.agentId,
        date,
        isOff: rule.isOff,
        startTime: rule.isOff ? null : rule.startTime,
        endTime: rule.isOff ? null : rule.endTime,
        slotMinutes: rule.slotMinutes,
        bufferMinutes: rule.bufferMinutes,
      })
    }
  }
  return expanded.sort((a, b) => a.date.localeCompare(b.date) || a.agentId.localeCompare(b.agentId))
}

function minutesOf(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function timeOf(minutes: number): string {
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0')
  const mm = String(minutes % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

// ─── Slot generation ──────────────────────────────────────────────────────

export interface GenerateSlotsOptions {
  now: Date
  horizonDays?: number
  leadTimeMinutes?: number
}

export function generateViewingSlots(
  payload: AvailabilityPayload,
  options: GenerateSlotsOptions,
): ViewingSlot[] {
  const horizonDays = options.horizonDays ?? VIEWING_HORIZON_DAYS
  const leadMs = (options.leadTimeMinutes ?? VIEWING_LEAD_TIME_MINUTES) * 60_000
  const earliest = options.now.getTime() + leadMs
  const today = bucharestDateOf(options.now)
  const agentsById = new Map(payload.agents.map((agent) => [agent.id, agent]))
  const busyByAgent = new Map<string, Array<{ start: number; end: number }>>()
  for (const range of payload.busy) {
    const start = Date.parse(range.startAt)
    const end = Date.parse(range.endAt)
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue
    const list = busyByAgent.get(range.agentId) ?? []
    list.push({ start, end })
    busyByAgent.set(range.agentId, list)
  }

  const slots: ViewingSlot[] = []
  const seen = new Set<string>()

  const emitWindow = (
    agentId: string,
    date: string,
    startTime: string,
    endTime: string,
    slotMinutes: number,
    bufferMinutes: number,
  ) => {
    const agent = agentsById.get(agentId)
    if (!agent) return
    const startMin = minutesOf(startTime)
    const endMin = minutesOf(endTime)
    if (startMin === null || endMin === null || endMin <= startMin) return
    if (!Number.isInteger(slotMinutes) || slotMinutes < 15 || slotMinutes > 240) return
    const buffer = Number.isInteger(bufferMinutes) && bufferMinutes >= 0 && bufferMinutes <= 120
      ? bufferMinutes
      : 0
    for (let cursor = startMin; cursor + slotMinutes <= endMin; cursor += slotMinutes + buffer) {
      const slotStartTime = timeOf(cursor)
      const slotEndTime = timeOf(cursor + slotMinutes)
      const startInstant = bucharestWallToInstant(date, slotStartTime)
      const endInstant = bucharestWallToInstant(date, slotEndTime)
      if (!startInstant || !endInstant) continue
      if (startInstant.getTime() < earliest) continue
      const busy = busyByAgent.get(agentId) ?? []
      // The buffer is a minimum gap around existing appointments too,
      // not just grid spacing: a slot ending exactly when a booked
      // viewing starts (or starting when one ends) is not offered
      // when the agent declared a buffer. Phase 35.
      const bufferMs = buffer * 60_000
      const conflicts = busy.some(
        (range) => startInstant.getTime() - bufferMs < range.end
          && range.start < endInstant.getTime() + bufferMs,
      )
      if (conflicts) continue
      const id = `${agentId}:${startInstant.toISOString()}`
      if (seen.has(id)) continue
      seen.add(id)
      slots.push({
        id,
        agentId,
        agentName: agent.name,
        date,
        startTime: slotStartTime,
        endTime: slotEndTime,
        startAt: startInstant.toISOString(),
        endAt: endInstant.toISOString(),
      })
    }
  }

  // Recurring rules expand inside the horizon only; a one-off
  // exception for the same agent+date overrides the recurring rule
  // that day (Phase 35).
  const oneOffKeys = new Set(
    payload.exceptions.map((exception) => `${exception.agentId}|${exception.date}`),
  )
  const exceptions: AvailabilityException[] = [
    ...payload.exceptions,
    ...expandRecurringExceptions(
      payload.recurringExceptions ?? [], today, addDays(today, horizonDays),
    ).filter((exception) => !oneOffKeys.has(`${exception.agentId}|${exception.date}`)),
  ]

  for (let offset = 0; offset <= horizonDays; offset += 1) {
    const date = addDays(today, offset)
    const weekday = isoWeekday(date)
    const offAgents = new Set(
      exceptions
        .filter((exception) => exception.date === date && exception.isOff)
        .map((exception) => exception.agentId),
    )
    for (const window of payload.windows) {
      if (window.weekday !== weekday || offAgents.has(window.agentId)) continue
      emitWindow(window.agentId, date, window.startTime, window.endTime, window.slotMinutes, window.bufferMinutes)
    }
    for (const exception of exceptions) {
      if (exception.date !== date || exception.isOff) continue
      // A day off wins over an extra window the same day.
      if (offAgents.has(exception.agentId)) continue
      if (!exception.startTime || !exception.endTime) continue
      emitWindow(
        exception.agentId, date, exception.startTime, exception.endTime,
        exception.slotMinutes, exception.bufferMinutes,
      )
    }
  }

  return slots.sort((left, right) => {
    const byStart = left.startAt.localeCompare(right.startAt)
    if (byStart !== 0) return byStart
    // The listing's responsible agent wins ties, then name for stability.
    const leftPreferred = payload.preferredAgentId === left.agentId ? 0 : 1
    const rightPreferred = payload.preferredAgentId === right.agentId ? 0 : 1
    if (leftPreferred !== rightPreferred) return leftPreferred - rightPreferred
    return left.agentName.localeCompare(right.agentName, 'ro')
  })
}

/** Earliest slot per distinct start time, for the quick-pick row. */
export function recommendedViewingSlots(slots: readonly ViewingSlot[], limit = 6): ViewingSlot[] {
  const seenStarts = new Set<string>()
  const result: ViewingSlot[] = []
  for (const slot of slots) {
    if (seenStarts.has(slot.startAt)) continue
    seenStarts.add(slot.startAt)
    result.push(slot)
    if (result.length >= limit) break
  }
  return result
}

// ─── Request mode (no declared availability) ─────────────────────────────

export const PREFERRED_DAY_PARTS = [
  { value: 'dimineata', label: 'Dimineață (9–12)', startTime: '09:00', endTime: '12:00' },
  { value: 'pranz', label: 'Prânz (12–15)', startTime: '12:00', endTime: '15:00' },
  { value: 'dupa-amiaza', label: 'După-amiază (15–18)', startTime: '15:00', endTime: '18:00' },
  { value: 'seara', label: 'Seară (18–20)', startTime: '18:00', endTime: '20:00' },
] as const

export type PreferredDayPart = (typeof PREFERRED_DAY_PARTS)[number]['value']

export function preferredDayPart(value: string) {
  return PREFERRED_DAY_PARTS.find((part) => part.value === value) ?? null
}

/**
 * A request-mode preference is a future Bucharest date within the
 * horizon. It is a preference, never a promised slot.
 */
export function isValidPreferredDate(date: string, now: Date): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const today = bucharestDateOf(now)
  return date > today && date <= addDays(today, VIEWING_HORIZON_DAYS)
}

export function isAvailabilityMissingError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  const message = error.message ?? ''
  return error.code === 'PGRST202'
    || error.code === '42P01'
    || /viewing_availability|agent_availability|agent_calendar_feed/.test(message)
    && /does not exist|not find|schema cache/i.test(message)
}
