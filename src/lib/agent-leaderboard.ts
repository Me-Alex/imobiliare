import { isValidAgentSlug, MIN_RESPONSE_SAMPLE } from '@/lib/public-agents'

/**
 * Agent leaderboard (Phase 56) — pure logic.
 *
 * Honesty rules, enforced here as well as in the SQL RPC
 * (20261230130000_agent_leaderboard.sql), so a future RPC change
 * cannot quietly weaken them:
 * - Only agents who opted in to a public profile (Phase 10) appear.
 *   The RPC filters on opt-in; this module additionally drops any row
 *   without a valid public slug and never reads email/phone fields.
 * - There is NO composite score and no overall "best agent". Each
 *   metric is ranked separately, with its formula stated in plain
 *   Romanian next to the ranking.
 * - Every metric has a sample floor (n=). Below the floor an agent is
 *   shown unranked with an explicit insufficient-data state — never
 *   ranked on a tiny sample, and the value itself is hidden where
 *   showing it would imply a precision the sample does not support
 *   (review average, response median).
 * - A ranking needs at least two agents at or above the floor;
 *   a "leaderboard" of one is not a ranking and is not shown as one.
 * - Ties share a rank (competition ranking: 1, 2, 2, 4); display
 *   order inside a tie is alphabetical, never a hidden tiebreaker.
 * - Demo data never enters: the RPC counts only real published
 *   listings, approved reviews from completed viewings, recorded
 *   first responses and completed viewings with confirmed attendance.
 */

/** Approved reviews needed before an agent is ranked by average. */
export const MIN_REVIEWS_FOR_RANKING = 5
/** Completed viewings needed before an agent is ranked by count. */
export const MIN_COMPLETED_VIEWINGS_FOR_RANKING = 5
/** Published listings needed before an agent is ranked by portfolio. */
export const MIN_LISTINGS_FOR_RANKING = 3
/** Agents at/above a floor needed before that metric is ranked at all. */
export const MIN_AGENTS_FOR_RANKING = 2

export interface LeaderboardAgent {
  id: string
  slug: string
  name: string
  role: 'AGENT' | 'ADMIN'
  companyName: string | null
  /** Currently published listings assigned to the agent (real rows). */
  publishedListings: number
  /** Approved reviews from completed viewings; always stated. */
  reviewCount: number
  /** Null below MIN_REVIEWS_FOR_RANKING, even if a row carried one. */
  reviewAverage: number | null
  /** Null below MIN_RESPONSE_SAMPLE; sample hidden with it. */
  responseMedianMinutes: number | null
  responseSample: number | null
  /** Completed viewings with recorded check-in and completion. */
  completedViewings: number
}

/** Explicit row shape from public_agent_leaderboard(); no inferred types. */
export interface LeaderboardAgentRow {
  id: unknown
  slug: unknown
  name: unknown
  role: unknown
  company_name?: unknown
  published_listings?: unknown
  review_count?: unknown
  review_average?: unknown
  response_median_minutes?: unknown
  response_sample?: unknown
  completed_viewings?: unknown
  // Deliberately never read, dropped if a future RPC ever carried them:
  email?: unknown
  phone?: unknown
}

function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function countOrZero(value: unknown): number {
  const parsed = typeof value === 'string' ? Number(value) : value
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : 0
}

function numberOrNull(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number(value) : value
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed >= 0
    ? parsed
    : null
}

export function normalizeLeaderboardAgent(
  row: LeaderboardAgentRow,
): LeaderboardAgent | null {
  const id = textOrNull(row.id)
  const slug = textOrNull(row.slug)
  const name = textOrNull(row.name)
  const role = row.role === 'AGENT' || row.role === 'ADMIN' ? row.role : null
  if (!id || !slug || !name || !role || !isValidAgentSlug(slug)) return null
  const reviewCount = countOrZero(row.review_count)
  const rawAverage = numberOrNull(row.review_average)
  const responseSample = numberOrNull(row.response_sample)
  const responseMedian = numberOrNull(row.response_median_minutes)
  const enoughResponses =
    responseSample !== null &&
    responseSample >= MIN_RESPONSE_SAMPLE &&
    responseMedian !== null
  return {
    id,
    slug,
    name,
    role,
    companyName: textOrNull(row.company_name),
    publishedListings: countOrZero(row.published_listings),
    reviewCount,
    reviewAverage:
      reviewCount >= MIN_REVIEWS_FOR_RANKING &&
      rawAverage !== null &&
      rawAverage >= 1 &&
      rawAverage <= 5
        ? Math.round(rawAverage * 10) / 10
        : null,
    responseMedianMinutes: enoughResponses ? responseMedian : null,
    responseSample: enoughResponses ? Math.floor(responseSample) : null,
    completedViewings: countOrZero(row.completed_viewings),
  }
}

