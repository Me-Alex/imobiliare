/**
 * Accessibility round 2 pure helpers (Phase 28).
 *
 * Three concerns, kept DOM-free so they are unit-testable:
 * 1. Form error summaries: one ordered, labelled list of field errors
 *    that a summary region can render and move focus to, instead of
 *    relying on per-field messages (or native validity bubbles) alone.
 * 2. Reduced-data resolution: an explicit manual choice always wins;
 *    otherwise the browser's Save-Data signal is respected. We never
 *    claim savings we cannot measure — the mode only stops *this app*
 *    from requesting card photos and map tiles until asked.
 * 3. Keyboard map alternative: the same properties the map plots,
 *    as a filterable text list (zone filter, search, selection and
 *    radius-centre actions are wired by the component). Drawing a
 *    polygon stays pointer-only; the list is the honest equivalent
 *    for filtering/selection, not for freehand shapes.
 */
import { hasCoordinates } from './map-area'

// ─── Form error summary ─────────────────────────────────────────────

export interface FormErrorEntry {
  /** Stable field key (form field name or element id). */
  field: string
  /** Human label shown before the message, e.g. "Email". */
  label: string
  message: string
}

/**
 * Build summary entries in the order of `labels` (visual field order),
 * skipping fields without a non-empty message. Unknown fields present
 * in `errors` but absent from `labels` are appended with the field key
 * as label so no error is silently dropped from the summary.
 */
export function buildFormErrorSummary(
  errors: Readonly<Record<string, { message?: unknown } | string | undefined>>,
  labels: Readonly<Record<string, string>>,
): FormErrorEntry[] {
  const entries: FormErrorEntry[] = []
  const seen = new Set<string>()
  const push = (field: string, label: string) => {
    const raw = errors[field]
    const message = typeof raw === 'string' ? raw : raw?.message
    if (typeof message !== 'string' || message.trim() === '') return
    seen.add(field)
    entries.push({ field, label, message: message.trim() })
  }
  for (const [field, label] of Object.entries(labels)) push(field, label)
  for (const field of Object.keys(errors)) {
    if (!seen.has(field)) push(field, field)
  }
  return entries
}

// ─── Reduced data ───────────────────────────────────────────────────

export type ReducedDataSource = 'manual' | 'save-data' | 'default'

export interface ReducedDataState {
  enabled: boolean
  source: ReducedDataSource
}

/** Manual choice (true/false) overrides Save-Data; null = no choice. */
export function resolveReducedData(input: {
  manual: boolean | null
  saveData: boolean | undefined
}): ReducedDataState {
  if (input.manual !== null) return { enabled: input.manual, source: 'manual' }
  if (input.saveData === true) return { enabled: true, source: 'save-data' }
  return { enabled: false, source: 'default' }
}

/** Stored preference: '1' = on, '0' = off, anything else = no choice. */
export function parseReducedDataPreference(raw: string | null | undefined): boolean | null {
  if (raw === '1') return true
  if (raw === '0') return false
  return null
}

export function serializeReducedDataPreference(manual: boolean | null): string | null {
  if (manual === null) return null
  return manual ? '1' : '0'
}

// ─── Keyboard map alternative ───────────────────────────────────────

export interface MapListProperty {
  id: string
  slug: string
  title: string
  zone: string
  price: number
  currency: string
  isDemo?: boolean
  lat: number | null | undefined
  lng: number | null | undefined
}

export interface MapListEntry {
  id: string
  slug: string
  title: string
  zone: string
  price: number
  currency: string
  isDemo: boolean
  /** Real coordinates, or null — such listings are listed, never plotted. */
  coordinates: { lat: number; lng: number } | null
}

export interface MapListAlternative {
  /** Entries after zone/search filtering, capped at `limit`. */
  entries: MapListEntry[]
  /** Matches before the cap, so the UI can say "showing X of Y". */
  totalMatches: number
  /** Zone names present in the full set, with counts, A–Z. */
  zones: Array<{ zone: string; count: number }>
  withoutCoordinates: number
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function buildMapListAlternative(
  properties: readonly MapListProperty[],
  options: { zone?: string; query?: string; limit?: number } = {},
): MapListAlternative {
  const limit = Math.max(1, Math.floor(options.limit ?? 50))
  const zoneFilter = options.zone?.trim() ?? ''
  const query = normalizeText(options.query ?? '')

  const zoneCounts = new Map<string, number>()
  let withoutCoordinates = 0
  for (const property of properties) {
    const zone = property.zone?.trim() || 'Zonă nespecificată'
    zoneCounts.set(zone, (zoneCounts.get(zone) ?? 0) + 1)
    if (!hasCoordinates(property)) withoutCoordinates += 1
  }

  const matches = properties
    .filter((property) => {
      const zone = property.zone?.trim() || 'Zonă nespecificată'
      if (zoneFilter && zone !== zoneFilter) return false
      if (query && !normalizeText(`${property.title} ${zone}`).includes(query)) return false
      return true
    })
    .map((property): MapListEntry => ({
      id: property.id,
      slug: property.slug,
      title: property.title,
      zone: property.zone?.trim() || 'Zonă nespecificată',
      price: property.price,
      currency: property.currency,
      isDemo: Boolean(property.isDemo),
      coordinates: hasCoordinates(property) ? { lat: property.lat, lng: property.lng } : null,
    }))
    .sort((a, b) =>
      a.zone.localeCompare(b.zone, 'ro') || a.title.localeCompare(b.title, 'ro'),
    )

  return {
    entries: matches.slice(0, limit),
    totalMatches: matches.length,
    zones: [...zoneCounts.entries()]
      .map(([zone, count]) => ({ zone, count }))
      .sort((a, b) => a.zone.localeCompare(b.zone, 'ro')),
    withoutCoordinates,
  }
}
