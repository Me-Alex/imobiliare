/**
 * Supabase data layer for the transaction workspace, split from
 * `transaction-workspace.ts` (which re-exports this module and the core
 * types/logic, so existing importers are unchanged).
 */
import {
  isPriceHistoryMissingError,
  lastChangeSummariesByProperty,
  normalizePriceHistory,
  PRICE_HISTORY_CATALOG_LIMIT,
  PRICE_HISTORY_DETAIL_LIMIT,
  type PriceHistoryEntry,
} from '@/lib/price-history'
import {
  INSIGHT_COMPARABLE_LIMIT,
  INSIGHT_METRICS_DAYS,
  type InsightComparable,
} from '@/lib/owner-insights'
import {
  isLeadSlaSchemaMissingError,
  leadSlaMinutesFromSetting,
  LEAD_SLA_SETTING_KEY,
  type PlatformSettingRow,
} from '@/lib/lead-sla'
import { supabase } from '@/lib/supabase'
import { isTrustSchemaMissingError, TRUST_SELECT_COLUMNS } from '@/lib/trust-fields'
import type { AccountRole } from '@/lib/account-roles'
import type { DealRequirementInsertRow } from '@/lib/document-templates'
import {
  relationOne,
  type CrmFollowUp,
  type CrmLead,
  type CrmStage,
  type DealOfferAction,
  type DealRoom,
  type DealStage,
  type PropertyMetric,
  type WorkspaceProperty,
} from './transaction-workspace-core'

export async function fetchDealRooms(signal?: AbortSignal): Promise<DealRoom[]> {
  const query = supabase
    .from('deal_rooms')
    .select(`
      id, property_id, primary_client_id, owner_id, agent_id, lead_id, title,
      stage, status, next_step, next_step_owner_id, next_step_due_at, created_at, updated_at,
      properties!deal_rooms_property_id_fkey(id,title,slug,address,city,zone,type,transaction_type,status,price,currency,area_sqm,cover_image_url,agent_id,owner_id),
      deal_participants(profile_id,participant_role,attendance_status,confirmed_at,profiles!deal_participants_profile_id_fkey(id,full_name,name,email,avatar_url)),
      deal_appointments(appointment_id,appointments!deal_appointments_appointment_id_fkey(id,requested_at,start_at,end_at,status,checked_in_at,completed_at,rating,feedback,would_proceed,client_name,staff_name)),
      deal_document_requirements(id,document_id,document_type,label,responsible_role,assigned_to,status,due_at,notes,client_documents!deal_document_requirements_document_id_fkey(id,title,type,status,version,signed_at,signature_requirement,document_signers(id,user_id,signer_role,status,signed_at))),
      deal_events(id,actor_id,event_type,summary,metadata,created_at),
      property_offers!property_offers_deal_id_fkey(id,user_id,parent_offer_id,created_by,offer_kind,offer_price,list_price,currency,status,notes,submitted_at,expires_at,created_at,updated_at)
    `)
    .order('updated_at', { ascending: false })
  if (signal) query.abortSignal(signal)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as unknown as DealRoom[]
}

export async function updateDealNextStep(input: {
  dealId: string
  stage: DealStage
  nextStep: string
  ownerId: string | null
  dueAt: string | null
}) {
  const { error } = await supabase.rpc('update_deal_next_step', {
    p_deal_id: input.dealId,
    p_stage: input.stage,
    p_next_step: input.nextStep.trim() || null,
    p_owner_id: input.ownerId,
    p_due_at: input.dueAt,
  })
  if (error) throw error
}

export async function transitionDealOffer(input: {
  offerId: string
  nextStatus: DealOfferAction
  actor?: string | null
  note?: string
}) {
  const { error } = await supabase.rpc('transition_deal_offer', {
    p_offer_id: input.offerId,
    p_next_status: input.nextStatus,
    p_actor: input.actor || null,
    p_note: input.note?.trim() || null,
  })
  if (error) throw error
}