export function normalizeLeaderboardAgents(rows: unknown): LeaderboardAgent[] {
  if (!Array.isArray(rows)) return []
  const agents: LeaderboardAgent[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const agent = normalizeLeaderboardAgent(row as LeaderboardAgentRow)
    if (!agent || seen.has(agent.slug)) continue
    seen.add(agent.slug)
    agents.push(agent)
  }
  return agents.sort((a, b) => a.name.localeCompare(b.name, 'ro-RO'))
}

export type LeaderboardMetricId =
  | 'reviews'
  | 'response'
  | 'completedViewings'
  | 'publishedListings'

export interface LeaderboardMetric {
  id: LeaderboardMetricId
  title: string
  /** Plain-language formula, shown next to the ranking. */
  methodology: string
  /** Sample floor for ranking; stated in the UI. */
  floor: number
  /** What the n= counts, for the insufficient-data copy. */
  sampleNoun: string
}

export const LEADERBOARD_METRICS: readonly LeaderboardMetric[] = [
  {
    id: 'reviews',
    title: 'Media recenziilor verificate',
    methodology:
      'Media notelor din recenziile aprobate la moderare, scrise numai de ' +
      'clienți după o vizionare finalizată cu prezența confirmată. ' +
      `Clasarea cere cel puțin ${MIN_REVIEWS_FOR_RANKING} recenzii aprobate; ` +
      'sub acest prag media nu este afișată și agentul nu este clasat.',
    floor: MIN_REVIEWS_FOR_RANKING,
    sampleNoun: 'recenzii aprobate',
  },
  {
    id: 'response',
    title: 'Timpul median de prim răspuns',
    methodology:
      'Mediana timpului dintre solicitarea unui client și primul răspuns ' +
      'înregistrat al agentului; mai mic înseamnă mai rapid. ' +
      `Clasarea cere cel puțin ${MIN_RESPONSE_SAMPLE} solicitări cu răspuns ` +
      'înregistrat; sub acest prag nici mediana, nici mărimea eșantionului ' +
      'nu sunt afișate.',
    floor: MIN_RESPONSE_SAMPLE,
    sampleNoun: 'solicitări cu răspuns înregistrat',
  },
  {
    id: 'completedViewings',
    title: 'Vizionări finalizate',
    methodology:
      'Numărul vizionărilor finalizate cu prezența confirmată și finalizarea ' +
      'înregistrată, atribuite agentului înregistrat al vizionării. ' +
      `Clasarea cere cel puțin ${MIN_COMPLETED_VIEWINGS_FOR_RANKING} astfel de vizionări.`,
    floor: MIN_COMPLETED_VIEWINGS_FOR_RANKING,
    sampleNoun: 'vizionări finalizate',
  },
  {
    id: 'publishedListings',
    title: 'Anunțuri publicate acum',
    methodology:
      'Numărul anunțurilor publicate în acest moment și atribuite agentului. ' +
      'Este mărimea portofoliului curent, nu un indicator de vânzări sau de ' +
      `calitate. Clasarea cere cel puțin ${MIN_LISTINGS_FOR_RANKING} anunțuri publicate.`,
    floor: MIN_LISTINGS_FOR_RANKING,
    sampleNoun: 'anunțuri publicate',
  },
]

interface MetricValue {
  /** Sortable value; null when the agent is below the floor. */
  value: number | null
  /** Sample behind the value; null when it must stay hidden. */
  sample: number | null
  /** Sample shown in the unranked state; null when hidden. */
  knownSample: number | null
  ascending: boolean
}

function metricValue(agent: LeaderboardAgent, metric: LeaderboardMetricId): MetricValue {
  switch (metric) {
    case 'reviews':
      return {
        value: agent.reviewAverage,
        sample: agent.reviewCount,
        knownSample: agent.reviewCount,
        ascending: false,
      }
    case 'response':
      return {
        value: agent.responseMedianMinutes,
        sample: agent.responseSample,
        // Below the floor the sample size itself stays private,
        // matching the public-profile model (Phase 10).
        knownSample: agent.responseSample,
        ascending: true,
      }
    case 'completedViewings':
      return {
        value:
          agent.completedViewings >= MIN_COMPLETED_VIEWINGS_FOR_RANKING
            ? agent.completedViewings
            : null,
        sample: agent.completedViewings,
        knownSample: agent.completedViewings,
        ascending: false,
      }
    case 'publishedListings':
      return {
        value:
          agent.publishedListings >= MIN_LISTINGS_FOR_RANKING
            ? agent.publishedListings
            : null,
        sample: agent.publishedListings,
        knownSample: agent.publishedListings,
        ascending: false,
      }
  }
}

