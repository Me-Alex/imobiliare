/**
 * Tenant (renter application) profile — Phase 44, pure logic.
 *
 * Privacy model, by construction:
 * - Private by default: `shareEnabled` starts false and `sharedFields`
 *   starts empty. Nothing is shared until the owner both selects fields
 *   AND generates a share link.
 * - Field-level opt-in: the shared view is built only from the explicit
 *   `sharedFields` list. Email and phone are shareable keys like any
 *   other and appear ONLY when the owner explicitly includes them —
 *   they are never added implicitly, and the DB RPC mirrors this.
 * - Defense in depth: `normalizeSharedTenantProfile` re-filters an RPC
 *   row through its own `shared_fields`, so even a future RPC change
 *   that returned extra columns could not surface unselected fields.
 * - No invented verification: every value is self-declared by the
 *   renter. There is no verified badge, no trust score and no ranking;
 *   completeness is just "fields filled / fields total".
 * - Share link: bearer token (`hqs_tenant_…`, 32 random bytes), only
 *   its SHA-256 hash is stored (migration 20261230060000), shown once,
 *   revocable by disabling sharing or rotating the token, optionally
 *   expiring. Anyone holding the link sees the selected fields —
 *   the UI says exactly that.
 */

export const EMPLOYMENT_STATUSES = [
  'employed',
  'self_employed',
  'student',
  'retired',
  'other',
] as const
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number]

export const EMPLOYMENT_LABELS: Record<EmploymentStatus, string> = {
  employed: 'Angajat',
  self_employed: 'Independent / PFA / SRL',
  student: 'Student',
  retired: 'Pensionar',
  other: 'Altă situație',
}

/** Self-declared net monthly income bands, EUR. Bands, never exact pay. */
export const INCOME_BANDS = [
  'under_1000',
  '1000_2000',
  '2000_3500',
  '3500_5000',
  'over_5000',
] as const
export type IncomeBand = (typeof INCOME_BANDS)[number]

export const INCOME_BAND_LABELS: Record<IncomeBand, string> = {
  under_1000: 'Sub 1.000 € / lună',
  '1000_2000': '1.000–2.000 € / lună',
  '2000_3500': '2.000–3.500 € / lună',
  '3500_5000': '3.500–5.000 € / lună',
  over_5000: 'Peste 5.000 € / lună',
}

export const BUDGET_CURRENCIES = ['EUR', 'RON'] as const
export type BudgetCurrency = (typeof BUDGET_CURRENCIES)[number]

/**
 * Every key the owner may explicitly opt into sharing. `email`/`phone`
 * are in this list deliberately: including them is possible, but only
 * as an explicit, separate choice — never a side effect of sharing.
 */
export const SHAREABLE_FIELDS = [
  'name',
  'intro',
  'household',
  'pets',
  'smoking',
  'employment',
  'occupation',
  'incomeBand',
  'budget',
  'moveIn',
  'leaseTerm',
  'zones',
  'references',
  'email',
  'phone',
] as const
export type ShareableField = (typeof SHAREABLE_FIELDS)[number]

export const SHAREABLE_FIELD_LABELS: Record<ShareableField, string> = {
  name: 'Numele complet',
  intro: 'Prezentarea',
  household: 'Numărul de persoane',
  pets: 'Animale de companie',
  smoking: 'Fumător / nefumător',
  employment: 'Situația profesională',
  occupation: 'Ocupația',
  incomeBand: 'Intervalul de venit declarat',
  budget: 'Bugetul lunar maxim',
  moveIn: 'Data dorită de mutare',
  leaseTerm: 'Durata dorită a contractului',
  zones: 'Zonele preferate',
  references: 'Nota despre referințe',
  email: 'Adresa de e-mail',
  phone: 'Numărul de telefon',
}

/** Fields the "basic set" button selects — contact data excluded. */
export const BASIC_SHARE_FIELDS: readonly ShareableField[] = [
  'name',
  'intro',
  'household',
  'employment',
  'budget',
  'moveIn',
  'leaseTerm',
  'zones',
]