export async function submitDealOffer(input: {
  room: DealRoom
  userId: string
  userName: string
  userEmail: string
  amount: number
  kind: 'OFFER' | 'COUNTER_OFFER'
  parentOfferId?: string | null
  actor?: string | null
  notes?: string
}): Promise<{ parentTransitionPending: boolean }> {
  const property = relationOne(input.room.properties)
  const parent = input.parentOfferId ? input.room.property_offers?.find(offer => offer.id === input.parentOfferId) : null
  if (input.parentOfferId && !parent) throw new Error('Oferta anterioară nu mai este disponibilă. Reîncarcă tranzacția.')
  const clientId = input.room.primary_client_id || parent?.user_id || (input.actor === 'CLIENT' ? input.userId : null)
  if (!clientId) throw new Error('Alege clientul tranzacției înainte de a trimite oferta.')
  const client = relationOne(input.room.deal_participants?.find(participant => participant.profile_id === clientId)?.profiles)
  const isClient = clientId === input.userId
  const currency = parent?.currency || property?.currency || 'EUR'
  const listPrice = Number(parent?.list_price ?? (parent?.currency && parent.currency !== property?.currency ? NaN : property?.price ?? input.amount))
  if (!Number.isFinite(listPrice) || listPrice <= 0) throw new Error('Prețul de referință în moneda ofertei nu este disponibil. Actualizează dosarul înainte de a continua.')
  const { error } = await supabase.from('property_offers').insert({
    deal_id: input.room.id,
    property_id: input.room.property_id,
    property_title: property?.title || input.room.title,
    user_id: clientId,
    created_by: input.userId,
    client_name: client?.full_name || client?.name || (isClient ? input.userName : 'Clientul tranzacției'),
    client_email: client?.email || (isClient ? input.userEmail : null) || null,
    list_price: listPrice,
    offer_price: input.amount,
    currency,
    offer_kind: input.kind,
    parent_offer_id: input.parentOfferId || null,
    status: 'SUBMITTED',
    submitted_at: new Date().toISOString(),
    notes: input.notes?.trim() || null,
  })
  if (error) throw error

  if (input.parentOfferId && parent?.status !== 'COUNTERED') {
    try {
      await transitionDealOffer({
        offerId: input.parentOfferId,
        nextStatus: 'COUNTERED',
        actor: input.actor,
        note: input.kind === 'COUNTER_OFFER'
          ? 'Contraoferta a fost trimisă în dosarul de tranzacție.'
          : 'Oferta revizuită a fost trimisă în dosarul de tranzacție.',
      })
    } catch {
      // The new offer already exists. The caller must reconcile the room before
      // another submission, rather than treating this as an unsaved offer.
      return { parentTransitionPending: true }
    }
  }
  return { parentTransitionPending: false }
}

/**
 * Add template-suggested requirements to a deal (Phase 14). Rows are
 * planned by lib/document-templates (REQUIRED, no document, existing
 * types skipped); insert RLS still decides — admin or the room's agent.
 * One insert, so a failure (e.g. a type added meanwhile, unique per
 * deal) adds nothing and surfaces as an error instead of a half-list.
 */
export async function addDealDocumentRequirements(rows: readonly DealRequirementInsertRow[]): Promise<number> {
  if (!rows.length) return 0
  const { data, error } = await supabase
    .from('deal_document_requirements')
    .insert(rows.map(row => ({ ...row })))
    .select('id')
  if (error) throw error
  return (data ?? []).length
}

export async function fetchCrmSnapshot() {
  const [leadResult, followUpResult, appointmentResult] = await Promise.all([
    supabase
      .from('leads')
      .select(`id,name,email,phone,status,source,score,property_id,agent_id,zone_interest,budget_min,budget_max,first_response_at,last_contact_at,next_follow_up_at,response_due_at,created_at,updated_at,properties!leads_property_id_fkey(id,title,slug,address,zone,city,price,currency,cover_image_url)`)
      .order('created_at', { ascending: false }),
    supabase
      .from('crm_follow_ups')
      .select('id,lead_id,assigned_to,task_type,title,notes,due_at,status,outcome,completed_at')
      .order('due_at', { ascending: true }),
    supabase
      .from('appointments')
      .select('id,agent_id,start_at,requested_at,status,property_title,client_name')
      .gte('start_at', new Date().toISOString())
      .order('start_at', { ascending: true })
      .limit(20),
  ])

  if (leadResult.error) throw leadResult.error
  if (followUpResult.error) throw followUpResult.error
  if (appointmentResult.error) throw appointmentResult.error

  return {
    leads: (leadResult.data ?? []) as unknown as CrmLead[],
    followUps: (followUpResult.data ?? []) as unknown as CrmFollowUp[],
    appointments: (appointmentResult.data ?? []) as Array<Record<string, unknown>>,
  }
}