export interface RankedAgent {
  agent: LeaderboardAgent
  /** Competition rank; ties share it. */
  rank: number
  value: number
  sample: number
  valueLabel: string
}

export interface UnrankedAgent {
  agent: LeaderboardAgent
  /** Known sample below the floor; null when it must stay hidden. */
  knownSample: number | null
  reasonLabel: string
}

export interface MetricRanking {
  metric: LeaderboardMetric
  /** False when fewer than MIN_AGENTS_FOR_RANKING agents meet the floor. */
  ranked: RankedAgent[]
  unranked: UnrankedAgent[]
  /** True only when `ranked` is a real ranking (≥2 eligible agents). */
  isRanking: boolean
}

export function formatMetricValue(metric: LeaderboardMetricId, value: number): string {
  switch (metric) {
    case 'reviews':
      return `${value.toLocaleString('ro-RO', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })} din 5`
    case 'response': {
      const minutes = Math.round(value)
      return minutes < 60
        ? `${minutes} min`
        : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
    }
    case 'completedViewings':
    case 'publishedListings':
      return `${Math.round(value)}`
  }
}

export function rankByMetric(
  agents: readonly LeaderboardAgent[],
  metric: LeaderboardMetric,
): MetricRanking {
  const eligible: { agent: LeaderboardAgent; value: number; sample: number }[] = []
  const unranked: UnrankedAgent[] = []
  for (const agent of agents) {
    const { value, sample, knownSample } = metricValue(agent, metric.id)
    if (value !== null && sample !== null && sample >= metric.floor) {
      eligible.push({ agent, value, sample })
    } else {
      unranked.push({
        agent,
        knownSample,
        reasonLabel:
          knownSample !== null
            ? `Date insuficiente pentru clasare (n=${knownSample} ${metric.sampleNoun}; pragul este ${metric.floor}).`
            : `Date insuficiente pentru clasare (sub pragul de ${metric.floor} ${metric.sampleNoun}).`,
      })
    }
  }
  const ascending = metric.id === 'response'
  eligible.sort((a, b) => {
    const byValue = ascending ? a.value - b.value : b.value - a.value
    return byValue !== 0
      ? byValue
      : a.agent.name.localeCompare(b.agent.name, 'ro-RO')
  })
  unranked.sort((a, b) => a.agent.name.localeCompare(b.agent.name, 'ro-RO'))

  const isRanking = eligible.length >= MIN_AGENTS_FOR_RANKING
  const ranked: RankedAgent[] = []
  if (isRanking) {
    let previousValue: number | null = null
    let previousRank = 0
    eligible.forEach((entry, index) => {
      const rank = previousValue !== null && entry.value === previousValue
        ? previousRank
        : index + 1
      previousValue = entry.value
      previousRank = rank
      ranked.push({
        agent: entry.agent,
        rank,
        value: entry.value,
        sample: entry.sample,
        valueLabel: formatMetricValue(metric.id, entry.value),
      })
    })
  } else {
    // Eligible but alone (or nobody eligible): no rank is invented.
    // The agent joins the unranked list with the real reason.
    for (const entry of eligible) {
      unranked.push({
        agent: entry.agent,
        knownSample: entry.sample,
        reasonLabel:
          `Îndeplinește pragul (n=${entry.sample} ${metric.sampleNoun}), ` +
          `dar clasarea cere cel puțin ${MIN_AGENTS_FOR_RANKING} agenți peste prag.`,
      })
    }
    unranked.sort((a, b) => a.agent.name.localeCompare(b.agent.name, 'ro-RO'))
  }
  return { metric, ranked, unranked, isRanking }
}

export function buildLeaderboard(
  agents: readonly LeaderboardAgent[],
): MetricRanking[] {
  return LEADERBOARD_METRICS.map((metric) => rankByMetric(agents, metric))
}

/** RPC absent (migration not applied) vs a real failure. */
export function isLeaderboardMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  const message = typeof record.message === 'string' ? record.message : ''
  return (
    record.code === 'PGRST202' ||
    record.code === '42883' ||
    /public_agent_leaderboard/.test(message)
  )
}
