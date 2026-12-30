/**
 * Phase 53: structured viewing feedback.
 *
 * On top of the existing overall rating / verbatim comment / proceed
 * decision (appointments.rating/feedback/would_proceed, Phase 3), a
 * client whose viewing is COMPLETED may optionally rate four dimensions
 * and pick tags from a fixed vocabulary. Free-text tags are refused:
 * only the vocabulary below can be stored, so aggregates never invent
 * themes over verbatim comments.
 *
 * Privacy, stated plainly: the owner/agent performance page shows
 * dimensions and tags only as aggregates, and only once at least
 * FEEDBACK_AGGREGATE_FLOOR responses exist for the listing (below that
 * the state is "insufficient", with n= shown). Verbatim comments keep
 * the pre-existing handling: shown exactly as recorded to the
 * owner/agent of that listing, without reviewer name or contact data.
 * This module never carries reviewer identity fields at all.
 */

export const FEEDBACK_AGGREGATE_FLOOR = 3
export const MAX_FEEDBACK_TAGS = 6

export const FEEDBACK_DIMENSIONS = [
  { key: 'condition', column: 'feedback_condition_rating', label: 'Starea locuinței' },
  { key: 'light', column: 'feedback_light_rating', label: 'Lumina naturală' },
  { key: 'layout', column: 'feedback_layout_rating', label: 'Compartimentarea' },
  { key: 'priceValue', column: 'feedback_price_rating', label: 'Prețul raportat la ce ai văzut' },
] as const

export type FeedbackDimensionKey = (typeof FEEDBACK_DIMENSIONS)[number]['key']

export const FEEDBACK_TAGS = [
  { key: 'luminos', label: 'Luminos' },
  { key: 'linistit', label: 'Liniștit' },
  { key: 'zgomotos', label: 'Zgomotos' },
  { key: 'spatios', label: 'Spațios' },
  { key: 'inghesuit', label: 'Înghesuit' },
  { key: 'renovare-necesara', label: 'Necesită renovare' },
  { key: 'pret-corect', label: 'Preț corect' },
  { key: 'pret-mare', label: 'Preț mare' },
  { key: 'zona-buna', label: 'Zonă bună' },
  { key: 'parcare-dificila', label: 'Parcare dificilă' },
] as const

export type FeedbackTagKey = (typeof FEEDBACK_TAGS)[number]['key']

const TAG_KEYS = new Set<string>(FEEDBACK_TAGS.map((tag) => tag.key))

export function feedbackTagLabel(key: string): string {
  return FEEDBACK_TAGS.find((tag) => tag.key === key)?.label ?? key
}

export interface StructuredViewingFeedback {
  dimensions: Partial<Record<FeedbackDimensionKey, number>>
  tags: FeedbackTagKey[]
}

export const EMPTY_STRUCTURED_FEEDBACK: StructuredViewingFeedback = { dimensions: {}, tags: [] }

function validRating(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5
    ? value
    : null
}

/**
 * Validates client input. Returns the normalized value, or throws with
 * a Romanian message — unknown tags and invalid dimension ratings are
 * refused, never silently dropped or truncated.
 */
export function validateStructuredFeedback(input: {
  dimensions?: Partial<Record<FeedbackDimensionKey, number | null | undefined>>
  tags?: readonly string[]
}): StructuredViewingFeedback {
  const dimensions: Partial<Record<FeedbackDimensionKey, number>> = {}
  for (const dimension of FEEDBACK_DIMENSIONS) {
    const value = input.dimensions?.[dimension.key]
    if (value === null || value === undefined) continue
    const rating = validRating(value)
    if (rating === null) {
      throw new Error(`Evaluarea pentru „${dimension.label}” trebuie să fie între 1 și 5.`)
    }
    dimensions[dimension.key] = rating
  }
  const tags: FeedbackTagKey[] = []
  for (const tag of input.tags ?? []) {
    if (!TAG_KEYS.has(tag)) throw new Error('Una dintre etichetele alese nu este validă.')
    if (!tags.includes(tag as FeedbackTagKey)) tags.push(tag as FeedbackTagKey)
  }
  if (tags.length > MAX_FEEDBACK_TAGS) {
    throw new Error(`Poți alege cel mult ${MAX_FEEDBACK_TAGS} etichete.`)
  }
  return { dimensions, tags }
}

