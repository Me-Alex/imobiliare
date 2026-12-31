/**
 * Listing moderation (Phase 82): report-a-listing, admin takedown with
 * reason, owner/agent appeal.
 *
 * Inventory: before this phase there was no listing report, takedown or
 * appeal surface at all — only agent-review moderation (Phase 13) and
 * the admin dashboard's generic property status edit (UPDATE_PROPERTY
 * audit action). Nothing here claims automated detection: a report is
 * a human's claim, takedown/restore are human admin decisions with a
 * recorded reason, and every transition is audit-logged by database
 * trigger (migration 20261231040000, queued) into admin_audit_log.
 * Free-text reasons stay in the report row (admin/owner-readable via
 * RLS), never in the audit viewer details.
 *
 * States: OPEN → DISMISSED | ACTIONED (taken down) → APPEALED →
 * RESTORED | ACTIONED (appeal rejected, stays down). No other moves.
 */

export const REPORT_CATEGORIES = [
  'indisponibil',
  'pret-gresit',
  'informatii-false',
  'fotografii-neconforme',
  'duplicat',
  'altul',
] as const
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]

export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  indisponibil: 'Proprietatea nu mai este disponibilă',
  'pret-gresit': 'Preț greșit sau înșelător',
  'informatii-false': 'Informații false sau incomplete',
  'fotografii-neconforme': 'Fotografii care nu corespund proprietății',
  duplicat: 'Anunț duplicat',
  altul: 'Alt motiv',
}

export type ReportStatus =
  | 'OPEN'
  | 'DISMISSED'
  | 'ACTIONED'
  | 'APPEALED'
  | 'RESTORED'

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  OPEN: 'În așteptarea verificării',
  DISMISSED: 'Respins după verificare',
  ACTIONED: 'Anunț retras de administrator',
  APPEALED: 'Contestație în verificare',
  RESTORED: 'Anunț republicat după contestație',
}

export type AdminModerationAction = 'dismiss' | 'takedown' | 'restore' | 'reject_appeal'

const TRANSITIONS: Record<AdminModerationAction, { from: ReportStatus[]; to: ReportStatus }> = {
  dismiss: { from: ['OPEN'], to: 'DISMISSED' },
  takedown: { from: ['OPEN'], to: 'ACTIONED' },
  restore: { from: ['ACTIONED', 'APPEALED'], to: 'RESTORED' },
  reject_appeal: { from: ['APPEALED'], to: 'ACTIONED' },
}

export function moderationTransition(
  current: string,
  action: string,
): { ok: true; next: ReportStatus } | { ok: false; error: string } {
  const transition = TRANSITIONS[action as AdminModerationAction]
  if (!transition) return { ok: false, error: 'Acțiune de moderare necunoscută.' }
  if (!transition.from.includes(current as ReportStatus)) {
    return {
      ok: false,
      error: `Acțiunea nu este posibilă din starea curentă (${REPORT_STATUS_LABELS[current as ReportStatus] ?? current}).`,
    }
  }
  return { ok: true, next: transition.to }
}

/** Appeal is possible exactly once per takedown, from ACTIONED. */
export function canAppeal(status: string): boolean {
  return status === 'ACTIONED'
}

export interface ReportInput {
  category: ReportCategory
  details: string | null
}

export function validateReport(input: {
  category?: unknown
  details?: unknown
}): { ok: true; value: ReportInput } | { ok: false; error: string } {
  if (!REPORT_CATEGORIES.includes(input.category as ReportCategory)) {
    return { ok: false, error: 'Alege un motiv valid pentru raportare.' }
  }
  const details = typeof input.details === 'string' ? input.details.trim() : ''
  if (details.length > 1000) {
    return { ok: false, error: 'Detaliile pot avea cel mult 1000 de caractere.' }
  }
  if (input.category === 'altul' && details.length < 10) {
    return { ok: false, error: 'Pentru „Alt motiv”, descrie problema în cel puțin 10 caractere.' }
  }
  return { ok: true, value: { category: input.category as ReportCategory, details: details || null } }
}

export function validateReason(
  value: unknown,
  label: string,
): { ok: true; reason: string } | { ok: false; error: string } {
  const reason = typeof value === 'string' ? value.trim() : ''
  if (reason.length < 10) {
    return { ok: false, error: `${label} trebuie explicat în cel puțin 10 caractere; motivul rămâne înregistrat.` }
  }
  if (reason.length > 1000) {
    return { ok: false, error: `${label} poate avea cel mult 1000 de caractere.` }
  }
  return { ok: true, reason }
}

/** Pre-migration grace: moderation table/columns absent. */
export function isModerationSchemaMissingError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false
  if (['42P01', '42703', 'PGRST204', 'PGRST205', '42883'].includes(error.code ?? '')) return true
  return /listing_reports|moderation_taken_down|appeal_listing_report/i.test(error.message ?? '')
    && /does not exist|schema cache|could not find/i.test(error.message ?? '')
}
