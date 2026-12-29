import { median, MIN_MEDIAN_SAMPLE, normalizeZoneName, transactionKind } from '@/lib/zone-evidence'
import type { Property } from '@/lib/types'

/**
 * Public agent profiles (Phase 10 slice 1) — pure logic.
 *
 * Privacy model: opt-in only (migration 20261229050000, default false),
 * active AGENT/ADMIN only, and the public RPC never returns email or
 * phone. This module additionally drops any such field if a row ever
 * carried one, so a future RPC change cannot leak contact data into
 * the page by accident.
 *
 * Statistics are computed from the agent's published non-demo listings
 * with the same rules as zone evidence: sale and rent never mixed,
 * EUR only for medians, medians hidden below MIN_MEDIAN_SAMPLE with
 * the sample size always stated.
 */

export interface PublicAgent {
  id: string
  slug: string
  name: string
  role: 'AGENT' | 'ADMIN'
  avatarUrl: string | null
  bio: string | null
  companyName: string | null
  licenseNumber: string | null
  /** Median first-response minutes; null below the privacy sample floor. */
  responseMedianMinutes: number | null
  /** Sample behind the median; null whenever the median is hidden. */
  responseSample: number | null
}

/** Explicit row shape from public_agent_profiles(); no inferred types. */
export interface PublicAgentRow {
  id: unknown
  slug: unknown
  name: unknown
  role: unknown
  avatar_url?: unknown
  bio?: unknown
  company_name?: unknown
  license_number?: unknown
  response_median_minutes?: unknown
  response_sample?: unknown
}

export const MIN_RESPONSE_SAMPLE = 5

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function isValidAgentSlug(value: string): boolean {
  return value.length >= 3 && value.length <= 80 && SLUG_PATTERN.test(value)
}

/**
 * Slug proposed when an agent opts in: diacritics-stripped name plus a
 * short id suffix, so two agents with the same name do not collide.
 * The DB unique index is the arbiter; a collision surfaces as an error
 * in the profile UI, never a silent rename.
 */
export function proposeAgentSlug(name: string, id: string): string {
  const base = normalizeZoneName(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  const suffix = id.replace(/[^a-z0-9]/gi, '').slice(0, 6).toLowerCase()
  const slug = base ? `${base}-${suffix}` : `agent-${suffix}`
  return slug.length >= 3 ? slug : `agent-${suffix || 'hqs'}`
}

function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function numberOrNull(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number(value) : value
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

export function normalizePublicAgent(row: PublicAgentRow): PublicAgent | null {
  const id = textOrNull(row.id)
  const slug = textOrNull(row.slug)
  const name = textOrNull(row.name)
  const role = row.role === 'AGENT' || row.role === 'ADMIN' ? row.role : null
  if (!id || !slug || !name || !role || !isValidAgentSlug(slug)) return null
  const sample = numberOrNull(row.response_sample)
  const medianMinutes = numberOrNull(row.response_median_minutes)
  const enoughSample = sample !== null && sample >= MIN_RESPONSE_SAMPLE && medianMinutes !== null
  return {
    id,
    slug,
    name,
    role,
    avatarUrl: textOrNull(row.avatar_url),
    bio: textOrNull(row.bio),
    companyName: textOrNull(row.company_name),
    licenseNumber: textOrNull(row.license_number),
    responseMedianMinutes: enoughSample ? medianMinutes : null,
    responseSample: enoughSample ? Math.floor(sample) : null,
  }
}

export function normalizePublicAgents(rows: unknown): PublicAgent[] {
  if (!Array.isArray(rows)) return []
  const agents: PublicAgent[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const agent = normalizePublicAgent(row as PublicAgentRow)
    if (!agent || seen.has(agent.slug)) continue
    seen.add(agent.slug)
    agents.push(agent)
  }
  return agents.sort((a, b) => a.name.localeCompare(b.name, 'ro-RO'))
}

/** RPC absent (migration not applied) vs a real failure. */
export function isPublicAgentsMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  const message = typeof record.message === 'string' ? record.message : ''
  return (
    record.code === 'PGRST202' ||
    record.code === '42883' ||
    /public_agent_profiles/.test(message)
  )
}

export interface AgentStats {
  /** Published non-demo listings assigned to the agent. */
  listingCount: number
  saleCount: number
  rentCount: number
  /** EUR sale listings behind the sale medians. */
  saleSample: number
  medianSalePrice: number | null
  medianPricePerSqm: number | null
  rentSample: number
  medianRent: number | null
  zones: { label: string; count: number }[]
}

export function agentListings(properties: Property[], agentId: string): Property[] {
  return properties.filter(
    (p) => !p.isDemo && p.status === 'PUBLISHED' && p.agentId === agentId,
  )
}

export function computeAgentStats(properties: Property[], agentId: string): AgentStats {
  const listings = agentListings(properties, agentId)
  const sale = listings.filter((p) => transactionKind(p.transaction) === 'sale')
  const rent = listings.filter((p) => transactionKind(p.transaction) === 'rent')
  const saleSampleListings = sale.filter((p) => p.currency === 'EUR' && p.price > 0)
  const perSqm = saleSampleListings
    .filter((p) => p.areaSqm > 0)
    .map((p) => p.price / p.areaSqm)
  const rents = rent
    .filter((p) => p.currency === 'EUR' && p.price > 0)
    .map((p) => p.price)
  const zoneCounts = new Map<string, number>()
  for (const listing of listings) {
    const zone = listing.zone?.trim()
    if (zone) zoneCounts.set(zone, (zoneCounts.get(zone) ?? 0) + 1)
  }
  return {
    listingCount: listings.length,
    saleCount: sale.length,
    rentCount: rent.length,
    saleSample: saleSampleListings.length,
    medianSalePrice:
      saleSampleListings.length >= MIN_MEDIAN_SAMPLE
        ? median(saleSampleListings.map((p) => p.price))
        : null,
    medianPricePerSqm: perSqm.length >= MIN_MEDIAN_SAMPLE ? median(perSqm) : null,
    rentSample: rents.length,
    medianRent: rents.length >= MIN_MEDIAN_SAMPLE ? median(rents) : null,
    zones: [...zoneCounts.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ro-RO')),
  }
}

/** Human response-time label; null means "insufficient data", said as such. */
export function responseTimeLabel(agent: PublicAgent): string | null {
  if (agent.responseMedianMinutes === null || agent.responseSample === null) return null
  const minutes = Math.round(agent.responseMedianMinutes)
  const value =
    minutes < 60
      ? `${minutes} min`
      : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
  return `Timp median de prim răspuns: ${value} (n=${agent.responseSample} solicitări cu răspuns înregistrat)`
}

export function agentRoleLabel(role: PublicAgent['role']): string {
  return role === 'ADMIN' ? 'Administrator' : 'Agent imobiliar'
}