export const TENANT_INTRO_MAX = 1000
export const TENANT_OCCUPATION_MAX = 120
export const TENANT_REFERENCES_MAX = 300
export const TENANT_ZONES_MAX = 10
export const TENANT_ZONE_MAX = 60

export interface TenantProfile {
  intro: string
  householdSize: number | null
  hasPets: boolean | null
  smoking: boolean | null
  employmentStatus: EmploymentStatus | null
  occupation: string
  incomeBand: IncomeBand | null
  monthlyBudgetMax: number | null
  budgetCurrency: BudgetCurrency
  /** YYYY-MM-DD or ''. */
  moveInDate: string
  leaseTermMonths: number | null
  preferredZones: string[]
  referencesNote: string
  shareEnabled: boolean
  sharedFields: ShareableField[]
  /** ISO instant or null = no expiry chosen. */
  shareExpiresAt: string | null
  /** True when a share token hash is stored (raw token never is). */
  hasShareToken: boolean
  updatedAt: string | null
}

export function emptyTenantProfile(): TenantProfile {
  return {
    intro: '',
    householdSize: null,
    hasPets: null,
    smoking: null,
    employmentStatus: null,
    occupation: '',
    incomeBand: null,
    monthlyBudgetMax: null,
    budgetCurrency: 'EUR',
    moveInDate: '',
    leaseTermMonths: null,
    preferredZones: [],
    referencesNote: '',
    shareEnabled: false,
    sharedFields: [],
    shareExpiresAt: null,
    hasShareToken: false,
    updatedAt: null,
  }
}

/** Explicit row shape from public.tenant_profiles; no inferred types. */
export interface TenantProfileRow {
  user_id?: unknown
  intro?: unknown
  household_size?: unknown
  has_pets?: unknown
  smoking?: unknown
  employment_status?: unknown
  occupation?: unknown
  income_band?: unknown
  monthly_budget_max?: unknown
  budget_currency?: unknown
  move_in_date?: unknown
  lease_term_months?: unknown
  preferred_zones?: unknown
  references_note?: unknown
  share_enabled?: unknown
  shared_fields?: unknown
  share_expires_at?: unknown
  share_token_hash?: unknown
  updated_at?: unknown
}

