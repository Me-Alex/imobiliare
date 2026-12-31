/**
 * Alert delivery runner (Phase 5 slice 3) — server orchestration.
 *
 * Flow: active D1 PriceAlert rows × recent Supabase property_price_history
 * events × published listings → pure matcher (alert-delivery.ts) → in-app
 * AlertNotification rows in D1 (deduped by UNIQUE dedupeKey) → best-effort
 * email per notification, with the real outcome recorded on the row.
 *
 * Honesty / grace rules:
 * - price_history migration not applied → status 'price_history_unavailable',
 *   zero notifications, no error theatre. Same for unconfigured Supabase/D1.
 * - Email unconfigured → notifications still created in-app, emailStatus
 *   'SKIPPED_NOT_CONFIGURED'. 'SENT' only after provider success.
 * - A unique-violation on insert means a concurrent/previous run already
 *   notified that (alert, change) — counted, never duplicated, and no
 *   second email is attempted for it.
 * - Copy locale (Phase 38) is the recipient's account preference
 *   (display_preferences.locale): saved searches read it via the
 *   service role, price alerts via the notification_locale RPC
 *   (migration 20261230040000; missing RPC → Romanian, as before).
 *   Listing titles stay Romanian and English copy labels that.
 */

import {
  ALERT_HISTORY_WINDOW_DAYS,
  ALERT_HISTORY_WINDOW_ROWS,
  alertNotificationCopy,
  emailDeliveryState,
  planAlertMatches,
  type AlertCriteria,
  type AlertListing,
  type AlertPriceEvent,
} from '@/lib/alert-delivery'
import { getSafeDb } from '@/lib/edge-db'
import { notify } from '@/lib/notifications'
import { fillTemplate, localeFromDisplayPreferences, t, type Locale } from '@/lib/i18n'
import {
  emailPreferenceKey,
  fetchNotificationLocale,
  isEmailColumnOptedOut,
  isEmailOptedOut,
  isOptedOut,
  preferenceKeyForMatchKind,
} from '@/lib/notification-preferences'
import { isPriceHistoryMissingError } from '@/lib/price-history'
import {
  emailSuppressionDecision,
  fetchQuietHoursEnabled,
  isQuietHoursEnabled,
  suppressionRecord,
} from '@/lib/quiet-hours'
import {
  isShortlistSchemaMissingError,
  planSavedSearchMatches,
  sanitizeSavedSearchFilters,
  savedSearchNotificationCopy,
  type SavedSearchForRunner,
  type SavedSearchListing,
} from '@/lib/shortlist-sync'
import {
  createServiceRoleSupabaseClient,
  isSupabaseConfigured,
  supabase,
} from '@/lib/supabase'

export interface AlertRunReport {
  status:
    | 'ok'
    | 'price_history_unavailable'
    | 'supabase_unconfigured'
    | 'alert_store_unavailable'
  alertsConsidered: number
  eventsConsidered: number
  notificationsCreated: number
  alreadyNotified: number
  deferredByCap: number
  emailsSent: number
  emailsSkippedNotConfigured: number
  emailsFailed: number
  emailConfigured: boolean
  /** Saved-search matching (slice 4): runs only with a service-role key. */
  savedSearchStatus: 'ok' | 'not_configured' | 'migration_pending' | 'error'
  savedSearchesConsidered: number
  savedSearchNotificationsCreated: number
  /** Phase 23: searches skipped because the owner chose visit-only. */
  savedSearchVisitOnlySkipped: number
  /**
   * Phase 23: true when the alert_preference column is not applied yet
   * and every search was treated as 'runner' (previous behaviour).
   */
  savedSearchAlertPreferenceMigrationPending: boolean
  /** Matches suppressed by the recipient's profile toggles (slice 8). */
  optedOutSkipped: number
  /** Phase 37: in-app rows kept, email suppressed by the email column. */
  emailsSkippedOptedOut: number
  /** Phase 96: in-app rows kept, email suppressed by quiet hours. */
  emailsSkippedQuietHours: number
}