export async function updateLeadStage(leadId: string, status: CrmStage) {
  const { error } = await supabase
    .from('leads')
    .update({ status, last_contact_at: new Date().toISOString() })
    .eq('id', leadId)
  if (error) throw error
}

export async function createFollowUp(input: {
  leadId: string
  assignedTo: string
  createdBy: string
  title: string
  dueAt: string
}) {
  const { error } = await supabase.from('crm_follow_ups').insert({
    lead_id: input.leadId,
    assigned_to: input.assignedTo,
    created_by: input.createdBy,
    task_type: 'CALL',
    title: input.title,
    due_at: input.dueAt,
  })
  if (error) throw error

  await supabase
    .from('leads')
    .update({ next_follow_up_at: input.dueAt })
    .eq('id', input.leadId)
}

export async function completeFollowUp(followUpId: string) {
  const { error } = await supabase
    .from('crm_follow_ups')
    .update({ status: 'DONE', completed_at: new Date().toISOString() })
    .eq('id', followUpId)
  if (error) throw error
}

export interface LeadSlaSetting {
  /** Current first-response target for new leads, in minutes. */
  minutes: number
  /** False until the slice-6 migration is applied (target is the default). */
  available: boolean
}

export async function fetchLeadSlaSetting(): Promise<LeadSlaSetting> {
  const { data, error } = await supabase
    .from('platform_settings')
    .select('key,value')
    .eq('key', LEAD_SLA_SETTING_KEY)
    .maybeSingle()
  if (error) {
    if (isLeadSlaSchemaMissingError(error)) {
      return { minutes: leadSlaMinutesFromSetting(null), available: false }
    }
    throw error
  }
  return {
    minutes: leadSlaMinutesFromSetting(data as PlatformSettingRow | null),
    available: true,
  }
}

/**
 * Explicit "Am răspuns": stamps first_response_at in the database (assigned
 * agent or admin only, first stamp wins). Pre-migration the RPC does not
 * exist; we still record the contact time and report recorded=false so the
 * UI can say plainly that the response time was not recorded.
 */
export async function markLeadResponded(
  leadId: string,
): Promise<{ recorded: boolean; firstResponseAt: string | null }> {
  const { data, error } = await supabase.rpc('mark_lead_responded', { p_lead_id: leadId })
  if (!error) {
    return { recorded: true, firstResponseAt: typeof data === 'string' ? data : null }
  }
  if (!isLeadSlaSchemaMissingError(error)) throw error
  const { error: contactError } = await supabase
    .from('leads')
    .update({ last_contact_at: new Date().toISOString() })
    .eq('id', leadId)
  if (contactError) throw contactError
  return { recorded: false, firstResponseAt: null }
}

export async function autoAssignLeads() {
  const { data, error } = await supabase.rpc('reassign_leads_automatically')
  if (error) throw error
  return Number(data || 0)
}

