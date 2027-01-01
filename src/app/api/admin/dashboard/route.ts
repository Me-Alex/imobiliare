import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSafeDb } from '@/lib/edge-db'
import { ACCOUNT_ROLES } from '@/lib/account-roles'
import {
  ADMIN_PROPERTY_STATUSES,
  computeStatsBasis,
  type AdminAgentServiceAreaRow,
  type AdminDashboardData,
  type AdminPriceAlert,
} from '@/lib/admin-dashboard'
import {
  isLeadSlaSchemaMissingError,
  leadResponseState,
  leadSlaMinutesFromSetting,
  validateLeadSlaMinutes,
  LEAD_SLA_SETTING_KEY,
  type PlatformSettingRow,
} from '@/lib/lead-sla'
import {
  isLeadRoutingSchemaMissingError,
  leadRoutingConfigFromSetting,
  validateLeadRoutingConfig,
  LEAD_ROUTING_MIGRATION_FILE,
  LEAD_ROUTING_SETTING_KEY,
  type LeadRoutingDecisionRow,
} from '@/lib/lead-routing'
import { requireAdmin } from '@/lib/server-admin-auth'
import {
  buildAgentActivationReport,
  isActivationSchemaMissingError,
  type AgentActivationInput,
} from '@/lib/agent-activation'
import { checkEnvironment } from '@/lib/env'
import { HEALTH_DEPTH_ADMIN, probeD1, probeSummary, probeSupabase } from '@/lib/health-depth'
import { diagnoseDeployment } from '@/lib/deploy-diagnosis'
import {
  assessPublishGate,
  publishGateInputFromRow,
  type PublishGateIssue,
} from '@/lib/publish-gate'
import {
  probeMigrationStatus,
  type MigrationProbeClient,
} from '@/lib/migration-status'
import { readClientErrorSummary } from '@/lib/client-error-store'
import { blurFingerprintsFromStored } from '@/lib/duplicate-depth'
import { isBlurSchemaMissingError } from '@/lib/gallery-blur'
import {
  hasDeclaredTrustFields,
  isTrustSchemaMissingError,
  TRUST_ADMIN_SELECT_COLUMNS,
  trustFieldsFromSupabaseRow,
} from '@/lib/trust-fields'

type QueryResult = { data: unknown; error: { message: string } | null }

const ADMIN_PROPERTY_BASE_SELECT = `
  id,title,slug,description,price,currency,type,transaction_type,status,area_sqm,rooms,bathrooms,
  floor,total_floors,year_built,address,city,zone,sector,lat,lng,cover_image_url,gallery_urls,amenities,
  owner_id,agent_id,featured,published_at,created_at,updated_at,
  virtual_tours(id,status,provider,external_url,entry_scene_id,title)
`

const ADMIN_PROPERTY_SELECT = ADMIN_PROPERTY_BASE_SELECT.replace(
  'owner_id,agent_id,featured,',
  `owner_id,agent_id,${TRUST_ADMIN_SELECT_COLUMNS.join(',')},featured,`,
)

// Phase 62: also read stored blur placeholders so duplicate detection
// can use exact pixel-derived fingerprints. Raw placeholders are
// hashed server-side and stripped (see below); pre-migration the
// column is absent and the query retries without it.
const withBlurColumn = (select: string) => select.replace(
  'cover_image_url,gallery_urls,amenities,',
  'cover_image_url,gallery_urls,gallery_blur_urls,amenities,',
)
const ADMIN_PROPERTY_SELECT_WITH_BLUR = withBlurColumn(ADMIN_PROPERTY_SELECT)
const ADMIN_PROPERTY_BASE_SELECT_WITH_BLUR = withBlurColumn(ADMIN_PROPERTY_BASE_SELECT)