const EMPTY: Omit<AlertRunReport, 'status' | 'emailConfigured'> = {
  savedSearchStatus: 'not_configured',
  savedSearchesConsidered: 0,
  savedSearchNotificationsCreated: 0,
  savedSearchVisitOnlySkipped: 0,
  savedSearchAlertPreferenceMigrationPending: false,
  optedOutSkipped: 0,
  emailsSkippedOptedOut: 0,
  emailsSkippedQuietHours: 0,
  alertsConsidered: 0,
  eventsConsidered: 0,
  notificationsCreated: 0,
  alreadyNotified: 0,
  deferredByCap: 0,
  emailsSent: 0,
  emailsSkippedNotConfigured: 0,
  emailsFailed: 0,
}

type Db = NonNullable<Awaited<ReturnType<typeof getSafeDb>>>

/**
 * D1 tables are not auto-provisioned anywhere else in the codebase
 * (D1_SCHEMA_SQL is never executed), so the runner creates its own tables
 * idempotently. On local SQLite/Prisma these CREATEs are harmless no-ops
 * once `prisma db push` has run; if the tables are absent there too, this
 * still provisions them with the same shape.
 */
export async function ensureAlertTables(db: Db): Promise<void> {
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS AlertNotification (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    userId TEXT,
    alertId TEXT NOT NULL,
    propertyId TEXT NOT NULL,
    propertySlug TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    dedupeKey TEXT NOT NULL UNIQUE,
    emailStatus TEXT NOT NULL DEFAULT 'PENDING',
    emailError TEXT,
    readAt TEXT,
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
  )`
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS NotificationLog (
    id TEXT PRIMARY KEY,
    channel TEXT NOT NULL,
    "to" TEXT NOT NULL,
    subject TEXT,
    body TEXT NOT NULL,
    template TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING',
    error TEXT,
    metadata TEXT NOT NULL DEFAULT '{}',
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    updatedAt TEXT NOT NULL DEFAULT (datetime('now')),
    sentAt TEXT
  )`
  // PriceAlert predates the userId column in D1; add it when missing so
  // alert creation can record the account id (email remains the key).
  try {
    const columns = await db.$queryRaw<Array<{ name: string }>>`PRAGMA table_info(PriceAlert)`
    if (columns.length > 0 && !columns.some((column: { name: string }) => column.name === 'userId')) {
      await db.$executeRaw`ALTER TABLE PriceAlert ADD COLUMN userId TEXT`
    }
  } catch {
    // Non-SQLite backing or table absent: alert reads below surface it.
  }
}

function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /unique|constraint/i.test(message)
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')
}