function textOrEmpty(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function intInRange(value: unknown, min: number, max: number): number | null {
  const parsed = typeof value === 'string' ? Number(value) : value
  return typeof parsed === 'number' &&
    Number.isInteger(parsed) &&
    parsed >= min &&
    parsed <= max
    ? parsed
    : null
}

function boolOrNull(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

export function normalizeSharedFields(value: unknown): ShareableField[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<ShareableField>()
  for (const item of value) {
    if (
      typeof item === 'string' &&
      (SHAREABLE_FIELDS as readonly string[]).includes(item)
    ) {
      seen.add(item as ShareableField)
    }
  }
  // Stable canonical order, whatever order the row stored.
  return SHAREABLE_FIELDS.filter((field) => seen.has(field))
}

export function normalizeZones(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : []
  const seen = new Set<string>()
  const zones: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const zone = item.replace(/\s+/g, ' ').trim().slice(0, TENANT_ZONE_MAX)
    const key = zone.toLowerCase()
    if (!zone || seen.has(key)) continue
    seen.add(key)
    zones.push(zone)
    if (zones.length >= TENANT_ZONES_MAX) break
  }
  return zones
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function isValidMoveInDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function normalizeTenantProfile(row: TenantProfileRow): TenantProfile {
  const budget =
    typeof row.monthly_budget_max === 'string'
      ? Number(row.monthly_budget_max)
      : row.monthly_budget_max
  const moveIn = typeof row.move_in_date === 'string' ? row.move_in_date.slice(0, 10) : ''
  return {
    intro: textOrEmpty(row.intro, TENANT_INTRO_MAX),
    householdSize: intInRange(row.household_size, 1, 20),
    hasPets: boolOrNull(row.has_pets),
    smoking: boolOrNull(row.smoking),
    employmentStatus: (EMPLOYMENT_STATUSES as readonly string[]).includes(
      row.employment_status as string,
    )
      ? (row.employment_status as EmploymentStatus)
      : null,
    occupation: textOrEmpty(row.occupation, TENANT_OCCUPATION_MAX),
    incomeBand: (INCOME_BANDS as readonly string[]).includes(row.income_band as string)
      ? (row.income_band as IncomeBand)
      : null,
    monthlyBudgetMax:
      typeof budget === 'number' && Number.isFinite(budget) && budget > 0 && budget <= 100_000
        ? budget
        : null,
    budgetCurrency: row.budget_currency === 'RON' ? 'RON' : 'EUR',
    moveInDate: isValidMoveInDate(moveIn) ? moveIn : '',
    leaseTermMonths: intInRange(row.lease_term_months, 1, 120),
    preferredZones: normalizeZones(row.preferred_zones),
    referencesNote: textOrEmpty(row.references_note, TENANT_REFERENCES_MAX),
    shareEnabled: row.share_enabled === true,
    sharedFields: normalizeSharedFields(row.shared_fields),
    shareExpiresAt:
      typeof row.share_expires_at === 'string' && row.share_expires_at
        ? row.share_expires_at
        : null,
    hasShareToken:
      typeof row.share_token_hash === 'string' && /^[0-9a-f]{64}$/.test(row.share_token_hash),
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
  }
}

/** Draft validation; keys are TenantProfile field names, values RO copy. */
export function validateTenantProfile(
  profile: TenantProfile,
): Partial<Record<keyof TenantProfile, string>> {
  const errors: Partial<Record<keyof TenantProfile, string>> = {}
  if (profile.intro.length > TENANT_INTRO_MAX)
    errors.intro = `Prezentarea poate avea cel mult ${TENANT_INTRO_MAX} de caractere.`
  if (
    profile.householdSize !== null &&
    (!Number.isInteger(profile.householdSize) ||
      profile.householdSize < 1 ||
      profile.householdSize > 20)
  )
    errors.householdSize = 'Numărul de persoane trebuie să fie între 1 și 20.'
  if (profile.occupation.length > TENANT_OCCUPATION_MAX)
    errors.occupation = `Ocupația poate avea cel mult ${TENANT_OCCUPATION_MAX} de caractere.`
  if (
    profile.monthlyBudgetMax !== null &&
    (!Number.isFinite(profile.monthlyBudgetMax) ||
      profile.monthlyBudgetMax <= 0 ||
      profile.monthlyBudgetMax > 100_000)
  )
    errors.monthlyBudgetMax = 'Bugetul trebuie să fie un număr pozitiv (max. 100.000).'
  if (profile.moveInDate && !isValidMoveInDate(profile.moveInDate))
    errors.moveInDate = 'Data de mutare nu este o dată validă.'
  if (
    profile.leaseTermMonths !== null &&
    (!Number.isInteger(profile.leaseTermMonths) ||
      profile.leaseTermMonths < 1 ||
      profile.leaseTermMonths > 120)
  )
    errors.leaseTermMonths = 'Durata contractului trebuie să fie între 1 și 120 de luni.'
  if (profile.preferredZones.length > TENANT_ZONES_MAX)
    errors.preferredZones = `Poți adăuga cel mult ${TENANT_ZONES_MAX} zone.`
  if (profile.referencesNote.length > TENANT_REFERENCES_MAX)
    errors.referencesNote = `Nota poate avea cel mult ${TENANT_REFERENCES_MAX} de caractere.`
  return errors
}

/** Core fields counted for completeness — filled/total, never a score. */
const COMPLETENESS_CHECKS: readonly ((p: TenantProfile) => boolean)[] = [
  (p) => p.intro.trim().length > 0,
  (p) => p.householdSize !== null,
  (p) => p.employmentStatus !== null,
  (p) => p.monthlyBudgetMax !== null,
  (p) => p.moveInDate !== '',
  (p) => p.leaseTermMonths !== null,
  (p) => p.preferredZones.length > 0,
]

export function tenantProfileCompleteness(profile: TenantProfile): {
  filled: number
  total: number
} {
  return {
    filled: COMPLETENESS_CHECKS.filter((check) => check(profile)).length,
    total: COMPLETENESS_CHECKS.length,
  }
}

export interface TenantContact {
  name: string
  email: string
  phone: string
}

export interface SharedTenantEntry {
  field: ShareableField
  label: string
  value: string
}

function formatBudget(profile: TenantProfile): string | null {
  if (profile.monthlyBudgetMax === null) return null
  const amount = profile.monthlyBudgetMax.toLocaleString('ro-RO', {
    maximumFractionDigits: 0,
  })
  return `până la ${amount} ${profile.budgetCurrency === 'EUR' ? '€' : 'lei'} / lună`
}

function fieldValue(
  field: ShareableField,
  profile: TenantProfile,
  contact: TenantContact,
): string | null {
  switch (field) {
    case 'name':
      return contact.name.trim() || null
    case 'intro':
      return profile.intro.trim() || null
    case 'household':
      return profile.householdSize === null
        ? null
        : profile.householdSize === 1
          ? '1 persoană'
          : `${profile.householdSize} persoane`
    case 'pets':
      return profile.hasPets === null
        ? null
        : profile.hasPets
          ? 'Are animale de companie'
          : 'Fără animale de companie'
    case 'smoking':
      return profile.smoking === null
        ? null
        : profile.smoking
          ? 'Fumător'
          : 'Nefumător'
    case 'employment':
      return profile.employmentStatus
        ? EMPLOYMENT_LABELS[profile.employmentStatus]
        : null
    case 'occupation':
      return profile.occupation.trim() || null
    case 'incomeBand':
      return profile.incomeBand ? INCOME_BAND_LABELS[profile.incomeBand] : null
    case 'budget':
      return formatBudget(profile)
    case 'moveIn':
      return profile.moveInDate || null
    case 'leaseTerm':
      return profile.leaseTermMonths === null
        ? null
        : profile.leaseTermMonths === 1
          ? '1 lună'
          : `${profile.leaseTermMonths} luni`
    case 'zones':
      return profile.preferredZones.length ? profile.preferredZones.join(', ') : null
    case 'references':
      return profile.referencesNote.trim() || null
    case 'email':
      return contact.email.trim() || null
    case 'phone':
      return contact.phone.trim() || null
  }
}

/**
 * The one door from a private profile to what a share-link recipient
 * sees: only explicitly selected fields, only when they have a value.
 * Selected-but-empty fields are reported separately so the owner
 * preview can say they will simply not appear.
 */
export function buildSharedTenantView(
  profile: TenantProfile,
  contact: TenantContact,
  sharedFields: readonly ShareableField[] = profile.sharedFields,
): { entries: SharedTenantEntry[]; selectedButEmpty: ShareableField[] } {
  const selected = normalizeSharedFields([...sharedFields])
  const entries: SharedTenantEntry[] = []
  const selectedButEmpty: ShareableField[] = []
  for (const field of selected) {
    const value = fieldValue(field, profile, contact)
    if (value === null) selectedButEmpty.push(field)
    else entries.push({ field, label: SHAREABLE_FIELD_LABELS[field], value })
  }
  return { entries, selectedButEmpty }
}

/** Explicit row shape from shared_tenant_profile(); no inferred types. */
export interface SharedTenantProfileRow extends TenantProfileRow {
  name?: unknown
  email?: unknown
  phone?: unknown
}

/**
 * Normalize an RPC row into the recipient view, re-applying the
 * field filter client-side. Returns null when sharing is off, expired
 * (per the row), or no selected field has a value — the public page
 * then shows the same neutral "link inactive" state for all cases,
 * so it cannot be used to probe which case applies.
 */
export function normalizeSharedTenantProfile(
  row: SharedTenantProfileRow,
  now: Date = new Date(),
): { entries: SharedTenantEntry[] } | null {
  const profile = normalizeTenantProfile(row)
  if (!profile.shareEnabled || profile.sharedFields.length === 0) return null
  if (profile.shareExpiresAt && new Date(profile.shareExpiresAt) <= now) return null
  const contact: TenantContact = {
    name: textOrEmpty(row.name, 120),
    email: textOrEmpty(row.email, 254),
    phone: textOrEmpty(row.phone, 40),
  }
  const { entries } = buildSharedTenantView(profile, contact)
  return entries.length ? { entries } : null
}

export type TenantShareState =
  | 'disabled'
  | 'no_fields'
  | 'no_token'
  | 'expired'
  | 'active'

export function tenantShareState(
  profile: TenantProfile,
  now: Date = new Date(),
): TenantShareState {
  if (!profile.shareEnabled) return 'disabled'
  if (profile.sharedFields.length === 0) return 'no_fields'
  if (!profile.hasShareToken) return 'no_token'
  if (profile.shareExpiresAt && new Date(profile.shareExpiresAt) <= now)
    return 'expired'
  return 'active'
}

export const SHARE_EXPIRY_OPTIONS = [
  { days: 7, label: '7 zile' },
  { days: 30, label: '30 de zile' },
  { days: 90, label: '90 de zile' },
  { days: null, label: 'Fără expirare' },
] as const

export function shareExpiryFromDays(days: number | null, now: Date = new Date()): string | null {
  if (days === null) return null
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString()
}

export const TENANT_SHARE_TOKEN_PREFIX = 'hqs_tenant_'
/** 32 random bytes, base64url without padding = 43 chars. */
export const TENANT_SHARE_TOKEN_BYTES = 32

const TOKEN_PATTERN = /^hqs_tenant_[A-Za-z0-9_-]{43}$/

export function isTenantShareTokenFormat(token: string): boolean {
  return TOKEN_PATTERN.test(token)
}

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Randomness injectable for tests; default is WebCrypto. */
export function generateTenantShareToken(
  randomBytes: (length: number) => Uint8Array = (length) =>
    crypto.getRandomValues(new Uint8Array(length)),
): string {
  const bytes = randomBytes(TENANT_SHARE_TOKEN_BYTES)
  if (bytes.length !== TENANT_SHARE_TOKEN_BYTES) {
    throw new Error('Tenant share token needs exactly 32 random bytes.')
  }
  return TENANT_SHARE_TOKEN_PREFIX + base64Url(bytes)
}

/** SHA-256 hex of the raw token — the only form ever stored. */
export async function hashTenantShareToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function tenantSharePath(token: string): string {
  return `/profil-chirias/${token}`
}

/** Table/RPC absent (migration not applied) vs a real failure. */
export function isTenantProfileMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  const message = typeof record.message === 'string' ? record.message : ''
  return (
    record.code === '42P01' ||
    record.code === 'PGRST205' ||
    record.code === 'PGRST202' ||
    record.code === '42883' ||
    /tenant_profiles|shared_tenant_profile/.test(message)
  )
}

export const TENANT_PROFILE_HONESTY =
  'Toate datele sunt declarate de tine și nu sunt verificate de HQS: ' +
  'nu există insignă de verificare, scor sau clasament. Profilul este ' +
  'privat implicit; prin linkul de partajare se văd doar câmpurile pe ' +
  'care le bifezi explicit. E-mailul și telefonul nu sunt incluse ' +
  'decât dacă le bifezi separat. Oricine are linkul vede câmpurile ' +
  'selectate, până îl dezactivezi, îl regenerezi sau expiră.'
