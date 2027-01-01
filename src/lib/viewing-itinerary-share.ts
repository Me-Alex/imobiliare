import {
  recordedLocation,
  type ViewingDayPlan,
} from './viewing-day-planner'

/**
 * Tenant viewing itinerary share (Phase 114).
 *
 * Inventory: the day planner (Phase 24) could print and export .ics,
 * and shortlists/tenant profiles/document vault already had bearer
 * share links — but a tenant could not share their viewing day with a
 * partner/family member as a read-only page.
 *
 * Model: a snapshot, taken at creation from the tenant's own loaded
 * planner, stored server-side behind a hash-stored bearer token with
 * expiry and revoke (migration 20270101070000, own-only RLS, public
 * RPC returns the snapshot only while active and unexpired). Snapshot
 * rather than live join: the recipient sees exactly what the tenant
 * chose to share, labelled with the creation moment; later changes
 * or cancellations are NOT reflected and the page says so.
 *
 * Privacy by construction: `ItineraryStop` has no phone/email/notes/
 * client fields at all, so agent contact details cannot enter the
 * snapshot even if a caller holds them. The agent's recorded name is
 * included (already shown to the tenant; it is not contact data).
 * Address is the recorded property address the tenant already sees
 * for their own viewing; missing stays missing.
 */

export const ITINERARY_SHARE_PATH = '/itinerar-vizionari'
export const ITINERARY_TOKEN_PREFIX = 'hqs_itin_'
export const ITINERARY_TOKEN_BYTES = 32
export const ITINERARY_MAX_STOPS = 30
export const ITINERARY_EXPIRY_DAYS = [1, 7, 30] as const
export type ItineraryExpiryDays = (typeof ITINERARY_EXPIRY_DAYS)[number]

export const ITINERARY_HONESTY =
  'Itinerar partajat de client, doar pentru citire. Este o copie de la momentul creării: ' +
  'schimbările sau anulările ulterioare nu apar aici. Nu conține telefonul sau emailul agentului.'

export interface ItineraryStop {
  date: string
  startTime: string
  endTime: string
  propertyTitle: string
  /** Recorded address/zone/city, or null when not recorded. */
  location: string | null
  /** Recorded agent name only — never phone/email. */
  staffName: string | null
  status: 'confirmed' | 'pending'
}

export interface ItinerarySnapshot {
  stops: ItineraryStop[]
  createdAt: string
}

function clean(value: string | null | undefined, max: number): string | null {
  const trimmed = (value ?? '').replace(/\s+/g, ' ').trim()
  return trimmed ? trimmed.slice(0, max) : null
}

/**
 * The one door from planner to shareable snapshot. Extra fields on the
 * input rows (notes, contacts) have no field to land in.
 */
export function extractItinerarySnapshot(
  plan: ViewingDayPlan,
  options: { includePending?: boolean; now?: Date } = {},
): ItinerarySnapshot {
  const stops: ItineraryStop[] = []
  for (const day of plan.days) {
    const entries = options.includePending
      ? [...day.confirmed, ...day.pending].sort((a, b) => a.startMinutes - b.startMinutes)
      : day.confirmed
    for (const entry of entries) {
      if (entry.flags.includes('invalid-interval')) continue
      if (stops.length >= ITINERARY_MAX_STOPS) break
      stops.push({
        date: day.date,
        startTime: entry.input.startTime,
        endTime: entry.input.endTime,
        propertyTitle: clean(entry.input.propertyTitle, 200) ?? 'Proprietate',
        location: clean(recordedLocation(entry.input), 300),
        staffName: clean(entry.input.staffName, 120),
        status: entry.input.status === 'pending' ? 'pending' : 'confirmed',
      })
    }
  }
  return { stops, createdAt: (options.now ?? new Date()).toISOString() }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/** Validate a stored snapshot coming back from the RPC; drop bad stops. */
export function parseItinerarySnapshot(value: unknown): ItinerarySnapshot | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as { stops?: unknown; createdAt?: unknown }
  if (!Array.isArray(raw.stops)) return null
  const stops: ItineraryStop[] = []
  for (const item of raw.stops.slice(0, ITINERARY_MAX_STOPS)) {
    if (!item || typeof item !== 'object') continue
    const stop = item as Record<string, unknown>
    if (typeof stop.date !== 'string' || !DATE_RE.test(stop.date)) continue
    if (typeof stop.startTime !== 'string' || !TIME_RE.test(stop.startTime)) continue
    if (typeof stop.endTime !== 'string' || !TIME_RE.test(stop.endTime)) continue
    if (typeof stop.propertyTitle !== 'string' || !stop.propertyTitle.trim()) continue
    stops.push({
      date: stop.date,
      startTime: stop.startTime,
      endTime: stop.endTime,
      propertyTitle: stop.propertyTitle.slice(0, 200),
      location: typeof stop.location === 'string' ? clean(stop.location, 300) : null,
      staffName: typeof stop.staffName === 'string' ? clean(stop.staffName, 120) : null,
      status: stop.status === 'pending' ? 'pending' : 'confirmed',
    })
  }
  if (!stops.length) return null
  return {
    stops,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
  }
}

const TOKEN_PATTERN = /^hqs_itin_[A-Za-z0-9_-]{43}$/

export function isItineraryTokenFormat(token: string): boolean {
  return TOKEN_PATTERN.test(token)
}

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Randomness injectable for tests; default is WebCrypto. */
export function generateItineraryToken(
  randomBytes: (length: number) => Uint8Array = (length) =>
    crypto.getRandomValues(new Uint8Array(length)),
): string {
  const bytes = randomBytes(ITINERARY_TOKEN_BYTES)
  if (bytes.length !== ITINERARY_TOKEN_BYTES) {
    throw new Error('Itinerary share token needs exactly 32 random bytes.')
  }
  return ITINERARY_TOKEN_PREFIX + base64Url(bytes)
}

/** SHA-256 hex of the raw token — the only form ever stored. */
export async function hashItineraryToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function itinerarySharePath(token: string): string {
  return `${ITINERARY_SHARE_PATH}/${token}`
}

export function itineraryExpiryIso(days: ItineraryExpiryDays, now: Date = new Date()): string {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString()
}

export interface ItineraryShareRow {
  id: string
  createdAt: string
  expiresAt: string
  revokedAt: string | null
  stopCount: number
}

export function parseItineraryShareRow(row: unknown): ItineraryShareRow | null {
  if (!row || typeof row !== 'object') return null
  const r = row as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.expires_at !== 'string') return null
  const snapshot = parseItinerarySnapshot(r.snapshot)
  return {
    id: r.id,
    createdAt: typeof r.created_at === 'string' ? r.created_at : '',
    expiresAt: r.expires_at,
    revokedAt: typeof r.revoked_at === 'string' ? r.revoked_at : null,
    stopCount: snapshot?.stops.length ?? 0,
  }
}

export function itineraryShareState(
  row: ItineraryShareRow,
  now: Date = new Date(),
): 'active' | 'expired' | 'revoked' {
  if (row.revokedAt) return 'revoked'
  return Date.parse(row.expiresAt) > now.getTime() ? 'active' : 'expired'
}

/** Pre-migration grace: table/RPC absent → feature not yet activated. */
export function isItineraryShareMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  if (['42P01', 'PGRST205', 'PGRST204', '42883'].includes(String(record.code ?? ''))) return true
  return typeof record.message === 'string'
    && /viewing_itinerary_shares|shared_viewing_itinerary/.test(record.message)
    && /(does not exist|not find|schema cache)/i.test(record.message)
}