export function hasStructuredFeedback(value: StructuredViewingFeedback): boolean {
  return value.tags.length > 0 || Object.keys(value.dimensions).length > 0
}

/** Column payload for the appointments update (nulls clear a dimension). */
export function structuredFeedbackColumns(
  value: StructuredViewingFeedback,
): Record<string, number | string[] | null> {
  const columns: Record<string, number | string[] | null> = {}
  for (const dimension of FEEDBACK_DIMENSIONS) {
    columns[dimension.column] = value.dimensions[dimension.key] ?? null
  }
  columns.feedback_tags = [...value.tags]
  return columns
}

export const STRUCTURED_FEEDBACK_COLUMNS = [
  ...FEEDBACK_DIMENSIONS.map((dimension) => dimension.column),
  'feedback_tags',
] as const

/** Explicit row shape read from appointments; no identity fields. */
export interface ViewingFeedbackRow {
  property_id?: string | null
  status?: string | null
  rating?: number | null
  feedback?: string | null
  would_proceed?: boolean | null
  start_at?: string | null
  requested_at?: string | null
  feedback_condition_rating?: number | null
  feedback_light_rating?: number | null
  feedback_layout_rating?: number | null
  feedback_price_rating?: number | null
  feedback_tags?: string[] | null
}

/** Reads structured feedback off a stored row; invalid values are ignored. */
export function structuredFeedbackFromRow(row: ViewingFeedbackRow): StructuredViewingFeedback {
  const dimensions: Partial<Record<FeedbackDimensionKey, number>> = {}
  for (const dimension of FEEDBACK_DIMENSIONS) {
    const rating = validRating(row[dimension.column])
    if (rating !== null) dimensions[dimension.key] = rating
  }
  const tags: FeedbackTagKey[] = []
  for (const tag of row.feedback_tags ?? []) {
    if (TAG_KEYS.has(tag) && !tags.includes(tag as FeedbackTagKey)) {
      tags.push(tag as FeedbackTagKey)
    }
  }
  return { dimensions, tags: tags.slice(0, MAX_FEEDBACK_TAGS) }
}

export function isCompletedViewingStatus(status: string | null | undefined): boolean {
  const normalized = String(status ?? '').toUpperCase()
  return normalized === 'COMPLETED' || normalized === 'DONE'
}

function rowHasFeedback(row: ViewingFeedbackRow): boolean {
  return (
    validRating(row.rating) !== null ||
    (typeof row.feedback === 'string' && row.feedback.trim().length > 0) ||
    typeof row.would_proceed === 'boolean' ||
    hasStructuredFeedback(structuredFeedbackFromRow(row))
  )
}

export interface DimensionAggregate {
  key: FeedbackDimensionKey
  label: string
  /** Responses that rated this dimension. */
  n: number
  /** Mean, only at or above the floor; otherwise null (insufficient). */
  average: number | null
}

export interface TagAggregate {
  key: FeedbackTagKey
  label: string
  count: number
  /** Share of all responses, 0–1. */
  share: number
}

export interface ListingFeedbackAggregate {
  propertyId: string | null
  /** Completed viewings carrying any feedback. */
  responses: number
  ratedCount: number
  averageRating: number | null
  wouldProceed: number
  wouldNotProceed: number
  undecided: number
  /** True when responses >= floor: dimension/tag aggregates are shown. */
  sufficient: boolean
  dimensions: DimensionAggregate[]
  /** Empty below the floor, even if tags were recorded. */
  tags: TagAggregate[]
  /** Verbatim comments, newest first — pre-existing owner handling. */
  comments: { text: string; at: string | null; rating: number | null }[]
}