async function readList(
  source: string,
  operation: PromiseLike<QueryResult>,
  warnings: string[],
): Promise<Record<string, unknown>[]> {
  try {
    const { data, error } = await operation
    if (error) {
      warnings.push(`${source}: ${error.message}`)
      return []
    }
    return Array.isArray(data) ? data as Record<string, unknown>[] : []
  } catch (error) {
    warnings.push(`${source}: ${error instanceof Error ? error.message : 'unavailable'}`)
    return []
  }
}
async function writeAudit(
  client: SupabaseClient,
  actor: string,
  action: string,
  entity: string,
  entityId: string,
  details: Record<string, unknown>,
) {
  const { error } = await client.from('admin_audit_log').insert({
    actor,
    action,
    entity,
    entity_id: entityId,
    details,
    metadata: { source: 'admin-control-center' },
  })
  if (error) console.warn('Admin audit write failed:', error.message)
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request)
  if ('response' in auth) return auth.response

  const warnings: string[] = []
  let trustSchemaAvailable = true
  let leadSlaSchemaAvailable = true
  let leadResponseTargetMinutes = leadSlaMinutesFromSetting(null)
  const db = await getSafeDb()

  const legacyPromise = db
    ? Promise.all([
      db.contactSubmission.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }).catch((error) => {
        warnings.push(`D1 contacte: ${error instanceof Error ? error.message : 'unavailable'}`)
        return []
      }),
      db.newsletterSubscription.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }).catch((error) => {
        warnings.push(`D1 newsletter: ${error instanceof Error ? error.message : 'unavailable'}`)
        return []
      }),
      db.priceAlert.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }).catch((error) => {
        warnings.push(`D1 alerte: ${error instanceof Error ? error.message : 'unavailable'}`)
        return []
      }),
    ])
    : Promise.resolve([[], [], []])

  const [
    legacy,
    users,
    properties,
    leads,
    appointments,
    deals,
    documentRequirements,
    legalRequests,
    templates,
    redemptions,
    audit,
    legalProfiles,
  ] = await Promise.all([
    legacyPromise,
    readList('Supabase utilizatori', auth.client
      .from('profiles')
      .select('id,email,full_name,name,phone,role,is_active,created_at,updated_at')
      .order('created_at', { ascending: false })
      .limit(200), warnings),
    (async () => {
      const runQuery = (select: string) => auth.client
        .from('properties')
        .select(select)
        .order('updated_at', { ascending: false })
        .limit(200)
      // Grace chain for the two independently-migrated column groups
      // (trust fields, gallery blur): drop only what is missing.
      let result = await runQuery(ADMIN_PROPERTY_SELECT_WITH_BLUR)
      if (result.error && isBlurSchemaMissingError(result.error)) {
        result = await runQuery(ADMIN_PROPERTY_SELECT)
      }
      if (result.error && isTrustSchemaMissingError(result.error)) {
        trustSchemaAvailable = false
        result = await runQuery(ADMIN_PROPERTY_BASE_SELECT_WITH_BLUR)
        if (result.error && isBlurSchemaMissingError(result.error)) {
          result = await runQuery(ADMIN_PROPERTY_BASE_SELECT)
        }
      }
      if (result.error) {
        warnings.push(`Supabase proprietati: ${result.error.message}`)
        return []
      }
      const rows = Array.isArray(result.data)
        ? result.data as unknown as Record<string, unknown>[]
        : []
      // Hash blur placeholders into exact fingerprints for duplicate
      // detection and strip the raw data URLs from the payload.
      return rows.map((row) => {
        if (!('gallery_blur_urls' in row)) return row
        const { gallery_blur_urls: rawBlur, ...rest } = row
        return { ...rest, gallery_blur_fingerprints: blurFingerprintsFromStored(rawBlur) }
      })
    })(),
    readList('Supabase lead-uri', auth.client
      .from('leads')
      .select('id,name,email,phone,status,source,score,agent_id,property_id,zone_interest,response_due_at,first_response_at,next_follow_up_at,created_at')
      .order('created_at', { ascending: false })
      .limit(200), warnings),
    readList('Supabase vizionari', auth.client
      .from('appointments')
      .select('id,property_id,client_name,client_email,property_title,status,start_at,requested_at,agent_id,client_id')
      .order('requested_at', { ascending: false })
      .limit(200), warnings),
    readList('Supabase Deal Rooms', auth.client
      .from('deal_rooms')
      .select('id,title,stage,status,next_step,next_step_due_at,agent_id,updated_at')
      .order('updated_at', { ascending: false })
      .limit(200), warnings),
    readList('Supabase documente', auth.client
      .from('deal_document_requirements')
      .select('id,deal_id,label,responsible_role,status,due_at,updated_at')
      .order('updated_at', { ascending: false })
      .limit(300), warnings),
    readList('Supabase solicitari juridice', auth.client
      .from('legal_document_requests')
      .select('id,appointment_id,document_kind,status,staff_note,created_at,updated_at')
      .order('updated_at', { ascending: false })
      .limit(100), warnings),
    readList('Supabase sabloane', auth.client
      .from('admin_document_templates')
      .select('id,name,type,status,version,legal_version,legal_review_status,legal_reviewer_name,legal_reviewed_at,updated_at')
      .order('updated_at', { ascending: false })
      .limit(100), warnings),
    readList('Supabase Coins', auth.client
      .from('coin_redemptions')
      .select('id,user_id,reward_id,reward_snapshot,cost,status,requested_at,resolved_at,resolution_note')
      .order('requested_at', { ascending: false })
      .limit(100), warnings),
    readList('Supabase audit', auth.client
      .from('admin_audit_log')
      .select('id,action,entity,entity_id,actor,details,created_at')
      .order('created_at', { ascending: false })
      .limit(50), warnings),
    readList('Supabase profil juridic', auth.client
      .from('agency_legal_profiles')
      .select('id,status,legal_name,trade_name,cui,trade_registry_number,privacy_notice_url,privacy_notice_version,updated_at')
      .eq('is_current', true)
      .order('updated_at', { ascending: false })
      .limit(1), warnings),
  ])

  const [contacts, newsletters, rawAlerts] = legacy as [
    AdminDashboardData['contacts'],
    AdminDashboardData['newsletters'],
    Array<Record<string, unknown>>,
  ]
  const alerts = rawAlerts.map((item) => ({
    ...item,
    active: item.active === true || item.active === 1 || item.active === '1',
  })) as unknown as AdminPriceAlert[]

  const slaSettingResult = await auth.client
    .from('platform_settings')
    .select('key,value')
    .eq('key', LEAD_SLA_SETTING_KEY)
    .maybeSingle()
  if (slaSettingResult.error) {
    if (isLeadSlaSchemaMissingError(slaSettingResult.error)) {
      leadSlaSchemaAvailable = false
    } else {
      warnings.push(`Supabase setari SLA: ${slaSettingResult.error.message}`)
    }
  } else {
    leadResponseTargetMinutes = leadSlaMinutesFromSetting(
      slaSettingResult.data as PlatformSettingRow | null,
    )
  }

  // Phase 63 lead routing: probe the decision table to know whether
  // the rules are actually active. Pre-migration the historical
  // hardcoded assignment still runs in the database, so the panel
  // must say the configurable rules are NOT active and refuse saves.
  const routingDecisionsResult = await auth.client
    .from('lead_routing_decisions')
    .select('id,lead_id,trigger_source,outcome,reason,rule_id,rule_name,strategy,agent_id,previous_agent_id,candidate_count,eligible_count,created_at')
    .order('created_at', { ascending: false })
    .limit(30)
  const leadRoutingSchemaAvailable = !routingDecisionsResult.error
  if (routingDecisionsResult.error && !isLeadRoutingSchemaMissingError(routingDecisionsResult.error)) {
    warnings.push(`Supabase rutare lead-uri: ${routingDecisionsResult.error.message}`)
  }
  const routingSettingResult = await auth.client
    .from('platform_settings')
    .select('key,value')
    .eq('key', LEAD_ROUTING_SETTING_KEY)
    .maybeSingle()
  if (routingSettingResult.error && !isLeadSlaSchemaMissingError(routingSettingResult.error)) {
    warnings.push(`Supabase setari rutare: ${routingSettingResult.error.message}`)
  }
  const routingConfigState = leadRoutingConfigFromSetting(
    routingSettingResult.error
      ? null
      : routingSettingResult.data as PlatformSettingRow | null,
  )
  const serviceAreas = await readList('Supabase arii agent', auth.client
    .from('agent_service_areas')
    .select('agent_id,zone,is_primary,active,max_active_leads,availability_score,conversion_score')
    .order('zone', { ascending: true })
    .limit(200), warnings)

  // Phase 80 agent activation: probe the public-profile columns and
  // availability windows separately so pre-migration states report
  // as unknown instead of failing the whole dashboard or reading as
  // "nobody opted in". Real rows only; counts from bounded windows.
  const agentProfileResult = await auth.client
    .from('profiles')
    .select('id,bio,company_name,license_number,public_profile,public_slug')
    .in('role', ['AGENT', 'ADMIN'])
    .limit(200)
  const publicProfileSchemaAvailable = !agentProfileResult.error
  if (agentProfileResult.error && !isActivationSchemaMissingError(agentProfileResult.error)) {
    warnings.push(`Supabase profiluri agent: ${agentProfileResult.error.message}`)
  }
  const availabilityResult = await auth.client
    .from('agent_availability_windows')
    .select('agent_id')
    .limit(1000)
  const availabilitySchemaAvailable = !availabilityResult.error
  if (availabilityResult.error && !isActivationSchemaMissingError(availabilityResult.error)) {
    warnings.push(`Supabase disponibilitate agent: ${availabilityResult.error.message}`)
  }
  const profileById = new Map(
    (Array.isArray(agentProfileResult.data) ? agentProfileResult.data : [])
      .map((row) => [(row as Record<string, unknown>).id as string, row as Record<string, unknown>]),
  )
  const windowsByAgent = new Map<string, number>()
  if (availabilitySchemaAvailable && Array.isArray(availabilityResult.data)) {
    for (const row of availabilityResult.data as Array<Record<string, unknown>>) {
      const agentId = row.agent_id as string
      windowsByAgent.set(agentId, (windowsByAgent.get(agentId) ?? 0) + 1)
    }
  }
  const areasByAgent = new Map<string, number>()
  for (const area of serviceAreas as Array<Record<string, unknown>>) {
    const agentId = area.agent_id as string
    if (area.active !== false) areasByAgent.set(agentId, (areasByAgent.get(agentId) ?? 0) + 1)
  }
  const openLeadStatusesForActivation = new Set(['NEW', 'CONTACTED', 'QUALIFIED', 'VIEWING', 'OFFER', 'CONTRACT'])
  const activationInputs: AgentActivationInput[] = (users as Array<Record<string, unknown>>)
    .filter((user) => user.role === 'AGENT' || user.role === 'ADMIN')
    .map((user) => {
      const profile = profileById.get(user.id as string)
      const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null)
      return {
        id: user.id as string,
        name: text(user.full_name) ?? text(user.name) ?? text(user.email) ?? 'Cont fără nume',
        role: user.role as 'AGENT' | 'ADMIN',
        isActive: user.is_active !== false,
        publicProfile: publicProfileSchemaAvailable
          ? profile?.public_profile === true
          : null,
        publicSlug: publicProfileSchemaAvailable ? text(profile?.public_slug) : null,
        bio: text(profile?.bio),
        companyName: text(profile?.company_name),
        licenseNumber: text(profile?.license_number),
        availabilityWindows: availabilitySchemaAvailable
          ? windowsByAgent.get(user.id as string) ?? 0
          : null,
        serviceAreas: areasByAgent.get(user.id as string) ?? 0,
        assignedListings: (properties as Array<Record<string, unknown>>)
          .filter((property) => property.agent_id === user.id).length,
        openLeads: (leads as Array<Record<string, unknown>>)
          .filter((lead) => lead.agent_id === user.id
            && openLeadStatusesForActivation.has(String(lead.status))).length,
      }
    })
  const agentActivation = buildAgentActivationReport(activationInputs, {
    publicProfileSchemaAvailable,
    availabilitySchemaAvailable,
    leadSlaSchemaAvailable,
    leadResponseTargetMinutes,
  })

  const now = Date.now()
  const activeLeadStatuses = new Set(['NEW', 'CONTACTED', 'QUALIFIED', 'VIEWING', 'OFFER', 'CONTRACT'])
  const upcomingStatuses = new Set(['PENDING', 'REQUESTED', 'CONFIRMED', 'CHECKED_IN'])
  const completedDocumentStatuses = new Set(['APPROVED', 'WAIVED'])
  const activeRequestStatuses = new Set(['REQUESTED', 'IN_REVIEW', 'NEEDS_INFO'])
  const legalProfile = legalProfiles[0] || null

  // Phase 99 probes + Phase 102 diagnosis, computed once so the
  // interpretation and the raw states cannot disagree.
  const dependencyProbes = {
    supabase: await probeSupabase(process.env),
    d1: await probeD1(db),
  }

  const response: AdminDashboardData = {
    generatedAt: new Date().toISOString(),
    trustSchemaAvailable,
    leadSlaSchemaAvailable,
    leadResponseTargetMinutes,
    leadRouting: {
      schemaAvailable: leadRoutingSchemaAvailable,
      config: routingConfigState.config,
      configSource: routingConfigState.source,
      configErrors: routingConfigState.errors,
      decisions: (leadRoutingSchemaAvailable && Array.isArray(routingDecisionsResult.data)
        ? routingDecisionsResult.data
        : []) as unknown as LeadRoutingDecisionRow[],
      serviceAreas: serviceAreas as unknown as AdminAgentServiceAreaRow[],
    },
    agentActivation,
    contacts,
    newsletters,
    alerts,
    users: users as unknown as AdminDashboardData['users'],
    properties: properties as unknown as AdminDashboardData['properties'],
    leads: leads as unknown as AdminDashboardData['leads'],
    appointments: appointments as unknown as AdminDashboardData['appointments'],
    deals: deals as unknown as AdminDashboardData['deals'],
    documentRequirements: documentRequirements as unknown as AdminDashboardData['documentRequirements'],
    legalRequests: legalRequests as unknown as AdminDashboardData['legalRequests'],
    templates: templates as unknown as AdminDashboardData['templates'],
    redemptions: redemptions as unknown as AdminDashboardData['redemptions'],
    audit: audit as unknown as AdminDashboardData['audit'],
    legalProfile: legalProfile as unknown as AdminDashboardData['legalProfile'],
    statsBasis: computeStatsBasis({
      users: users.length,
      properties: properties.length,
      leads: leads.length,
      appointments: appointments.length,
      deals: deals.length,
      documentRequirements: documentRequirements.length,
      legalRequests: legalRequests.length,
      templates: templates.length,
      redemptions: redemptions.length,
      contacts: contacts.length,
      newsletters: newsletters.length,
      alerts: alerts.length,
    }),
    stats: {
      totalUsers: users.length,
      activeUsers: users.filter((item) => item.is_active !== false).length,
      clients: users.filter((item) => item.role === 'CLIENT').length,
      owners: users.filter((item) => item.role === 'OWNER').length,
      agents: users.filter((item) => item.role === 'AGENT').length,
      admins: users.filter((item) => item.role === 'ADMIN').length,
      totalProperties: properties.length,
      publishedProperties: properties.filter((item) => item.status === 'PUBLISHED').length,
      draftProperties: properties.filter((item) => item.status === 'DRAFT').length,
      openLeads: leads.filter((item) => activeLeadStatuses.has(String(item.status))).length,
      overdueLeads: leads.filter((item) => {
        const dueAt = item.response_due_at ? Date.parse(String(item.response_due_at)) : 0
        // Same definition as the CRM SLA queue: awaiting first response
        // (still NEW, no recorded stamp) past its stored target.
        return leadResponseState({
          status: String(item.status),
          first_response_at: typeof item.first_response_at === 'string' ? item.first_response_at : null,
        }) === 'awaiting' && dueAt > 0 && dueAt < now
      }).length,
      upcomingViewings: appointments.filter((item) => {
        const startAt = item.start_at ? Date.parse(String(item.start_at)) : 0
        return upcomingStatuses.has(String(item.status)) && (startAt === 0 || startAt >= now)
      }).length,
      activeDeals: deals.filter((item) => item.status === 'ACTIVE').length,
      pendingDocuments: documentRequirements.filter((item) => !completedDocumentStatuses.has(String(item.status))).length
        + legalRequests.filter((item) => activeRequestStatuses.has(String(item.status))).length,
      pendingRedemptions: redemptions.filter((item) => item.status === 'REQUESTED').length,
      totalContacts: contacts.length,
      totalNewsletters: newsletters.length,
      totalAlerts: alerts.filter((item) => item.active).length,
      templatesApproved: templates.filter((item) => item.legal_review_status === 'APPROVED').length,
      templatesPendingReview: templates.filter((item) => item.legal_review_status !== 'APPROVED').length,
    },
    health: {
      supabase: warnings.some((item) => item.startsWith('Supabase')) ? 'degraded' : 'online',
      d1: db ? 'online' : 'fallback',
      config: checkEnvironment(process.env),
      // Phase 99: real timeout-bounded dependency probes (admin-only;
      // public /api/health stays config-only). Basis labelled.
      depth: HEALTH_DEPTH_ADMIN,
      probes: { ...dependencyProbes, summary: probeSummary(dependencyProbes) },
      // Phase 102: plain-language deploy/config diagnosis, admin-only,
      // names/states only — never secret values.
      diagnosis: diagnoseDeployment(process.env, dependencyProbes),
      // Phase 103: sentinel probes per queued migration (read-only,
      // admin-only); unknown stays unknown.
      migrations: await probeMigrationStatus(
        auth.client as unknown as MigrationProbeClient,
      ),
      clientErrors: await readClientErrorSummary(),
      legalProfileReady: Boolean(
        legalProfile
        && legalProfile.status === 'ACTIVE'
        && typeof legalProfile.privacy_notice_url === 'string'
        && legalProfile.privacy_notice_url.length > 0
      ),
      warnings,
    },
  }

  return NextResponse.json(response, {
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdmin(request)
  if ('response' in auth) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : ''

  if (action === 'UPDATE_USER') {
    const userId = body.userId
    if (!isUuid(userId)) return NextResponse.json({ error: 'Invalid user id' }, { status: 400 })

    const { data: target, error: targetError } = await auth.client
      .from('profiles')
      .select('id,email,full_name,role,is_active')
      .eq('id', userId)
      .maybeSingle()
    if (targetError) return NextResponse.json({ error: targetError.message }, { status: 500 })
    if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 })

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (body.role !== undefined) {
      const role = typeof body.role === 'string' ? body.role.toUpperCase() : ''
      if (!ACCOUNT_ROLES.includes(role as (typeof ACCOUNT_ROLES)[number])) {
        return NextResponse.json({ error: 'Invalid account role' }, { status: 400 })
      }
      if (userId === auth.userId && role !== 'ADMIN') {
        return NextResponse.json({ error: 'You cannot remove your own admin role' }, { status: 409 })
      }
      updates.role = role
    }
    if (body.isActive !== undefined) {
      if (typeof body.isActive !== 'boolean') {
        return NextResponse.json({ error: 'Invalid active status' }, { status: 400 })
      }
      if (userId === auth.userId && body.isActive === false) {
        return NextResponse.json({ error: 'You cannot deactivate your own account' }, { status: 409 })
      }
      updates.is_active = body.isActive
    }

    if (Object.keys(updates).length === 1) {
      return NextResponse.json({ error: 'No user changes supplied' }, { status: 400 })
    }

    const removesActiveAdmin = target.role === 'ADMIN'
      && target.is_active !== false
      && (updates.role !== undefined && updates.role !== 'ADMIN' || updates.is_active === false)
    if (removesActiveAdmin) {
      const { count, error: countError } = await auth.client
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'ADMIN')
        .eq('is_active', true)
      if (countError) return NextResponse.json({ error: countError.message }, { status: 500 })
      if ((count || 0) <= 1) {
        return NextResponse.json({ error: 'At least one active administrator is required' }, { status: 409 })
      }
    }

    const { data, error } = await auth.client
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select('id,email,full_name,name,phone,role,is_active,created_at,updated_at')
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await writeAudit(auth.client, auth.email, 'UPDATE_USER', 'profile', userId, {
      previousRole: target.role,
      previousActive: target.is_active,
      role: data.role,
      isActive: data.is_active,
    })
    return NextResponse.json({ ok: true, user: data })
  }

  if (action === 'UPDATE_PROPERTY') {
    const propertyId = body.propertyId
    if (!isUuid(propertyId)) return NextResponse.json({ error: 'Invalid property id' }, { status: 400 })

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (body.status !== undefined) {
      const status = typeof body.status === 'string' ? body.status.toUpperCase() : ''
      if (!ADMIN_PROPERTY_STATUSES.includes(status as (typeof ADMIN_PROPERTY_STATUSES)[number])) {
        return NextResponse.json({ error: 'Invalid property status' }, { status: 400 })
      }
      updates.status = status
      if (status === 'PUBLISHED') updates.published_at = new Date().toISOString()
    }

    if (body.agentId !== undefined) {
      if (body.agentId !== null && !isUuid(body.agentId)) {
        return NextResponse.json({ error: 'Invalid agent id' }, { status: 400 })
      }
      if (body.agentId) {
        const { data: agent, error: agentError } = await auth.client
          .from('profiles')
          .select('id')
          .eq('id', body.agentId)
          .eq('role', 'AGENT')
          .eq('is_active', true)
          .maybeSingle()
        if (agentError) return NextResponse.json({ error: agentError.message }, { status: 500 })
        if (!agent) return NextResponse.json({ error: 'Active agent not found' }, { status: 404 })
      }
      updates.agent_id = body.agentId
    }

    if (Object.keys(updates).length === 1) {
      return NextResponse.json({ error: 'No property changes supplied' }, { status: 400 })
    }

    // Phase 104: flipping a listing to PUBLISHED runs the same
    // completeness gate as the create flow. Blockers return 422
    // with reasons; warnings are reported, not hidden. Already
    // published rows are not retroactively gated.
    let publishGateWarnings: PublishGateIssue[] = []
    if (updates.status === 'PUBLISHED') {
      let trustKnown = true
      let { data: current, error: currentError } = await auth.client
        .from('properties')
        .select(ADMIN_PROPERTY_SELECT)
        .eq('id', propertyId)
        .maybeSingle()
      if (currentError && isTrustSchemaMissingError(currentError)) {
        trustKnown = false
        ;({ data: current, error: currentError } = await auth.client
          .from('properties')
          .select(ADMIN_PROPERTY_BASE_SELECT)
          .eq('id', propertyId)
          .maybeSingle())
      }
      if (currentError) {
        return NextResponse.json({ error: currentError.message }, { status: 500 })
      }
      if (!current) {
        return NextResponse.json({ error: 'Property not found' }, { status: 404 })
      }
      const currentRow = current as unknown as Record<string, unknown>
      if (currentRow.status !== 'PUBLISHED') {
        const gate = assessPublishGate(
          publishGateInputFromRow(currentRow, trustKnown),
        )
        if (!gate.canPublish) {
          return NextResponse.json(
            {
              error: gate.summary,
              publishGate: { blockers: gate.blockers, warnings: gate.warnings },
            },
            { status: 422 },
          )
        }
        publishGateWarnings = gate.warnings
      }
    }

    let { data, error } = await auth.client
      .from('properties')
      .update(updates)
      .eq('id', propertyId)
      .select(ADMIN_PROPERTY_SELECT)
      .single()
    if (error && isTrustSchemaMissingError(error)) {
      ;({ data, error } = await auth.client
        .from('properties')
        .update(updates)
        .eq('id', propertyId)
        .select(ADMIN_PROPERTY_BASE_SELECT)
        .single())
    }
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await writeAudit(auth.client, auth.email, 'UPDATE_PROPERTY', 'property', propertyId, updates)
    return NextResponse.json({
      ok: true,
      property: data,
      ...(publishGateWarnings.length > 0
        ? { publishGate: { blockers: [], warnings: publishGateWarnings } }
        : {}),
    })
  }

  if (action === 'REVIEW_TRUST') {
    const propertyId = body.propertyId
    const decision = typeof body.decision === 'string' ? body.decision.trim().toUpperCase() : ''
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : ''
    if (!isUuid(propertyId) || !['VERIFIED', 'REJECTED'].includes(decision)) {
      return NextResponse.json({ error: 'Invalid trust review action' }, { status: 400 })
    }
    if (decision === 'REJECTED' && !note) {
      return NextResponse.json(
        { error: 'Adaugă motivul respingerii, ca proprietarul să știe ce să corecteze.' },
        { status: 400 },
      )
    }

    const { data: property, error: propertyError } = await auth.client
      .from('properties')
      .select(`id,title,${TRUST_ADMIN_SELECT_COLUMNS.join(',')}`)
      .eq('id', propertyId)
      .maybeSingle()
    if (propertyError && isTrustSchemaMissingError(propertyError)) {
      return NextResponse.json(
        { error: 'Câmpurile de transparență nu sunt încă disponibile. Aplică migrările de transparență (Phase 5 + Phase 21) în Supabase.' },
        { status: 503 },
      )
    }
    if (propertyError) return NextResponse.json({ error: propertyError.message }, { status: 500 })
    if (!property) return NextResponse.json({ error: 'Property not found' }, { status: 404 })

    const declared = trustFieldsFromSupabaseRow(property as unknown as Record<string, unknown>)
    if (!hasDeclaredTrustFields(declared)) {
      return NextResponse.json(
        { error: 'Anunțul nu are date de transparență declarate de verificat.' },
        { status: 409 },
      )
    }

    const now = new Date().toISOString()
    const updates: Record<string, unknown> = {
      trust_verification_status: decision,
      trust_verified_at: decision === 'VERIFIED' ? now : null,
      trust_reviewed_at: now,
      trust_verified_by: auth.userId,
      trust_verification_note: note || null,
      updated_at: now,
    }
    const { data, error } = await auth.client
      .from('properties')
      .update(updates)
      .eq('id', propertyId)
      .select(ADMIN_PROPERTY_SELECT)
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await writeAudit(auth.client, auth.email, 'REVIEW_TRUST', 'property', propertyId, {
      decision,
      note: note || null,
      previousStatus: declared.trustVerificationStatus ?? 'UNVERIFIED',
    })
    return NextResponse.json({ ok: true, property: data })
  }

  if (action === 'RESOLVE_REDEMPTION') {
    const redemptionId = body.redemptionId
    const status = typeof body.status === 'string' ? body.status.toUpperCase() : ''
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : ''
    if (!isUuid(redemptionId) || !['FULFILLED', 'REJECTED'].includes(status)) {
      return NextResponse.json({ error: 'Invalid redemption action' }, { status: 400 })
    }
    if (status === 'REJECTED' && !note) {
      return NextResponse.json({ error: 'A rejection note is required' }, { status: 400 })
    }

    const { data, error } = await auth.client.rpc('admin_resolve_coin_redemption', {
      p_redemption_id: redemptionId,
      p_status: status,
      p_note: note || null,
    })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await writeAudit(auth.client, auth.email, 'RESOLVE_REDEMPTION', 'coin_redemption', redemptionId, {
      status,
      note: note || null,
    })
    return NextResponse.json({ ok: true, redemption: data })
  }

  if (action === 'SET_LEAD_SLA') {
    const minutes = validateLeadSlaMinutes(body.minutes)
    if (minutes === null) {
      return NextResponse.json(
        { error: 'Termenul trebuie să fie un număr întreg de minute între 5 și 1440.' },
        { status: 400 },
      )
    }
    const { error } = await auth.client
      .from('platform_settings')
      .upsert(
        {
          key: LEAD_SLA_SETTING_KEY,
          value: minutes,
          updated_by: auth.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' },
      )
    if (error) {
      if (isLeadSlaSchemaMissingError(error)) {
        return NextResponse.json(
          { error: 'Setarea SLA nu este încă disponibilă: migrarea Phase 5 slice 6 nu este aplicată în Supabase.' },
          { status: 503 },
        )
      }
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    await writeAudit(auth.client, auth.email, 'SET_LEAD_SLA', 'platform_setting', LEAD_SLA_SETTING_KEY, { minutes })
    return NextResponse.json({ ok: true, minutes })
  }

  if (action === 'SET_LEAD_ROUTING') {
    const validation = validateLeadRoutingConfig(body.config)
    if (!validation.ok) {
      return NextResponse.json(
        { error: `Configurație de rutare invalidă: ${validation.errors.join(' ')}` },
        { status: 400 },
      )
    }
    // Refuse to "save" rules the database cannot apply yet: without
    // the Phase 63 migration the historical hardcoded assignment
    // keeps running and a stored config would be a false claim.
    const probe = await auth.client
      .from('lead_routing_decisions')
      .select('id')
      .limit(1)
    if (probe.error) {
      if (isLeadRoutingSchemaMissingError(probe.error)) {
        return NextResponse.json(
          { error: `Regulile de rutare nu sunt încă active și nu au fost salvate: migrarea Phase 63 (${LEAD_ROUTING_MIGRATION_FILE}) nu este aplicată în Supabase.` },
          { status: 503 },
        )
      }
      return NextResponse.json({ error: probe.error.message }, { status: 500 })
    }
    const { error } = await auth.client
      .from('platform_settings')
      .upsert(
        {
          key: LEAD_ROUTING_SETTING_KEY,
          value: validation.config,
          updated_by: auth.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' },
      )
    if (error) {
      if (isLeadSlaSchemaMissingError(error)) {
        return NextResponse.json(
          { error: 'Regulile de rutare nu au fost salvate: tabelul platform_settings nu există încă (migrarea Phase 5 slice 6 neaplicată).' },
          { status: 503 },
        )
      }
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    await writeAudit(auth.client, auth.email, 'SET_LEAD_ROUTING', 'platform_setting', LEAD_ROUTING_SETTING_KEY, {
      routingEnabled: validation.config.enabled,
      ruleCount: validation.config.rules.length,
      enabledRuleCount: validation.config.rules.filter((rule) => rule.enabled).length,
    })
    return NextResponse.json({ ok: true, config: validation.config })
  }

  if (action === 'DELETE_LEGACY') {
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    const entity = typeof body.entity === 'string' ? body.entity.toUpperCase() : ''
    if (!id || !['CONTACT', 'NEWSLETTER', 'ALERT'].includes(entity)) {
      return NextResponse.json({ error: 'Invalid legacy record' }, { status: 400 })
    }
    const db = await getSafeDb()
    if (!db) return NextResponse.json({ error: 'Legacy database unavailable' }, { status: 503 })

    if (entity === 'CONTACT') await db.contactSubmission.delete({ where: { id } })
    if (entity === 'NEWSLETTER') await db.newsletterSubscription.delete({ where: { id } })
    if (entity === 'ALERT') await db.priceAlert.delete({ where: { id } })
    await writeAudit(auth.client, auth.email, 'DELETE_LEGACY', entity.toLowerCase(), id, {})
    return NextResponse.json({ ok: true })
  }

  if (action === 'TOGGLE_ALERT') {
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!id || typeof body.active !== 'boolean') {
      return NextResponse.json({ error: 'Invalid alert update' }, { status: 400 })
    }
    const db = await getSafeDb()
    if (!db) return NextResponse.json({ error: 'Legacy database unavailable' }, { status: 503 })
    await db.priceAlert.update({ where: { id }, data: { active: body.active } })
    await writeAudit(auth.client, auth.email, 'TOGGLE_ALERT', 'alert', id, { active: body.active })
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Unknown admin action' }, { status: 400 })
}
