/**
 * GDPR data export + account-deletion request (Phase 69).
 *
 * Pure logic only: section catalogue, sanitization, manifest building
 * and deletion-request validation. The route
 * (`src/app/api/account/data-export/route.ts`) performs the queries
 * with the caller's own authenticated Supabase client (RLS applies)
 * and an explicit ownership filter per section; it never uses a
 * service-role client.
 *
 * Honesty rules enforced here and in the route:
 * - Every section reports a status. A section whose table/columns are
 *   not migrated yet, or whose query fails, is `unavailable` in the
 *   manifest — never silently empty-as-complete.
 * - A section truncated at the row cap, or served with reduced
 *   columns because a migration is pending, is `partial`.
 * - Secret-shaped fields (hashes, tokens, signing secrets, storage
 *   paths, checksums) are stripped recursively even if a select ever
 *   returns them; API keys / webhooks export metadata only.
 * - Exclusions are stated explicitly in the manifest: other people's
 *   data (deal counterparties' messages, clients in an agent's CRM,
 *   leads), document file contents, browser-local data and
 *   credentials are NOT in the export.
 * - Deletion is a REQUEST record only. Nothing in this phase deletes
 *   an account or any data; the copy says manual review and that
 *   retention / legal holds may apply.
 */

export type ExportSectionKey =
  | 'profile'
  | 'favorites'
  | 'savedSearches'
  | 'notificationPreferences'
  | 'tenantProfile'
  | 'viewings'
  | 'offers'
  | 'dealMessages'
  | 'ownListings'
  | 'documents'
  | 'agentReviews'
  | 'apiKeys'
  | 'webhooks'
  | 'notifications'
  | 'deletionRequests'

export interface ExportSectionDefinition {
  key: ExportSectionKey
  /** Romanian label shown in the manifest. */
  label: string
  /** How the rows are scoped to the authenticated user. */
  scope: string
}

export const EXPORT_SECTIONS: readonly ExportSectionDefinition[] = [
  { key: 'profile', label: 'Profil și preferințe', scope: 'profiles.id = utilizatorul autentificat' },
  { key: 'favorites', label: 'Favorite și listă scurtă', scope: 'client_favorites.user_id = utilizatorul autentificat' },
  { key: 'savedSearches', label: 'Căutări salvate', scope: 'saved_searches.user_id = utilizatorul autentificat' },
  { key: 'notificationPreferences', label: 'Preferințe de notificare (programări)', scope: 'notification_preferences.user_id = utilizatorul autentificat' },
  { key: 'tenantProfile', label: 'Profil de chiriaș', scope: 'tenant_profiles.user_id = utilizatorul autentificat; hash-ul tokenului de partajare este exclus' },
  { key: 'viewings', label: 'Vizionări programate de tine', scope: 'appointments.client_id = utilizatorul autentificat (vizionările clienților tăi, ca agent, sunt excluse)' },
  { key: 'offers', label: 'Oferte create de tine', scope: 'property_offers.created_by = utilizatorul autentificat; numele/e-mailul clientului sunt excluse' },
  { key: 'dealMessages', label: 'Mesaje trimise de tine în dosare', scope: 'deal_messages.sender_id = utilizatorul autentificat; mesajele celorlalte părți sunt excluse' },
  { key: 'ownListings', label: 'Anunțurile tale', scope: 'properties.owner_id = utilizatorul autentificat' },
  { key: 'documents', label: 'Documentele tale (doar metadate)', scope: 'client_documents.user_id = utilizatorul autentificat; conținutul fișierelor, căile de stocare și checksum-urile sunt excluse' },
  { key: 'agentReviews', label: 'Recenzii scrise de tine', scope: 'agent_reviews.reviewer_id = utilizatorul autentificat; notele interne de moderare sunt excluse' },
  { key: 'apiKeys', label: 'Chei API (doar metadate)', scope: 'agent_api_keys.agent_id = utilizatorul autentificat; hash-ul cheii este exclus' },
  { key: 'webhooks', label: 'Webhook-uri (doar metadate)', scope: 'agent_webhooks.agent_id = utilizatorul autentificat; secretul de semnare este exclus' },
  { key: 'notifications', label: 'Notificări în aplicație', scope: 'AlertNotification.email = e-mailul contului autentificat' },
  { key: 'deletionRequests', label: 'Cererile tale de ștergere', scope: 'account_deletion_requests.user_id = utilizatorul autentificat' },
]

/** What is deliberately NOT in the export, stated in every manifest. */
export const EXPORT_EXCLUSIONS: readonly string[] = [
  'Datele altor persoane: mesajele celorlalte părți din dosarele de tranzacție, clienții și lead-urile din CRM-ul unui agent, vizionările programate de clienții tăi.',
  'Conținutul fișierelor din documente (doar metadatele sunt incluse), căile de stocare și checksum-urile.',
  'Secrete și credențiale: parole, hash-uri de chei API, secrete de semnare webhook, tokenuri de partajare sau de calendar.',
  'Datele păstrate doar în browserul tău (localStorage): căutări recente, favorite nesincronizate, preferințe de afișare locale.',
  'Înregistrările din formularele publice (contact, newsletter) și lead-urile trimise fără cont; acestea nu sunt legate de contul tău și se cer separat, prin datele de contact oficiale.',
  'Jurnalele administrative despre acțiunile altora și notele interne de moderare.',
]

export type ExportSectionStatus = 'ok' | 'partial' | 'unavailable'