export async function runAlertDelivery(): Promise<AlertRunReport> {
  const emailConfigured = emailDeliveryState(process.env).configured
  const db = await getSafeDb()
  if (!db) return { ...EMPTY, status: 'alert_store_unavailable', emailConfigured }
  if (!isSupabaseConfigured) {
    return { ...EMPTY, status: 'supabase_unconfigured', emailConfigured }
  }

  try {
    await ensureAlertTables(db)
  } catch (error) {
    console.error('[alerts] table provisioning failed:', error)
    return { ...EMPTY, status: 'alert_store_unavailable', emailConfigured }
  }

  const alertRows = await db.priceAlert.findMany({ take: 1000 })
  const alerts: AlertCriteria[] = alertRows
    .filter((row: { active: unknown }) => row.active === true || (row.active as unknown) === 1)
    .map((row: (typeof alertRows)[number]) => ({
      id: row.id,
      email: row.email,
      userId: row.userId,
      zone: row.zone,
      propertyType: row.propertyType,
      minPrice: row.minPrice,
      maxPrice: row.maxPrice,
      minRooms: row.minRooms,
      active: true,
      createdAt:
        row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    }))

  const since = new Date(Date.now() - ALERT_HISTORY_WINDOW_DAYS * 24 * 60 * 60 * 1000)
  const history = await supabase
    .from('property_price_history')
    .select('id,property_id,old_price,new_price,currency,old_currency,changed_at,source')
    .gte('changed_at', since.toISOString())
    .order('changed_at', { ascending: false })
    .limit(ALERT_HISTORY_WINDOW_ROWS)
  if (history.error) {
    if (isPriceHistoryMissingError(history.error)) {
      return {
        ...EMPTY,
        status: 'price_history_unavailable',
        alertsConsidered: alerts.length,
        emailConfigured,
      }
    }
    console.error('[alerts] price history read failed:', history.error.message)
    return {
      ...EMPTY,
      status: 'price_history_unavailable',
      alertsConsidered: alerts.length,
      emailConfigured,
    }
  }

  // Supabase client is untyped (no Database generic), so annotate the
  // history row shape explicitly. (Previously annotated with the PriceAlert
  // row type, which type-checks only where Prisma types are absent and
  // fails in CI where the client is generated.)
  interface PriceHistoryRow {
    id: string | number
    property_id: string | number
    old_price: number | string | null
    new_price: number | string
    currency: string
    old_currency: string | null
    changed_at: string
    source: string
  }
  const events: AlertPriceEvent[] = ((history.data ?? []) as PriceHistoryRow[]).map((row) => ({
    id: String(row.id),
    propertyId: String(row.property_id),
    oldPrice: row.old_price == null ? null : Number(row.old_price),
    newPrice: Number(row.new_price),
    currency: String(row.currency),
    oldCurrency: row.old_currency == null ? null : String(row.old_currency),
    changedAt: String(row.changed_at),
    source: row.source as AlertPriceEvent['source'],
  }))

  const propertyIds = [...new Set(events.map((event) => event.propertyId))]
  const listingsById = new Map<string, AlertListing>()
  if (propertyIds.length > 0) {
    const { data, error } = await supabase
      .from('properties')
      .select('id,slug,title,zone,type,rooms,status')
      .in('id', propertyIds)
      .eq('status', 'PUBLISHED')
    if (error) {
      console.error('[alerts] listing read failed:', error.message)
      return {
        ...EMPTY,
        status: 'price_history_unavailable',
        alertsConsidered: alerts.length,
        eventsConsidered: events.length,
        emailConfigured,
      }
    }
    for (const row of data ?? []) {
      listingsById.set(String(row.id), {
        id: String(row.id),
        slug: String(row.slug),
        title: String(row.title),
        zone: row.zone == null ? null : String(row.zone),
        type: row.type == null ? null : String(row.type),
        rooms: row.rooms == null ? null : Number(row.rooms),
        status: String(row.status),
        // Supabase rows are real listings; demo rows live in mock/D1 legacy
        // data and have no price_history, so they can never reach here.
        isDemo: false,
      })
    }
  }

  const existing = await db.alertNotification.findMany({
    select: { dedupeKey: true },
    take: 5000,
    orderBy: { createdAt: 'desc' },
  })
  const plan = planAlertMatches({
    alerts,
    listingsById,
    events,
    existingDedupeKeys: new Set(existing.map((row: { dedupeKey: string }) => row.dedupeKey)),
  })

  const report: AlertRunReport = {
    ...EMPTY,
    status: 'ok',
    alertsConsidered: alerts.length,
    eventsConsidered: events.length,
    alreadyNotified: plan.alreadyNotified,
    deferredByCap: plan.deferredByCap,
    emailConfigured,
  }

  const localeByEmail = new Map<string, Locale>()
  for (const match of plan.matches) {
    // Profile toggles are real now (slice 8): an opted-out recipient
    // gets no in-app row and no email for this kind. Pre-migration the
    // RPC is missing and the check degrades to prior behaviour.
    const preferenceKey = preferenceKeyForMatchKind(match.kind)
    if (await isEmailOptedOut(supabase, match.alert.email, preferenceKey)) {
      report.optedOutSkipped += 1
      continue
    }
    // Phase 37 email column: in-app row stays (it is the dedupe
    // record), only the email is suppressed.
    const emailOptedOut = await isEmailOptedOut(
      supabase,
      match.alert.email,
      emailPreferenceKey(preferenceKey),
    )
    // Phase 96: quiet hours suppress only the email; RPC grace = off.
    const decision = emailSuppressionDecision({
      emailOptedOut,
      quietHoursEnabled: await fetchQuietHoursEnabled(supabase, match.alert.email),
      emailConfigured,
      now: new Date(),
    })
    const record = suppressionRecord(decision)
    const recipientKey = match.alert.email.toLowerCase()
    let locale = localeByEmail.get(recipientKey)
    if (!locale) {
      locale = await fetchNotificationLocale(supabase, match.alert.email)
      localeByEmail.set(recipientKey, locale)
    }
    const copy = alertNotificationCopy(match, locale)
    let notificationId: string
    try {
      const created = await db.alertNotification.create({
        data: {
          email: match.alert.email.toLowerCase(),
          userId: match.alert.userId ?? null,
          alertId: match.alert.id,
          propertyId: match.listing.id,
          propertySlug: match.listing.slug,
          kind: match.kind,
          title: copy.title,
          message: copy.message,
          dedupeKey: match.dedupeKey,
          emailStatus: record.emailStatus,
          emailError: record.emailError,
        },
      })
      notificationId = created.id
      report.notificationsCreated += 1
    } catch (error) {
      if (isUniqueViolation(error)) {
        report.alreadyNotified += 1
        continue
      }
      console.error('[alerts] notification insert failed:', error)
      continue
    }

    if (decision === 'skipped_opted_out') {
      report.emailsSkippedOptedOut += 1
      continue
    }
    if (decision === 'skipped_quiet_hours') {
      report.emailsSkippedQuietHours += 1
      continue
    }
    if (decision === 'skipped_not_configured') {
      report.emailsSkippedNotConfigured += 1
      continue
    }

    const base = siteUrl()
    const listingPath =
      locale === 'en'
        ? `/en/properties/${match.listing.slug}`
        : `/proprietati/${match.listing.slug}`
    const listingUrl = base ? `${base}${listingPath}` : listingPath
    const result = await notify({
      channel: 'email',
      to: match.alert.email,
      subject: copy.title,
      body: [
        copy.message,
        '',
        fillTemplate(locale, 'alerts.emailViewListing', { url: listingUrl }),
        '',
        t(locale, 'alerts.emailWhyPriceAlert'),
        t(locale, 'alerts.emailDisablePriceAlert'),
      ].join('\n'),
      template: `price_alert_${match.kind}`,
      metadata: { alertId: match.alert.id, propertyId: match.listing.id },
    })

    const emailStatus =
      result.status === 'SENT'
        ? 'SENT'
        : result.status === 'SKIPPED'
          ? 'SKIPPED_NOT_CONFIGURED'
          : 'FAILED'
    if (emailStatus === 'SENT') report.emailsSent += 1
    else if (emailStatus === 'SKIPPED_NOT_CONFIGURED') report.emailsSkippedNotConfigured += 1
    else report.emailsFailed += 1

    try {
      await db.alertNotification.update({
        where: { id: notificationId },
        data: { emailStatus, emailError: result.error ?? null },
      })
    } catch (error) {
      console.error('[alerts] email status update failed:', error)
    }
  }

  await runSavedSearchMatching(db, events, emailConfigured, report)
  return report
}