export async function fetchOwnerSnapshot(ownerId: string, role: Extract<AccountRole, 'OWNER' | 'AGENT' | 'ADMIN'> = 'OWNER') {
  const baseSelect = 'id,title,slug,address,city,zone,sector,type,transaction_type,status,price,currency,area_sqm,cover_image_url,description,rooms,bathrooms,year_built,lat,lng,gallery_urls,amenities,agent_id,owner_id,created_at,updated_at,virtual_tours(id,status,provider,external_url,entry_scene_id,title)'
  const trustSelect = baseSelect.replace(
    'agent_id,owner_id,created_at,updated_at,',
    `agent_id,owner_id,${TRUST_SELECT_COLUMNS.join(',')},created_at,updated_at,`,
  )
  const runPropertyQuery = (select: string) => {
    const query = supabase.from('properties').select(select)
    const scoped = role === 'ADMIN'
      ? query
      : query.eq(role === 'AGENT' ? 'agent_id' : 'owner_id', ownerId)
    return scoped.order('updated_at', { ascending: false })
  }

  let propertyResult = await runPropertyQuery(trustSelect)
  if (propertyResult.error && isTrustSchemaMissingError(propertyResult.error)) {
    propertyResult = await runPropertyQuery(baseSelect)
  }

  if (propertyResult.error) throw propertyResult.error
  const properties = (propertyResult.data ?? []) as unknown as WorkspaceProperty[]
  const ids = properties.map((property) => property.id)
  if (ids.length === 0) return { properties, metrics: [], appointments: [], requirements: [], events: [], comparables: [] }

  const since = new Date()
  since.setUTCDate(since.getUTCDate() - 29)

  const [metricsResult, appointmentResult, requirementsResult, eventResult, comparableResult] = await Promise.all([
    supabase
      .from('property_daily_metrics')
      .select('property_id,metric_date,views,favorites,inquiries,viewings')
      .in('property_id', ids)
      .gte('metric_date', since.toISOString().slice(0, 10))
      .order('metric_date', { ascending: true }),
    supabase
      .from('appointments')
      .select('id,property_id,status,start_at,requested_at,rating,feedback,would_proceed,agent_id')
      .in('property_id', ids)
      .order('requested_at', { ascending: false }),
    supabase
      .from('deal_document_requirements')
      .select('id,deal_id,document_type,label,responsible_role,status,due_at,deal_rooms!deal_document_requirements_deal_id_fkey(id,property_id)')
      .order('created_at', { ascending: false }),
    supabase
      .from('deal_events')
      .select('id,deal_id,actor_id,event_type,summary,metadata,created_at,deal_rooms!deal_events_deal_id_fkey(property_id,agent_id)')
      .order('created_at', { ascending: false })
      .limit(40),
    supabase
      .from('properties')
      .select('id,title,city,zone,type,transaction_type,price,currency,area_sqm,status')
      .eq('status', 'PUBLISHED')
      .limit(100),
  ])

  if (metricsResult.error) throw metricsResult.error
  if (appointmentResult.error) throw appointmentResult.error
  if (requirementsResult.error) throw requirementsResult.error
  if (eventResult.error) throw eventResult.error
  if (comparableResult.error) throw comparableResult.error

  // Last recorded price change per listing (Phase 5 slice 2) so the stale
  // queue can note a recent cut. Pre-migration the table is absent and
  // listings simply carry no summary — never an error for the snapshot.
  const historyResult = await supabase
    .from('property_price_history')
    .select('id,property_id,old_price,new_price,currency,old_currency,changed_at,source')
    .in('property_id', ids)
    .neq('source', 'initial')
    .order('changed_at', { ascending: false })
    .limit(PRICE_HISTORY_CATALOG_LIMIT)
  if (historyResult.error && !isPriceHistoryMissingError(historyResult.error)) {
    console.warn('Price history unavailable:', historyResult.error.message)
  }
  const summaries: ReturnType<typeof lastChangeSummariesByProperty> = historyResult.error
    ? new Map()
    : lastChangeSummariesByProperty(historyResult.data)
  const propertiesWithHistory = properties.map((property) => {
    const summary = summaries.get(property.id)
    if (!summary) return property
    return {
      ...property,
      price_last_change_at: summary.priceLastChangeAt,
      previous_price: summary.previousPrice,
      previous_currency: summary.previousCurrency,
      price_change_percent: summary.priceChangePercent,
    }
  })

  return {
    properties: propertiesWithHistory,
    metrics: (metricsResult.data ?? []) as unknown as PropertyMetric[],
    appointments: (appointmentResult.data ?? []) as Array<Record<string, unknown>>,
    requirements: (requirementsResult.data ?? []) as Array<Record<string, unknown>>,
    events: (eventResult.data ?? []) as Array<Record<string, unknown>>,
    comparables: (comparableResult.data ?? []) as unknown as WorkspaceProperty[],
  }
}

export interface OwnerInsightsData {
  /** Daily metrics for the selected property, last INSIGHT_METRICS_DAYS days. */
  metrics: PropertyMetric[]
  /** Earliest metric row ever recorded for this property (recording bound). */
  earliestMetricDate: string | null
  firstInquiryDate: string | null
  firstViewingDate: string | null
  /** Recorded price entries incl. baseline; null = history unavailable. */
  priceHistory: PriceHistoryEntry[] | null
  priceHistoryLimit: number
  /** Published comparables (bounded read) for today's zone median. */
  comparables: InsightComparable[]
  /** Total matching published comparables; > read length means truncated. */
  comparableTotal: number | null
}