export interface ExportSectionResult {
  key: ExportSectionKey
  status: ExportSectionStatus
  /** Rows included; 0 when unavailable (never presented as complete). */
  count: number
  /** Human-readable reason for partial/unavailable, Romanian. */
  note?: string
}

export interface ExportManifest {
  generatedAt: string
  formatVersion: 1
  /** True only when every section is `ok`. */
  complete: boolean
  sections: Array<ExportSectionResult & { label: string; scope: string }>
  exclusions: readonly string[]
  notice: string
}

export const EXPORT_NOTICE =
  'Acest fișier conține doar datele contului autentificat, colectate la momentul generării. ' +
  'Secțiunile marcate „unavailable” sau „partial” în manifest nu sunt complete. ' +
  'Informațiile sunt generale și nu reprezintă consultanță juridică.'

export function buildExportManifest(
  results: readonly ExportSectionResult[],
  generatedAt: string,
): ExportManifest {
  const byKey = new Map<ExportSectionKey, ExportSectionResult>()
  for (const result of results) byKey.set(result.key, result)
  const sections = EXPORT_SECTIONS.map((definition) => {
    const result = byKey.get(definition.key)
    // A section the route forgot to run is unavailable, never ok-empty.
    const resolved: ExportSectionResult = result ?? {
      key: definition.key,
      status: 'unavailable',
      count: 0,
      note: 'Secțiunea nu a putut fi colectată.',
    }
    return { ...resolved, label: definition.label, scope: definition.scope }
  })
  return {
    generatedAt,
    formatVersion: 1,
    complete: sections.every((section) => section.status === 'ok'),
    sections,
    exclusions: EXPORT_EXCLUSIONS,
    notice: EXPORT_NOTICE,
  }
}

/**
 * Field names that must never leave in an export, matched
 * case-insensitively anywhere in a row (nested objects included).
 * `key_prefix` is deliberately allowed: it is display metadata the
 * account UI already shows, not a credential.
 */
const SECRET_FIELD_PATTERN =
  /(hash|secret|password|passwd|token|checksum|storage_path|private_key|api_key(?!_prefix)|signing)/i

export function isSecretFieldName(name: string): boolean {
  if (name === 'key_prefix') return false
  return SECRET_FIELD_PATTERN.test(name)
}

/** Recursively strip secret-shaped fields; returns a new value. */
export function sanitizeExportValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => sanitizeExportValue(item))
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (isSecretFieldName(key)) continue
      clean[key] = sanitizeExportValue(entry)
    }
    return clean
  }
  return value
}

export function sanitizeExportRows<T>(rows: readonly T[]): unknown[] {
  return rows.map((row) => sanitizeExportValue(row))
}

/** True when a PostgREST error means table/column not migrated yet. */
export function isMissingSchemaError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code === '42P01' || error.code === '42703' || error.code === 'PGRST205' || error.code === 'PGRST204') {
    return true
  }
  const message = error.message ?? ''
  return /does not exist|schema cache|Could not find the table/i.test(message)
}

export const EXPORT_ROW_LIMIT = 1000

// ---------------------------------------------------------------------------
// Deletion request (request only — this code deletes nothing)
// ---------------------------------------------------------------------------

/** Exact phrase the user must type; compared case/diacritic-insensitively. */
export const DELETION_CONFIRMATION_PHRASE = 'ȘTERGE CONTUL'

export const DELETION_REQUEST_NOTICE =
  'Aceasta este o cerere de ștergere, nu o ștergere efectuată. Contul și datele tale ' +
  'rămân active până la verificarea manuală a cererii. Pot exista obligații legale de ' +
  'păstrare sau rețineri legale care amână ori limitează ștergerea anumitor date; ' +
  'vei fi informat(ă) despre rezultat prin e-mailul contului. Informațiile sunt ' +
  'generale și nu reprezintă consultanță juridică.'

export interface DeletionRequestInput {
  confirmation: unknown
  reason: unknown
}

export type DeletionRequestValidation =
  | { ok: true; reason: string | null }
  | { ok: false; error: string }

function foldForComparison(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
}

export function validateDeletionRequest(input: DeletionRequestInput): DeletionRequestValidation {
  if (
    typeof input.confirmation !== 'string' ||
    foldForComparison(input.confirmation) !== foldForComparison(DELETION_CONFIRMATION_PHRASE)
  ) {
    return {
      ok: false,
      error: `Scrie exact „${DELETION_CONFIRMATION_PHRASE}” pentru a confirma cererea.`,
    }
  }
  if (input.reason === undefined || input.reason === null || input.reason === '') {
    return { ok: true, reason: null }
  }
  if (typeof input.reason !== 'string') {
    return { ok: false, error: 'Motivul trebuie să fie text.' }
  }
  const reason = input.reason.trim()
  if (reason.length > 1000) {
    return { ok: false, error: 'Motivul poate avea cel mult 1000 de caractere.' }
  }
  return { ok: true, reason: reason || null }
}

export type DeletionRequestStatus = 'PENDING' | 'IN_REVIEW' | 'COMPLETED' | 'REJECTED'

export const DELETION_STATUS_LABELS: Record<DeletionRequestStatus, string> = {
  PENDING: 'În așteptarea verificării manuale',
  IN_REVIEW: 'În verificare manuală',
  COMPLETED: 'Finalizată de echipa HQS',
  REJECTED: 'Respinsă după verificare',
}