/**
 * Saved-search matching (Phase 5 slice 4). Saved searches are private
 * rows (RLS own-only), so the runner can read them across users ONLY
 * with a service-role key. Without SUPABASE_SERVICE_ROLE_KEY this is a
 * reported no-op — never an anon read, never a fake "active" state.
 * Notifications reuse the AlertNotification store, dedupe and email
 * honesty; caps are separate from price alerts (documented).
 */
async function runSavedSearchMatching(
  db: Db,
  events: AlertPriceEvent[],
  emailConfigured: boolean,
  report: AlertRunReport,
): Promise<void> {
  const service = createServiceRoleSupabaseClient()
  if (!service) {
    report.savedSearchStatus = 'not_configured'
    return
  }
  try {
    const firstSearchRead = await service
      .from('saved_searches')
      .select('id,user_id,name,filters,alert_preference,created_at')
      .limit(1000)
    // Widened: the legacy retry below returns rows without the column.
    let searchRows: unknown = firstSearchRead.data
    let searchError = firstSearchRead.error
    if (searchError && isShortlistSchemaMissingError(searchError)) {
      // Grace (Phase 23): table present, alert_preference column not yet.
      // Retry legacy; every search keeps its previous 'runner' behaviour
      // and the report says the preference is not enforced yet. If the
      // table itself is missing this fails identically below.
      const legacy = await service
        .from('saved_searches')
        .select('id,user_id,name,filters,created_at')
        .limit(1000)
      if (!legacy.error) {
        report.savedSearchAlertPreferenceMigrationPending = true
        searchRows = legacy.data
        searchError = null
      }
    }
    if (searchError) {
      report.savedSearchStatus = isShortlistSchemaMissingError(searchError)
        ? 'migration_pending'
        : 'error'
      if (report.savedSearchStatus === 'error') {
        console.error('[alerts] saved searches read failed:', searchError.message)
      }
      return
    }

    interface SavedSearchRunnerRow {
      id: string
      user_id: string
      name: string
      filters: unknown
      alert_preference?: string | null
      created_at: string
    }
    const rows = (searchRows ?? []) as SavedSearchRunnerRow[]
    const userIds = [...new Set(rows.map((row) => row.user_id))]
    const emailByUser = new Map<string, string>()
    const prefsByUser = new Map<string, unknown>()
    const localeByUser = new Map<string, Locale>()
    if (userIds.length > 0) {
      const { data: profiles, error: profileError } = await service
        .from('profiles')
        .select('id,email,notification_preferences,display_preferences')
        .in('id', userIds)
      if (profileError) {
        report.savedSearchStatus = 'error'
        console.error('[alerts] profile read failed:', profileError.message)
        return
      }
      interface ProfileRow {
        id: string
        email: string | null
        notification_preferences: unknown
        display_preferences: unknown
      }
      for (const profile of (profiles ?? []) as ProfileRow[]) {
        if (profile.email) emailByUser.set(profile.id, profile.email.toLowerCase())
        prefsByUser.set(profile.id, profile.notification_preferences)
        localeByUser.set(
          profile.id,
          localeFromDisplayPreferences(profile.display_preferences),
        )
      }
    }

    const searches: SavedSearchForRunner[] = []
    for (const row of rows) {
      const email = emailByUser.get(row.user_id)
      const filters = sanitizeSavedSearchFilters(row.filters)
      if (!email || !filters) continue
      searches.push({
        id: row.id,
        userId: row.user_id,
        email,
        name: row.name,
        filters,
        alertPreference: row.alert_preference === 'visit-only' ? 'visit-only' : 'runner',
        createdAt: row.created_at,
      })
    }
    report.savedSearchesConsidered = searches.length
    report.savedSearchStatus = 'ok'
    if (searches.length === 0 || events.length === 0) return

    const propertyIds = [...new Set(events.map((event) => event.propertyId))]
    const { data: listingRows, error: listingError } = await service
      .from('properties')
      .select(
        'id,slug,title,description,address,zone,type,transaction_type,price,currency,area_sqm,rooms,featured,status,lat,lng,virtual_tours(id)',
      )
      .in('id', propertyIds)
      .eq('status', 'PUBLISHED')
    if (listingError) {
      report.savedSearchStatus = 'error'
      console.error('[alerts] saved-search listing read failed:', listingError.message)
      return
    }
    interface ListingRow {
      id: string
      slug: string
      title: string
      description: string | null
      address: string | null
      zone: string | null
      type: string
      transaction_type: string
      price: number | string
      currency: string | null
      area_sqm: number | string | null
      rooms: number | null
      featured: boolean | null
      status: string
      lat: number | string | null
      lng: number | string | null
      virtual_tours: unknown
    }
    const listingsById = new Map<string, SavedSearchListing>()
    for (const row of (listingRows ?? []) as ListingRow[]) {
      listingsById.set(String(row.id), {
        id: String(row.id),
        slug: String(row.slug),
        title: String(row.title),
        description: row.description ?? '',
        address: row.address ?? '',
        zone: row.zone ?? '',
        type: String(row.type),
        transaction: String(row.transaction_type),
        price: Number(row.price),
        currency: row.currency ?? 'EUR',
        areaSqm: Number(row.area_sqm ?? 0),
        rooms: Number(row.rooms ?? 0),
        featured: Boolean(row.featured),
        hasVirtualTour: Array.isArray(row.virtual_tours)
          ? row.virtual_tours.length > 0
          : Boolean(row.virtual_tours),
        status: String(row.status),
        lat: row.lat === null ? null : Number(row.lat),
        lng: row.lng === null ? null : Number(row.lng),
        isDemo: false,
      })
    }

    const existing = await db.alertNotification.findMany({
      select: { dedupeKey: true },
      take: 5000,
      orderBy: { createdAt: 'desc' },
    })
    const plan = planSavedSearchMatches({
      searches,
      listingsById,
      events,
      existingDedupeKeys: new Set(existing.map((row: { dedupeKey: string }) => row.dedupeKey)),
    })
    report.alreadyNotified += plan.alreadyNotified
    report.deferredByCap += plan.deferredByCap
    report.savedSearchVisitOnlySkipped += plan.visitOnlySkipped

    for (const match of plan.matches) {
      const preferenceKey = preferenceKeyForMatchKind(match.kind)
      if (isOptedOut(prefsByUser.get(match.search.userId), preferenceKey)) {
        report.optedOutSkipped += 1
        continue
      }
      const emailOptedOut = isEmailColumnOptedOut(
        prefsByUser.get(match.search.userId),
        preferenceKey,
      )
      // Phase 96: service-role prefs read, so quiet hours apply even
      // before migration 20261231060000 is applied.
      const decision = emailSuppressionDecision({
        emailOptedOut,
        quietHoursEnabled: isQuietHoursEnabled(prefsByUser.get(match.search.userId)),
        emailConfigured,
        now: new Date(),
      })
      const record = suppressionRecord(decision)
      const locale = localeByUser.get(match.search.userId) ?? 'ro'
      const copy = savedSearchNotificationCopy(match, locale)
      let notificationId: string
      try {
        const created = await db.alertNotification.create({
          data: {
            email: match.search.email,
            userId: match.search.userId,
            alertId: `saved-search:${match.search.id}`,
            propertyId: match.listing.id,
            propertySlug: match.listing.slug,
            kind: match.kind,
            title: copy.title,
            message: copy.message,
            dedupeKey: match.dedupeKey,
            emailStatus: record.emailStatus,
            emailError: record.emailError,
          },
        })
        notificationId = created.id
        report.notificationsCreated += 1
        report.savedSearchNotificationsCreated += 1
      } catch (error) {
        if (isUniqueViolation(error)) {
          report.alreadyNotified += 1
          continue
        }
        console.error('[alerts] saved-search notification insert failed:', error)
        continue
      }

      if (decision === 'skipped_opted_out') {
        report.emailsSkippedOptedOut += 1
        continue
      }
      if (decision === 'skipped_quiet_hours') {
        report.emailsSkippedQuietHours += 1
        continue
      }
      if (decision === 'skipped_not_configured') {
        report.emailsSkippedNotConfigured += 1
        continue
      }
      const base = siteUrl()
      const listingPath =
        locale === 'en'
          ? `/en/properties/${match.listing.slug}`
          : `/proprietati/${match.listing.slug}`
      const listingUrl = base ? `${base}${listingPath}` : listingPath
      const result = await notify({
        channel: 'email',
        to: match.search.email,
        subject: copy.title,
        body: [
          copy.message,
          '',
          fillTemplate(locale, 'alerts.emailViewListing', { url: listingUrl }),
          '',
          t(locale, 'alerts.emailWhySavedSearch'),
          t(locale, 'alerts.emailDeleteSavedSearch'),
        ].join('\n'),
        template: match.kind,
        metadata: { savedSearchId: match.search.id, propertyId: match.listing.id },
      })
      const emailStatus =
        result.status === 'SENT'
          ? 'SENT'
          : result.status === 'SKIPPED'
            ? 'SKIPPED_NOT_CONFIGURED'
            : 'FAILED'
      if (emailStatus === 'SENT') report.emailsSent += 1
      else if (emailStatus === 'SKIPPED_NOT_CONFIGURED') report.emailsSkippedNotConfigured += 1
      else report.emailsFailed += 1
      try {
        await db.alertNotification.update({
          where: { id: notificationId },
          data: { emailStatus, emailError: result.error ?? null },
        })
      } catch (error) {
        console.error('[alerts] saved-search email status update failed:', error)
      }
    }
  } catch (error) {
    report.savedSearchStatus = 'error'
    console.error('[alerts] saved-search matching failed:', error)
  }
}