/**
 * Aggregates feedback for one listing. Only completed viewings count —
 * feedback recorded against any other status (legacy rows, staff edits)
 * is excluded, never presented as a post-viewing response.
 */
export function aggregateListingFeedback(
  rows: readonly ViewingFeedbackRow[],
  propertyId: string | null = null,
): ListingFeedbackAggregate {
  const responses = rows.filter(
    (row) => isCompletedViewingStatus(row.status) && rowHasFeedback(row),
  )
  const sufficient = responses.length >= FEEDBACK_AGGREGATE_FLOOR
  const rated = responses
    .map((row) => validRating(row.rating))
    .filter((rating): rating is number => rating !== null)

  const dimensions = FEEDBACK_DIMENSIONS.map((dimension) => {
    const values = responses
      .map((row) => validRating(row[dimension.column]))
      .filter((rating): rating is number => rating !== null)
    return {
      key: dimension.key,
      label: dimension.label,
      n: values.length,
      average:
        sufficient && values.length >= FEEDBACK_AGGREGATE_FLOOR
          ? values.reduce((sum, value) => sum + value, 0) / values.length
          : null,
    }
  })

  const tagCounts = new Map<FeedbackTagKey, number>()
  if (sufficient) {
    for (const row of responses) {
      for (const tag of structuredFeedbackFromRow(row).tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
      }
    }
  }
  const tags = [...tagCounts.entries()]
    .map(([key, count]) => ({
      key,
      label: feedbackTagLabel(key),
      count,
      share: responses.length ? count / responses.length : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ro'))

  const comments = responses
    .filter((row) => typeof row.feedback === 'string' && row.feedback.trim().length > 0)
    .map((row) => ({
      text: String(row.feedback).trim(),
      at: row.start_at ?? row.requested_at ?? null,
      rating: validRating(row.rating),
    }))
    .sort((a, b) => (Date.parse(b.at ?? '') || 0) - (Date.parse(a.at ?? '') || 0))

  return {
    propertyId,
    responses: responses.length,
    ratedCount: rated.length,
    averageRating: rated.length
      ? rated.reduce((sum, value) => sum + value, 0) / rated.length
      : null,
    wouldProceed: responses.filter((row) => row.would_proceed === true).length,
    wouldNotProceed: responses.filter((row) => row.would_proceed === false).length,
    undecided: responses.filter((row) => typeof row.would_proceed !== 'boolean').length,
    sufficient,
    dimensions,
    tags,
    comments,
  }
}

/**
 * Per-listing aggregates for an owner/agent portfolio. Listings in
 * `excludedPropertyIds` (suspected demo) are omitted entirely — the
 * caller labels them as excluded instead of showing their numbers.
 */
export function aggregateFeedbackByListing(
  rows: readonly ViewingFeedbackRow[],
  excludedPropertyIds: ReadonlySet<string> = new Set(),
): ListingFeedbackAggregate[] {
  const byProperty = new Map<string, ViewingFeedbackRow[]>()
  for (const row of rows) {
    if (!row.property_id || excludedPropertyIds.has(row.property_id)) continue
    const list = byProperty.get(row.property_id) ?? []
    list.push(row)
    byProperty.set(row.property_id, list)
  }
  return [...byProperty.entries()]
    .map(([propertyId, list]) => aggregateListingFeedback(list, propertyId))
    .sort((a, b) => b.responses - a.responses)
}

/** True when an error means the Phase 53 columns are not applied yet. */
export function isStructuredFeedbackMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  const code = typeof record.code === 'string' ? record.code : ''
  const message = typeof record.message === 'string' ? record.message.toLowerCase() : ''
  const mentionsColumn = STRUCTURED_FEEDBACK_COLUMNS.some((column) =>
    message.includes(column),
  )
  if (!mentionsColumn) return false
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    message.includes('does not exist') ||
    message.includes('could not find') ||
    message.includes('schema cache')
  )
}