/**
 * Owner insights reads (Phase 16), scoped to one property the caller
 * already holds from the owner/agent/admin snapshot. Metrics and price
 * history are additionally RLS-bound (owner/agent/admin; history also
 * public for published listings). Comparables are public PUBLISHED
 * listings matching zone/city/type/transaction/currency, read with an
 * exact count so truncation past INSIGHT_COMPARABLE_LIMIT is reported.
 * Only aggregates are derived from comparables (lib/owner-insights).
 */
export async function fetchOwnerInsights(property: WorkspaceProperty): Promise<OwnerInsightsData> {
  const since = new Date()
  since.setUTCDate(since.getUTCDate() - (INSIGHT_METRICS_DAYS - 1))
  const firstMetric = (column?: 'inquiries' | 'viewings') => {
    const query = supabase
      .from('property_daily_metrics')
      .select('metric_date')
      .eq('property_id', property.id)
    return (column ? query.gt(column, 0) : query)
      .order('metric_date', { ascending: true })
      .limit(1)
      .maybeSingle()
  }
  const comparableQuery =
    property.zone && property.city && property.type && property.transaction_type && property.currency
      ? supabase
          .from('properties')
          .select('id,slug,title,cover_image_url,created_at,status,zone,city,type,transaction_type,price,currency,area_sqm', { count: 'exact' })
          .eq('status', 'PUBLISHED')
          .eq('zone', property.zone)
          .eq('city', property.city)
          .eq('type', property.type)
          .eq('transaction_type', property.transaction_type)
          .eq('currency', property.currency)
          .neq('id', property.id)
          .limit(INSIGHT_COMPARABLE_LIMIT)
      : null

  const [metricsResult, earliestResult, inquiryResult, viewingResult, historyResult, comparableResult] =
    await Promise.all([
      supabase
        .from('property_daily_metrics')
        .select('property_id,metric_date,views,favorites,inquiries,viewings')
        .eq('property_id', property.id)
        .gte('metric_date', since.toISOString().slice(0, 10))
        .order('metric_date', { ascending: true }),
      firstMetric(),
      firstMetric('inquiries'),
      firstMetric('viewings'),
      supabase
        .from('property_price_history')
        .select('id,property_id,old_price,new_price,currency,old_currency,changed_at,source')
        .eq('property_id', property.id)
        .order('changed_at', { ascending: false })
        .limit(PRICE_HISTORY_DETAIL_LIMIT),
      comparableQuery ?? Promise.resolve({ data: [], error: null, count: 0 }),
    ])

  if (metricsResult.error) throw metricsResult.error
  if (earliestResult.error) throw earliestResult.error
  if (inquiryResult.error) throw inquiryResult.error
  if (viewingResult.error) throw viewingResult.error
  if (comparableResult.error) throw comparableResult.error
  if (historyResult.error && !isPriceHistoryMissingError(historyResult.error)) {
    console.warn('Price history unavailable:', historyResult.error.message)
  }
  const firstDate = (row: { metric_date?: unknown } | null) =>
    row && typeof row.metric_date === 'string' ? row.metric_date.slice(0, 10) : null
  return {
    metrics: (metricsResult.data ?? []) as unknown as PropertyMetric[],
    earliestMetricDate: firstDate(earliestResult.data),
    firstInquiryDate: firstDate(inquiryResult.data),
    firstViewingDate: firstDate(viewingResult.data),
    priceHistory: historyResult.error
      ? null
      : normalizePriceHistory(historyResult.data, PRICE_HISTORY_DETAIL_LIMIT),
    priceHistoryLimit: PRICE_HISTORY_DETAIL_LIMIT,
    comparables: (comparableResult.data ?? []) as unknown as InsightComparable[],
    comparableTotal: comparableResult.count ?? null,
  }
}

export async function recordPropertyView(propertyId: string) {
  if (typeof window === 'undefined' || !/^[0-9a-f-]{36}$/i.test(propertyId)) return
  const storageKey = 'hqs-anonymous-viewer-key'
  let viewerKey = window.localStorage.getItem(storageKey)
  if (!viewerKey) {
    viewerKey = `${crypto.randomUUID()}-${Date.now()}`
    window.localStorage.setItem(storageKey, viewerKey)
  }
  await supabase.rpc('record_property_view', { p_property_id: propertyId, p_viewer_key: viewerKey })
}
