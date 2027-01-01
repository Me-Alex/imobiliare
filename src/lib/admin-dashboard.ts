import type { AccountRole } from '@/lib/account-roles'
import type {
  LeadRoutingConfig,
  LeadRoutingDecisionRow,
} from '@/lib/lead-routing'
import type { AgentActivationReport } from '@/lib/agent-activation'

export const ADMIN_PROPERTY_STATUSES = ['DRAFT', 'PUBLISHED', 'SOLD', 'RENTED', 'ARCHIVED'] as const
export type AdminPropertyStatus = (typeof ADMIN_PROPERTY_STATUSES)[number]

export interface AdminContact {
  id: string
  name: string
  email: string
  phone?: string | null
  message: string
  propertyTitle?: string | null
  createdAt: string
}
export interface AdminNewsletter {
  id: string
  email: string
  createdAt: string
}

export interface AdminPriceAlert {
  id: string
  email: string
  zone?: string | null
  propertyType?: string | null
  minPrice?: number | null
  maxPrice?: number | null
  minRooms?: number | null
  active: boolean
  createdAt: string
}

export interface AdminUserRow {
  id: string
  email: string | null
  full_name: string | null
  name: string | null
  phone: string | null
  role: AccountRole
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface AdminPropertyRow {
  id: string
  title: string
  slug: string
  description: string | null
  price: number
  currency: string
  type: string
  transaction_type: string | null
  status: AdminPropertyStatus
  area_sqm: number | string | null
  rooms: number | string | null
  bathrooms: number | string | null
  floor: number | string | null
  total_floors: number | string | null
  year_built: number | string | null
  address: string | null
  city: string | null
  zone: string | null
  sector: string | null
  lat: number | string | null
  lng: number | string | null
  cover_image_url: string | null
  gallery_urls: string[] | string | null
  // Exact blur-placeholder fingerprints (Phase 62), computed server-side
  // by the dashboard route from gallery_blur_urls; raw placeholders are
  // stripped before the payload leaves the server. Absent pre-migration.
  gallery_blur_fingerprints?: (string | null)[] | null
  amenities: string[] | string | null
  owner_id: string | null
  agent_id: string | null
  // Declared trust fields + admin verification (Phase 5). Optional because
  // the columns are absent until the migration is applied.
  responsible_name?: string | null
  responsible_role?: string | null
  commission_type?: string | null
  commission_percent?: number | string | null
  commission_amount?: number | string | null
  commission_currency?: string | null
  commission_payer?: string | null
  commission_note?: string | null
  monthly_costs?: number | string | null
  monthly_costs_currency?: string | null
  energy_class?: string | null
  energy_certificate_number?: string | null
  energy_certificate_expires_at?: string | null
  cadastre_status?: string | null
  cadastral_number?: string | null
  documents_status?: string | null
  trust_verification_status?: string | null
  trust_verified_at?: string | null
  trust_reviewed_at?: string | null
  trust_verified_by?: string | null
  trust_verification_note?: string | null
  featured: boolean
  published_at: string | null
  created_at: string
  updated_at: string
  virtual_tours?: Array<{
    id?: string | null
    status?: string | null
    provider?: string | null
    external_url?: string | null
    entry_scene_id?: string | null
    title?: string | null
  }> | {
    id?: string | null
    status?: string | null
    provider?: string | null
    external_url?: string | null
    entry_scene_id?: string | null
    title?: string | null
  } | null
}

export interface AdminLeadRow {
  id: string
  name: string
  email: string
  phone: string | null
  status: string
  source: string
  score: number
  agent_id: string | null
  property_id: string | null
  zone_interest?: string | null
  response_due_at: string | null
  first_response_at?: string | null
  next_follow_up_at: string | null
  created_at: string
}

export interface AdminAgentServiceAreaRow {
  agent_id: string
  zone: string
  is_primary: boolean
  active: boolean
  max_active_leads: number
  availability_score: number | string
  conversion_score: number | string
}

export interface AdminAppointmentRow {
  id: string
  property_id: string | null
  client_name: string
  client_email: string
  property_title: string | null
  status: string
  start_at: string | null
  requested_at: string
  agent_id: string | null
  client_id: string | null
}

export interface AdminDealRow {
  id: string
  title: string
  stage: string
  status: string
  next_step: string | null
  next_step_due_at: string | null
  agent_id: string | null
  updated_at: string
}

export interface AdminDocumentRequirementRow {
  id: string
  deal_id: string
  label: string
  responsible_role: string
  status: string
  due_at: string | null
  updated_at: string
}

export interface AdminLegalRequestRow {
  id: string
  appointment_id: string
  document_kind: string
  status: string
  staff_note: string | null
  created_at: string
  updated_at: string
}

export interface AdminDocumentTemplateRow {
  id: string
  name: string
  type: string
  status: string
  version: number
  legal_version: string | null
  legal_review_status: string
  legal_reviewer_name: string | null
  legal_reviewed_at: string | null
  updated_at: string
}

export interface AdminCoinRedemptionRow {
  id: string
  user_id: string
  reward_id: string
  reward_snapshot: Record<string, unknown>
  cost: number
  status: string
  requested_at: string
  resolved_at: string | null
  resolution_note: string | null
}

export interface AdminAuditRow {
  id: string
  action: string
  entity: string
  entity_id: string | null
  actor: string | null
  details: Record<string, unknown> | null
  created_at: string
}

export interface AdminLegalProfileRow {
  id: string
  status: string
  legal_name: string | null
  trade_name: string | null
  cui: string | null
  trade_registry_number: string | null
  privacy_notice_url: string | null
  privacy_notice_version: string | null
  updated_at: string
}

export interface AdminDashboardData {
  generatedAt: string
  /** False until the Phase 5 trust-fields migration is applied. */
  trustSchemaAvailable?: boolean
  /** False until the Phase 5 slice-6 lead-SLA migration is applied. */
  leadSlaSchemaAvailable?: boolean
  /** Configured first-response target for new leads, in minutes. */
  leadResponseTargetMinutes?: number
  /**
   * Lead routing rules (Phase 63). schemaAvailable=false until the
   * Phase 63 migration is applied: the panel then says the rules are
   * not active and saving is refused. decisions are the most recent
   * real audit rows (bounded); serviceAreas are the real candidate
   * rows the rules choose from (bounded, see statsBasis-style note in
   * the panel). Workload is derived from the bounded leads window and
   * labelled as such, never presented as a full-table count.
   */
  leadRouting?: {
    schemaAvailable: boolean
    config: LeadRoutingConfig
    configSource: 'stored' | 'default' | 'invalid'
    configErrors: string[]
    decisions: LeadRoutingDecisionRow[]
    serviceAreas: AdminAgentServiceAreaRow[]
  }
  /**
   * Agent activation report (Phase 80): real AGENT/ADMIN rows only,
   * pre-migration states unknown. Optional so older payloads parse.
   */
  agentActivation?: AgentActivationReport
  contacts: AdminContact[]
  newsletters: AdminNewsletter[]
  alerts: AdminPriceAlert[]
  users: AdminUserRow[]
  properties: AdminPropertyRow[]
  leads: AdminLeadRow[]
  appointments: AdminAppointmentRow[]
  deals: AdminDealRow[]
  documentRequirements: AdminDocumentRequirementRow[]
  legalRequests: AdminLegalRequestRow[]
  templates: AdminDocumentTemplateRow[]
  redemptions: AdminCoinRedemptionRow[]
  audit: AdminAuditRow[]
  legalProfile: AdminLegalProfileRow | null
  /**
   * Stats are computed from bounded recent-row windows, not full-table
   * counts. `truncated` names windows that hit their limit, so those
   * figures are lower bounds and must be labelled as such.
   */
  statsBasis: {
    limits: Record<string, number>
    truncated: string[]
  }
  stats: {
    totalUsers: number
    activeUsers: number
    clients: number
    owners: number
    agents: number
    admins: number
    totalProperties: number
    publishedProperties: number
    draftProperties: number
    openLeads: number
    overdueLeads: number
    upcomingViewings: number
    activeDeals: number
    pendingDocuments: number
    pendingRedemptions: number
    totalContacts: number
    totalNewsletters: number
    totalAlerts: number
    templatesApproved: number
    templatesPendingReview: number
  }
  health: {
    supabase: 'online' | 'degraded'
    d1: 'online' | 'fallback'
    legalProfileReady: boolean
    warnings: string[]
    /** Config variable names/states only — never values (Phase 29). */
    config: Array<{ name: string; state: 'ok' | 'missing' | 'invalid'; required: boolean }>
    /** Phase 99: admin-only dependency probes; public health is config-only. */
    depth?: string
    probes?: {
      supabase: 'ok' | 'unavailable' | 'not_configured'
      d1: 'ok' | 'unavailable' | 'not_configured'
      summary: string
    }
    /** Phase 102: deploy/config self-diagnosis (names/states only). */
    diagnosis?: {
      verdict: string
      basis: string
      findings: Array<{
        level: 'blocker' | 'warning' | 'manual' | 'ok'
        id: string
        message: string
      }>
      featureGroups: Array<{
        id: string
        label: string
        state: 'configured' | 'partial' | 'off' | 'unknown'
        variables: string[]
        note: string
      }>
    }
    /** Phase 103: queued-migration sentinel probe report. */
    migrations?: {
      verdict: string
      basis: string
      firstMissing: string | null
      appliedAfterMissing: string[]
      counts: { applied: number; missing: number; unknown: number }
      items: Array<{
        position: number
        file: string
        summary: string
        probe: string
        state: 'applied' | 'missing' | 'unknown'
        detail: string | null
      }>
    }
    /** Client-error aggregate (30d); null counts = not stored, not zero. */
    clientErrors: {
      state: 'd1' | 'log-only' | 'unavailable'
      windowDays: 30
      totalReports: number | null
      distinctFingerprints: number | null
      recent: Array<{
        kind: string
        errorName: string
        route: string
        digest: string | null
        count: number
        lastSeenAt: number
      }>
    }
  }
}

export const ADMIN_STATS_LIMITS: Record<string, number> = {
  users: 200,
  properties: 200,
  leads: 200,
  appointments: 200,
  deals: 200,
  documentRequirements: 300,
  legalRequests: 100,
  templates: 100,
  redemptions: 100,
  contacts: 100,
  newsletters: 100,
  alerts: 100,
}

export function computeStatsBasis(counts: Record<string, number>): AdminDashboardData['statsBasis'] {
  const truncated = Object.entries(ADMIN_STATS_LIMITS)
    .filter(([key, limit]) => (counts[key] ?? 0) >= limit)
    .map(([key]) => key)
  return { limits: { ...ADMIN_STATS_LIMITS }, truncated }
}
