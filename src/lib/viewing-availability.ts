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
      const conflicts = busy.some(
        (range) => startInstant.getTime() < range.end && range.start < endInstant.getTime(),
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

  for (let offset = 0; offset <= horizonDays; offset += 1) {
    const date = addDays(today, offset)
    const weekday = isoWeekday(date)
    const offAgents = new Set(
      payload.exceptions
        .filter((exception) => exception.date === date && exception.isOff)
        .map((exception) => exception.agentId),
    )
    for (const window of payload.windows) {
      if (window.weekday !== weekday || offAgents.has(window.agentId)) continue
      emitWindow(window.agentId, date, window.startTime, window.endTime, window.slotMinutes, window.bufferMinutes)
    }
    for (const exception of payload.exceptions) {
      if (exception.date !== date || exception.isOff) continue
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
    || /viewing_availability|agent_availability/.test(message)
    && /does not exist|not find|schema cache/i.test(message)
}
