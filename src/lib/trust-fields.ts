/**
 * Listing trust fields (Phase 5 slice 1) — the declared transparency data
 * behind the buyer-facing checklist in `listing-trust.ts`.
 *
 * Canonical names are the camelCase extended fields that module already
 * read (`commissionPercent`, `monthlyCosts`, `energyClass`,
 * `cadastralNumber`, `verifiedAt`, …); Supabase columns are the snake_case
 * mirrors added by `supabase/migrations/20261228120000_property_trust_fields.sql`.
 *
 * Honesty rules enforced here and in the database:
 * - A declared value is only "declarat". "Verificat" additionally requires
 *   `trustVerificationStatus = 'VERIFIED'` and a `verifiedAt` date, which
 *   only an admin can set (API action + DB trigger).
 * - Validation rejects verification fields from owner/agent input.
 * - Pre-migration, the columns do not exist: selects/writes detect the
 *   missing-column error and fall back to the pre-Phase-5 shape, so the UI
 *   keeps showing honest absence instead of crashing.
 */

export const RESPONSIBLE_ROLES = ['OWNER', 'AGENT'] as const
export type ResponsibleRole = (typeof RESPONSIBLE_ROLES)[number]

export const COMMISSION_TYPES = ['PERCENT', 'FIXED', 'NONE'] as const
export type CommissionType = (typeof COMMISSION_TYPES)[number]

export const COMMISSION_PAYERS = ['BUYER', 'SELLER', 'SHARED', 'TENANT', 'LANDLORD'] as const
export type CommissionPayer = (typeof COMMISSION_PAYERS)[number]

export const ENERGY_CLASSES = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const
export type EnergyClass = (typeof ENERGY_CLASSES)[number]

export const CADASTRE_STATUSES = ['REGISTERED', 'PENDING', 'NOT_REGISTERED'] as const
export type CadastreStatus = (typeof CADASTRE_STATUSES)[number]

export const DOCUMENTS_STATUSES = ['AVAILABLE', 'PARTIAL', 'NOT_AVAILABLE'] as const
export type DocumentsStatus = (typeof DOCUMENTS_STATUSES)[number]

export const TRUST_VERIFICATION_STATUSES = ['UNVERIFIED', 'VERIFIED', 'REJECTED'] as const
export type TrustVerificationStatus = (typeof TRUST_VERIFICATION_STATUSES)[number]

export const TRUST_CURRENCIES = ['EUR', 'RON'] as const
export type TrustCurrency = (typeof TRUST_CURRENCIES)[number]

/**
 * Rental terms (Phase 21) — declared conditions of a rental listing:
 * deposit, rent paid in advance, minimum lease term, whether utilities
 * are included in the rent, furnishing, availability and pets. Same
 * honesty model as the rest of this module: null = not published, a
 * declared 0 deposit means "fără garanție", and nothing is inferred
 * from the description text. Columns arrive with migration
 * 20261229070000_rental_trust_fields.sql (12th in the apply queue).
 */
export const RENTAL_UTILITIES_STATUSES = ['INCLUDED', 'PARTIALLY_INCLUDED', 'EXCLUDED'] as const
export type RentalUtilitiesStatus = (typeof RENTAL_UTILITIES_STATUSES)[number]

export const RENTAL_FURNISHED_STATUSES = ['FURNISHED', 'PARTIALLY_FURNISHED', 'UNFURNISHED'] as const
export type RentalFurnishedStatus = (typeof RENTAL_FURNISHED_STATUSES)[number]

export const RESPONSIBLE_ROLE_LABELS: Record<ResponsibleRole, string> = {
  OWNER: 'proprietar',
  AGENT: 'agent',
}

export const COMMISSION_TYPE_LABELS: Record<CommissionType, string> = {
  PERCENT: 'Procent din preț',
  FIXED: 'Sumă fixă',
  NONE: 'Fără comision',
}

export const COMMISSION_PAYER_LABELS: Record<CommissionPayer, string> = {
  BUYER: 'cumpărătorul',
  SELLER: 'vânzătorul',
  SHARED: 'ambele părți',
  TENANT: 'chiriașul',
  LANDLORD: 'proprietarul',
}

export const CADASTRE_STATUS_LABELS: Record<CadastreStatus, string> = {
  REGISTERED: 'Intabulat în cartea funciară',
  PENDING: 'Intabulare în curs',
  NOT_REGISTERED: 'Neintabulat',
}

export const DOCUMENTS_STATUS_LABELS: Record<DocumentsStatus, string> = {
  AVAILABLE: 'Documentele sunt declarate disponibile',
  PARTIAL: 'Documentele sunt declarate parțial disponibile',
  NOT_AVAILABLE: 'Documentele nu sunt încă disponibile',
}

export const RENTAL_UTILITIES_LABELS: Record<RentalUtilitiesStatus, string> = {
  INCLUDED: 'Utilitățile sunt incluse în chirie',
  PARTIALLY_INCLUDED: 'O parte din utilități sunt incluse în chirie',
  EXCLUDED: 'Utilitățile se plătesc separat de chirie',
}

export const RENTAL_FURNISHED_LABELS: Record<RentalFurnishedStatus, string> = {
  FURNISHED: 'Mobilat',
  PARTIALLY_FURNISHED: 'Parțial mobilat',
  UNFURNISHED: 'Nemobilat',
}

export const TRUST_VERIFICATION_LABELS: Record<TrustVerificationStatus, string> = {
  UNVERIFIED: 'Neverificat administrativ',
  VERIFIED: 'Verificat administrativ',
  REJECTED: 'Verificare respinsă',
}

/** Declared trust data as exposed on the public Property shape. */
export interface PropertyTrustFields {
  responsibleName?: string | null
  responsibleRole?: ResponsibleRole | null
  commissionType?: CommissionType | null
  commissionPercent?: number | null
  commissionAmount?: number | null
  commissionCurrency?: TrustCurrency | null
  commissionPayer?: CommissionPayer | null
  commissionNote?: string | null
  monthlyCosts?: number | null
  monthlyCostsCurrency?: TrustCurrency | null
  energyClass?: EnergyClass | null
  energyCertificateNumber?: string | null
  energyCertificateExpiresAt?: string | null
  cadastreStatus?: CadastreStatus | null
  cadastralNumber?: string | null
  documentsStatus?: DocumentsStatus | null
  /** Rental terms (Phase 21); meaningful on rental listings only. */
  rentalDepositAmount?: number | null
  rentalDepositCurrency?: TrustCurrency | null
  /** Months of rent asked in advance at signing (0 = none declared). */
  rentalAdvanceMonths?: number | null
  /** Minimum lease term the landlord asks for, in months. */
  rentalLeaseTermMonths?: number | null
  rentalUtilitiesStatus?: RentalUtilitiesStatus | null
  rentalUtilitiesNote?: string | null
  rentalFurnishedStatus?: RentalFurnishedStatus | null
  /** ISO date the home is declared available from. */
  rentalAvailableFrom?: string | null
  /** Null = not published; true/false are both declared answers. */
  rentalPetsAllowed?: boolean | null
  rentalTermsNote?: string | null
  /**
   * New-buildings/projects (Phase 31): declared project / building /
   * developer names, opt-in. Null = not declared; grouping in
   * src/lib/projects.ts uses projectName only, never title/description.
   * Columns arrive with migration 20261230010000 (15th queued).
   */
  projectName?: string | null
  buildingName?: string | null
  developerName?: string | null
  trustVerificationStatus?: TrustVerificationStatus | null
  /** Set only when trustVerificationStatus is VERIFIED. */
  verifiedAt?: string | null
  /** Last admin review date (verify or reject). */
  trustReviewedAt?: string | null
}

/** Supabase columns for the public read path (no admin-only note/actor). */
export const TRUST_SELECT_COLUMNS = [
  'responsible_name',
  'responsible_role',
  'commission_type',
  'commission_percent',
  'commission_amount',
  'commission_currency',
  'commission_payer',
  'commission_note',
  'monthly_costs',
  'monthly_costs_currency',
  'energy_class',
  'energy_certificate_number',
  'energy_certificate_expires_at',
  'cadastre_status',
  'cadastral_number',
  'documents_status',
  'rental_deposit_amount',
  'rental_deposit_currency',
  'rental_advance_months',
  'rental_lease_term_months',
  'rental_utilities_status',
  'rental_utilities_note',
  'rental_furnished_status',
  'rental_available_from',
  'rental_pets_allowed',
  'rental_terms_note',
  'project_name',
  'building_name',
  'developer_name',
  'trust_verification_status',
  'trust_verified_at',
  'trust_reviewed_at',
] as const

/** Extra columns only the admin surface may read. */
export const TRUST_ADMIN_SELECT_COLUMNS = [
  ...TRUST_SELECT_COLUMNS,
  'trust_verified_by',
  'trust_verification_note',
] as const

const VERIFICATION_INPUT_KEYS = [
  'trustVerificationStatus',
  'trust_verification_status',
  'verifiedAt',
  'trust_verified_at',
  'trustReviewedAt',
  'trust_reviewed_at',
  'trustVerifiedBy',
  'trust_verified_by',
  'trustVerificationNote',
  'trust_verification_note',
] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim().replace(',', '.'))
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function asEnum<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  const text = asTrimmedString(value)?.toUpperCase()
  return text && (allowed as readonly string[]).includes(text) ? (text as T) : null
}

export interface TrustValidationResult {
  ok: boolean
  /** Normalized declared fields (all keys present, null = not declared). */
  value: Required<Omit<PropertyTrustFields, 'trustVerificationStatus' | 'verifiedAt' | 'trustReviewedAt'>>
  errors: string[]
}

/**
 * Validate + normalize owner/agent-declared trust input. Verification
 * fields are rejected outright: only the admin action may set them.
 * Empty input is valid — every field stays undeclared (honest absence).
 */
export function validateTrustFields(input: unknown): TrustValidationResult {
  const errors: string[] = []
  const source = isRecord(input) ? input : {}

  for (const key of VERIFICATION_INPUT_KEYS) {
    if (source[key] !== undefined && source[key] !== null && source[key] !== '') {
      errors.push('Verificarea poate fi setată doar de un administrator.')
      break
    }
  }

  const responsibleName = asTrimmedString(source.responsibleName)
  if (responsibleName && responsibleName.length > 120) {
    errors.push('Numele responsabilului este prea lung (maximum 120 de caractere).')
  }
  const responsibleRole = asEnum(source.responsibleRole, RESPONSIBLE_ROLES)
  if (source.responsibleRole && !responsibleRole) {
    errors.push('Calitatea responsabilului trebuie să fie proprietar sau agent.')
  }
  if (responsibleRole && !responsibleName) {
    errors.push('Completează numele responsabilului sau lasă ambele câmpuri goale.')
  }

  let commissionType = asEnum(source.commissionType, COMMISSION_TYPES)
  if (source.commissionType && !commissionType) {
    errors.push('Tipul comisionului este invalid.')
  }
  let commissionPercent = asNumber(source.commissionPercent)
  let commissionAmount = asNumber(source.commissionAmount)
  let commissionCurrency = asEnum(source.commissionCurrency, TRUST_CURRENCIES)
  let commissionPayer = asEnum(source.commissionPayer, COMMISSION_PAYERS)
  if (source.commissionPayer && !commissionPayer) {
    errors.push('Plătitorul comisionului este invalid.')
  }
  if (!commissionType && commissionPercent !== null) commissionType = 'PERCENT'
  if (!commissionType && commissionAmount !== null) commissionType = 'FIXED'

  if (commissionType === 'PERCENT') {
    commissionAmount = null
    commissionCurrency = null
    if (commissionPercent === null || commissionPercent <= 0 || commissionPercent > 30) {
      errors.push('Comisionul procentual trebuie să fie între 0 și 30%. Pentru 0%, alege „Fără comision”.')
    }
  } else if (commissionType === 'FIXED') {
    commissionPercent = null
    if (commissionAmount === null || commissionAmount <= 0 || commissionAmount > 10_000_000) {
      errors.push('Comisionul fix trebuie să fie o sumă pozitivă.')
    }
    commissionCurrency = commissionCurrency ?? 'EUR'
  } else if (commissionType === 'NONE') {
    commissionPercent = null
    commissionAmount = null
    commissionCurrency = null
    commissionPayer = null
  } else {
    commissionPercent = null
    commissionAmount = null
    commissionCurrency = null
    commissionPayer = null
  }

  const commissionNote = asTrimmedString(source.commissionNote)
  if (commissionNote && commissionNote.length > 500) {
    errors.push('Nota despre comision este prea lungă (maximum 500 de caractere).')
  }

  const monthlyCosts = asNumber(source.monthlyCosts)
  if (source.monthlyCosts !== undefined && source.monthlyCosts !== null && source.monthlyCosts !== ''
    && monthlyCosts === null) {
    errors.push('Costurile lunare trebuie să fie un număr.')
  }
  if (monthlyCosts !== null && (monthlyCosts < 0 || monthlyCosts > 100_000)) {
    errors.push('Costurile lunare trebuie să fie între 0 și 100.000.')
  }
  const monthlyCostsCurrency = monthlyCosts === null
    ? null
    : (asEnum(source.monthlyCostsCurrency, TRUST_CURRENCIES) ?? 'RON')

  const energyClass = asEnum(source.energyClass, ENERGY_CLASSES)
  if (source.energyClass && !energyClass) {
    errors.push('Clasa energetică trebuie să fie între A și G.')
  }
  const energyCertificateNumber = asTrimmedString(source.energyCertificateNumber)
  if (energyCertificateNumber && energyCertificateNumber.length > 64) {
    errors.push('Numărul certificatului energetic este prea lung.')
  }
  let energyCertificateExpiresAt = asTrimmedString(source.energyCertificateExpiresAt)
  if (energyCertificateExpiresAt) {
    const parsed = new Date(energyCertificateExpiresAt)
    if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() < 2000 || parsed.getFullYear() > 2100) {
      errors.push('Data de expirare a certificatului energetic este invalidă.')
      energyCertificateExpiresAt = null
    } else {
      energyCertificateExpiresAt = parsed.toISOString().slice(0, 10)
    }
  }

  const cadastreStatus = asEnum(source.cadastreStatus, CADASTRE_STATUSES)
  if (source.cadastreStatus && !cadastreStatus) {
    errors.push('Situația cadastrală este invalidă.')
  }
  const cadastralNumber = asTrimmedString(source.cadastralNumber)
  if (cadastralNumber && cadastralNumber.length > 64) {
    errors.push('Numărul cadastral este prea lung.')
  }

  const documentsStatus = asEnum(source.documentsStatus, DOCUMENTS_STATUSES)
  if (source.documentsStatus && !documentsStatus) {
    errors.push('Disponibilitatea documentelor este invalidă.')
  }

  // Rental terms (Phase 21). A declared deposit of 0 is a real answer
  // ("fără garanție"); its currency must be explicit, never assumed.
  const rentalDepositAmount = asNumber(source.rentalDepositAmount)
  if (source.rentalDepositAmount !== undefined && source.rentalDepositAmount !== null
    && source.rentalDepositAmount !== '' && rentalDepositAmount === null) {
    errors.push('Garanția trebuie să fie un număr.')
  }
  if (rentalDepositAmount !== null && (rentalDepositAmount < 0 || rentalDepositAmount > 1_000_000)) {
    errors.push('Garanția trebuie să fie între 0 și 1.000.000.')
  }
  let rentalDepositCurrency = asEnum(source.rentalDepositCurrency, TRUST_CURRENCIES)
  if (rentalDepositAmount === null) {
    rentalDepositCurrency = null
  } else if (!rentalDepositCurrency) {
    errors.push('Alege moneda garanției (EUR sau RON).')
  }

  const rentalAdvanceMonths = asNumber(source.rentalAdvanceMonths)
  if (rentalAdvanceMonths !== null
    && (!Number.isInteger(rentalAdvanceMonths) || rentalAdvanceMonths < 0 || rentalAdvanceMonths > 12)) {
    errors.push('Chiria în avans trebuie să fie un număr întreg de luni, între 0 și 12.')
  }
  const rentalLeaseTermMonths = asNumber(source.rentalLeaseTermMonths)
  if (rentalLeaseTermMonths !== null
    && (!Number.isInteger(rentalLeaseTermMonths) || rentalLeaseTermMonths < 1 || rentalLeaseTermMonths > 120)) {
    errors.push('Durata minimă a contractului trebuie să fie între 1 și 120 de luni.')
  }

  const rentalUtilitiesStatus = asEnum(source.rentalUtilitiesStatus, RENTAL_UTILITIES_STATUSES)
  if (source.rentalUtilitiesStatus && !rentalUtilitiesStatus) {
    errors.push('Situația utilităților este invalidă.')
  }
  const rentalUtilitiesNote = asTrimmedString(source.rentalUtilitiesNote)
  if (rentalUtilitiesNote && rentalUtilitiesNote.length > 500) {
    errors.push('Nota despre utilități este prea lungă (maximum 500 de caractere).')
  }
  const rentalFurnishedStatus = asEnum(source.rentalFurnishedStatus, RENTAL_FURNISHED_STATUSES)
  if (source.rentalFurnishedStatus && !rentalFurnishedStatus) {
    errors.push('Situația mobilării este invalidă.')
  }

  let rentalAvailableFrom = asTrimmedString(source.rentalAvailableFrom)
  if (rentalAvailableFrom) {
    const parsed = new Date(rentalAvailableFrom)
    if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() < 2000 || parsed.getFullYear() > 2100) {
      errors.push('Data de disponibilitate este invalidă.')
      rentalAvailableFrom = null
    } else {
      rentalAvailableFrom = parsed.toISOString().slice(0, 10)
    }
  }

  let rentalPetsAllowed: boolean | null = null
  if (source.rentalPetsAllowed === true || source.rentalPetsAllowed === 'true') {
    rentalPetsAllowed = true
  } else if (source.rentalPetsAllowed === false || source.rentalPetsAllowed === 'false') {
    rentalPetsAllowed = false
  } else if (source.rentalPetsAllowed !== undefined && source.rentalPetsAllowed !== null
    && source.rentalPetsAllowed !== '') {
    errors.push('Opțiunea pentru animale de companie este invalidă.')
  }

  const rentalTermsNote = asTrimmedString(source.rentalTermsNote)
  if (rentalTermsNote && rentalTermsNote.length > 500) {
    errors.push('Nota despre condițiile de închiriere este prea lungă (maximum 500 de caractere).')
  }

  // Project / building / developer (Phase 31): declared names only,
  // opt-in. A building without its project cannot be grouped honestly,
  // so it is rejected instead of stored as an orphan label; a developer
  // may be declared on its own.
  const projectName = asTrimmedString(source.projectName)?.replace(/\s+/g, ' ') ?? null
  if (projectName && projectName.length > 120) {
    errors.push('Numele proiectului este prea lung (maximum 120 de caractere).')
  }
  const buildingName = asTrimmedString(source.buildingName)?.replace(/\s+/g, ' ') ?? null
  if (buildingName && buildingName.length > 80) {
    errors.push('Numele clădirii este prea lung (maximum 80 de caractere).')
  }
  if (buildingName && !projectName) {
    errors.push('Completează și numele proiectului sau lasă clădirea necompletată.')
  }
  const developerName = asTrimmedString(source.developerName)?.replace(/\s+/g, ' ') ?? null
  if (developerName && developerName.length > 120) {
    errors.push('Numele dezvoltatorului este prea lung (maximum 120 de caractere).')
  }

  return {
    ok: errors.length === 0,
    errors,
    value: {
      responsibleName,
      responsibleRole: responsibleName ? responsibleRole : null,
      commissionType,
      commissionPercent,
      commissionAmount,
      commissionCurrency,
      commissionPayer,
      commissionNote,
      monthlyCosts,
      monthlyCostsCurrency,
      energyClass,
      energyCertificateNumber,
      energyCertificateExpiresAt,
      cadastreStatus,
      cadastralNumber,
      documentsStatus,
      rentalDepositAmount,
      rentalDepositCurrency,
      rentalAdvanceMonths,
      rentalLeaseTermMonths,
      rentalUtilitiesStatus,
      rentalUtilitiesNote,
      rentalFurnishedStatus,
      rentalAvailableFrom,
      rentalPetsAllowed,
      rentalTermsNote,
      projectName,
      buildingName: projectName ? buildingName : null,
      developerName,
    },
  }
}

/** Declared fields → Supabase row fragment (never verification columns). */
export function trustFieldsToSupabaseRow(
  fields: PropertyTrustFields,
): Record<string, string | number | boolean | null> {
  return {
    responsible_name: fields.responsibleName ?? null,
    responsible_role: fields.responsibleRole ?? null,
    commission_type: fields.commissionType ?? null,
    commission_percent: fields.commissionPercent ?? null,
    commission_amount: fields.commissionAmount ?? null,
    commission_currency: fields.commissionCurrency ?? null,
    commission_payer: fields.commissionPayer ?? null,
    commission_note: fields.commissionNote ?? null,
    monthly_costs: fields.monthlyCosts ?? null,
    monthly_costs_currency: fields.monthlyCostsCurrency ?? null,
    energy_class: fields.energyClass ?? null,
    energy_certificate_number: fields.energyCertificateNumber ?? null,
    energy_certificate_expires_at: fields.energyCertificateExpiresAt ?? null,
    cadastre_status: fields.cadastreStatus ?? null,
    cadastral_number: fields.cadastralNumber ?? null,
    documents_status: fields.documentsStatus ?? null,
    rental_deposit_amount: fields.rentalDepositAmount ?? null,
    rental_deposit_currency: fields.rentalDepositCurrency ?? null,
    rental_advance_months: fields.rentalAdvanceMonths ?? null,
    rental_lease_term_months: fields.rentalLeaseTermMonths ?? null,
    rental_utilities_status: fields.rentalUtilitiesStatus ?? null,
    rental_utilities_note: fields.rentalUtilitiesNote ?? null,
    rental_furnished_status: fields.rentalFurnishedStatus ?? null,
    rental_available_from: fields.rentalAvailableFrom ?? null,
    rental_pets_allowed: fields.rentalPetsAllowed ?? null,
    rental_terms_note: fields.rentalTermsNote ?? null,
    project_name: fields.projectName ?? null,
    building_name: fields.buildingName ?? null,
    developer_name: fields.developerName ?? null,
  }
}

/**
 * Supabase row → public trust fields. Returns `{}` when the row carries no
 * trust columns at all (pre-migration fallback select), so absence stays
 * absence. `verifiedAt` is exposed only for VERIFIED rows — a stray date
 * without the status must never light up "Verificat".
 */
export function trustFieldsFromSupabaseRow(row: Record<string, unknown>): PropertyTrustFields {
  const present = TRUST_SELECT_COLUMNS.some((column) => column in row)
  if (!present) return {}
  const status = asEnum(row.trust_verification_status, TRUST_VERIFICATION_STATUSES) ?? 'UNVERIFIED'
  return {
    responsibleName: asTrimmedString(row.responsible_name),
    responsibleRole: asEnum(row.responsible_role, RESPONSIBLE_ROLES),
    commissionType: asEnum(row.commission_type, COMMISSION_TYPES),
    commissionPercent: asNumber(row.commission_percent),
    commissionAmount: asNumber(row.commission_amount),
    commissionCurrency: asEnum(row.commission_currency, TRUST_CURRENCIES),
    commissionPayer: asEnum(row.commission_payer, COMMISSION_PAYERS),
    commissionNote: asTrimmedString(row.commission_note),
    monthlyCosts: asNumber(row.monthly_costs),
    monthlyCostsCurrency: asEnum(row.monthly_costs_currency, TRUST_CURRENCIES),
    energyClass: asEnum(row.energy_class, ENERGY_CLASSES),
    energyCertificateNumber: asTrimmedString(row.energy_certificate_number),
    energyCertificateExpiresAt: asTrimmedString(row.energy_certificate_expires_at),
    cadastreStatus: asEnum(row.cadastre_status, CADASTRE_STATUSES),
    cadastralNumber: asTrimmedString(row.cadastral_number),
    documentsStatus: asEnum(row.documents_status, DOCUMENTS_STATUSES),
    rentalDepositAmount: asNumber(row.rental_deposit_amount),
    rentalDepositCurrency: asEnum(row.rental_deposit_currency, TRUST_CURRENCIES),
    rentalAdvanceMonths: asNumber(row.rental_advance_months),
    rentalLeaseTermMonths: asNumber(row.rental_lease_term_months),
    rentalUtilitiesStatus: asEnum(row.rental_utilities_status, RENTAL_UTILITIES_STATUSES),
    rentalUtilitiesNote: asTrimmedString(row.rental_utilities_note),
    rentalFurnishedStatus: asEnum(row.rental_furnished_status, RENTAL_FURNISHED_STATUSES),
    rentalAvailableFrom: asTrimmedString(row.rental_available_from),
    rentalPetsAllowed: typeof row.rental_pets_allowed === 'boolean' ? row.rental_pets_allowed : null,
    rentalTermsNote: asTrimmedString(row.rental_terms_note),
    projectName: asTrimmedString(row.project_name),
    buildingName: asTrimmedString(row.building_name),
    developerName: asTrimmedString(row.developer_name),
    trustVerificationStatus: status,
    verifiedAt: status === 'VERIFIED' ? asTrimmedString(row.trust_verified_at) : null,
    trustReviewedAt: asTrimmedString(row.trust_reviewed_at),
  }
}

/** True when at least one declared trust value exists to review/show. */
export function hasDeclaredTrustFields(fields: PropertyTrustFields): boolean {
  return Boolean(
    fields.responsibleName
    || fields.commissionType
    || fields.monthlyCosts !== null && fields.monthlyCosts !== undefined
    || fields.energyClass
    || fields.cadastreStatus
    || fields.cadastralNumber
    || fields.documentsStatus
    || fields.rentalDepositAmount !== null && fields.rentalDepositAmount !== undefined
    || fields.rentalAdvanceMonths !== null && fields.rentalAdvanceMonths !== undefined
    || fields.rentalLeaseTermMonths !== null && fields.rentalLeaseTermMonths !== undefined
    || fields.rentalUtilitiesStatus
    || fields.rentalFurnishedStatus
    || fields.rentalAvailableFrom
    || fields.rentalPetsAllowed !== null && fields.rentalPetsAllowed !== undefined
    || fields.projectName
    || fields.developerName,
  )
}

/**
 * Detect the pre-migration failure mode: PostgREST/Postgres complaining
 * that a trust column does not exist yet. Callers retry without the trust
 * columns so the site keeps working until the migration is applied.
 */
export function isTrustSchemaMissingError(error: unknown): boolean {
  const message = isRecord(error) && typeof error.message === 'string'
    ? error.message
    : typeof error === 'string' ? error : ''
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : ''
  if (code === 'PGRST204' || code === '42703') {
    return TRUST_ADMIN_SELECT_COLUMNS.some((column) => message.includes(column))
      || message.includes('properties')
  }
  return TRUST_ADMIN_SELECT_COLUMNS.some((column) => message.includes(column))
    && /does not exist|schema cache|could not find/i.test(message)
}

/** Remove trust columns from a write payload (pre-migration retry). */
export function stripTrustColumns<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...row }
  for (const column of TRUST_ADMIN_SELECT_COLUMNS) delete copy[column]
  return copy
}

/** Plain-Romanian summary lines for the admin verification queue. */
export function declaredTrustSummaryLines(fields: PropertyTrustFields): string[] {
  const lines: string[] = []
  if (fields.responsibleName) {
    const role = fields.responsibleRole ? ` (${RESPONSIBLE_ROLE_LABELS[fields.responsibleRole]})` : ''
    lines.push(`Responsabil: ${fields.responsibleName}${role}`)
  }
  if (fields.commissionType === 'NONE') lines.push('Comision: fără comision')
  if (fields.commissionType === 'PERCENT' && fields.commissionPercent != null) {
    lines.push(`Comision: ${fields.commissionPercent}%${fields.commissionPayer ? `, plătește ${COMMISSION_PAYER_LABELS[fields.commissionPayer]}` : ''}`)
  }
  if (fields.commissionType === 'FIXED' && fields.commissionAmount != null) {
    lines.push(`Comision: ${fields.commissionAmount} ${fields.commissionCurrency ?? 'EUR'}${fields.commissionPayer ? `, plătește ${COMMISSION_PAYER_LABELS[fields.commissionPayer]}` : ''}`)
  }
  if (fields.monthlyCosts != null) {
    lines.push(`Costuri lunare: ${fields.monthlyCosts} ${fields.monthlyCostsCurrency ?? 'RON'}`)
  }
  if (fields.energyClass) {
    lines.push(`Clasă energetică: ${fields.energyClass}${fields.energyCertificateNumber ? ` · certificat ${fields.energyCertificateNumber}` : ''}${fields.energyCertificateExpiresAt ? ` · expiră ${fields.energyCertificateExpiresAt}` : ''}`)
  }
  if (fields.cadastreStatus) {
    lines.push(`Cadastru: ${CADASTRE_STATUS_LABELS[fields.cadastreStatus]}${fields.cadastralNumber ? ` · nr. ${fields.cadastralNumber}` : ''}`)
  } else if (fields.cadastralNumber) {
    lines.push(`Număr cadastral: ${fields.cadastralNumber}`)
  }
  if (fields.documentsStatus) lines.push(DOCUMENTS_STATUS_LABELS[fields.documentsStatus])
  if (fields.rentalDepositAmount != null) {
    lines.push(fields.rentalDepositAmount === 0
      ? 'Garanție: fără garanție, declarată'
      : `Garanție: ${fields.rentalDepositAmount} ${fields.rentalDepositCurrency ?? ''}`.trim())
  }
  if (fields.rentalAdvanceMonths != null) {
    lines.push(`Chirie în avans: ${fields.rentalAdvanceMonths} ${fields.rentalAdvanceMonths === 1 ? 'lună' : 'luni'}`)
  }
  if (fields.rentalLeaseTermMonths != null) {
    lines.push(`Durată minimă contract: ${fields.rentalLeaseTermMonths} luni`)
  }
  if (fields.rentalUtilitiesStatus) {
    lines.push(`${RENTAL_UTILITIES_LABELS[fields.rentalUtilitiesStatus]}${fields.rentalUtilitiesNote ? ` · ${fields.rentalUtilitiesNote}` : ''}`)
  }
  if (fields.rentalFurnishedStatus) lines.push(`Mobilare: ${RENTAL_FURNISHED_LABELS[fields.rentalFurnishedStatus]}`)
  if (fields.rentalAvailableFrom) lines.push(`Disponibil de la: ${fields.rentalAvailableFrom.slice(0, 10)}`)
  if (fields.rentalPetsAllowed != null) {
    lines.push(fields.rentalPetsAllowed ? 'Animale de companie: acceptate' : 'Animale de companie: neacceptate')
  }
  if (fields.rentalTermsNote) lines.push(`Condiții închiriere: ${fields.rentalTermsNote}`)
  if (fields.projectName) {
    lines.push(`Proiect declarat: ${fields.projectName}${fields.buildingName ? ` · clădirea ${fields.buildingName}` : ''}`)
  }
  if (fields.developerName) lines.push(`Dezvoltator declarat: ${fields.developerName}`)
  return lines
}

/* ------------------------------------------------------------------ */
/* Form shape (strings) shared by the create form and the edit dialog  */
/* ------------------------------------------------------------------ */

export interface TrustFormFields {
  responsibleName: string
  responsibleRole: string
  commissionType: string
  commissionPercent: string
  commissionAmount: string
  commissionCurrency: string
  commissionPayer: string
  commissionNote: string
  monthlyCosts: string
  monthlyCostsCurrency: string
  energyClass: string
  energyCertificateNumber: string
  energyCertificateExpiresAt: string
  cadastreStatus: string
  cadastralNumber: string
  documentsStatus: string
  rentalDepositAmount: string
  rentalDepositCurrency: string
  rentalAdvanceMonths: string
  rentalLeaseTermMonths: string
  rentalUtilitiesStatus: string
  rentalUtilitiesNote: string
  rentalFurnishedStatus: string
  rentalAvailableFrom: string
  /** '' = not published, 'true' / 'false' = declared answer. */
  rentalPetsAllowed: string
  rentalTermsNote: string
  projectName: string
  buildingName: string
  developerName: string
}

export function createEmptyTrustFormFields(): TrustFormFields {
  return {
    responsibleName: '',
    responsibleRole: '',
    commissionType: '',
    commissionPercent: '',
    commissionAmount: '',
    commissionCurrency: 'EUR',
    commissionPayer: '',
    commissionNote: '',
    monthlyCosts: '',
    monthlyCostsCurrency: 'RON',
    energyClass: '',
    energyCertificateNumber: '',
    energyCertificateExpiresAt: '',
    cadastreStatus: '',
    cadastralNumber: '',
    documentsStatus: '',
    rentalDepositAmount: '',
    rentalDepositCurrency: 'EUR',
    rentalAdvanceMonths: '',
    rentalLeaseTermMonths: '',
    rentalUtilitiesStatus: '',
    rentalUtilitiesNote: '',
    rentalFurnishedStatus: '',
    rentalAvailableFrom: '',
    rentalPetsAllowed: '',
    rentalTermsNote: '',
    projectName: '',
    buildingName: '',
    developerName: '',
  }
}

export function trustFormFieldsFromProperty(fields: PropertyTrustFields): TrustFormFields {
  const empty = createEmptyTrustFormFields()
  return {
    responsibleName: fields.responsibleName ?? '',
    responsibleRole: fields.responsibleRole ?? '',
    commissionType: fields.commissionType ?? '',
    commissionPercent: fields.commissionPercent != null ? String(fields.commissionPercent) : '',
    commissionAmount: fields.commissionAmount != null ? String(fields.commissionAmount) : '',
    commissionCurrency: fields.commissionCurrency ?? empty.commissionCurrency,
    commissionPayer: fields.commissionPayer ?? '',
    commissionNote: fields.commissionNote ?? '',
    monthlyCosts: fields.monthlyCosts != null ? String(fields.monthlyCosts) : '',
    monthlyCostsCurrency: fields.monthlyCostsCurrency ?? empty.monthlyCostsCurrency,
    energyClass: fields.energyClass ?? '',
    energyCertificateNumber: fields.energyCertificateNumber ?? '',
    energyCertificateExpiresAt: fields.energyCertificateExpiresAt?.slice(0, 10) ?? '',
    cadastreStatus: fields.cadastreStatus ?? '',
    cadastralNumber: fields.cadastralNumber ?? '',
    documentsStatus: fields.documentsStatus ?? '',
    rentalDepositAmount: fields.rentalDepositAmount != null ? String(fields.rentalDepositAmount) : '',
    rentalDepositCurrency: fields.rentalDepositCurrency ?? empty.rentalDepositCurrency,
    rentalAdvanceMonths: fields.rentalAdvanceMonths != null ? String(fields.rentalAdvanceMonths) : '',
    rentalLeaseTermMonths: fields.rentalLeaseTermMonths != null ? String(fields.rentalLeaseTermMonths) : '',
    rentalUtilitiesStatus: fields.rentalUtilitiesStatus ?? '',
    rentalUtilitiesNote: fields.rentalUtilitiesNote ?? '',
    rentalFurnishedStatus: fields.rentalFurnishedStatus ?? '',
    rentalAvailableFrom: fields.rentalAvailableFrom?.slice(0, 10) ?? '',
    rentalPetsAllowed: fields.rentalPetsAllowed == null ? '' : String(fields.rentalPetsAllowed),
    rentalTermsNote: fields.rentalTermsNote ?? '',
    projectName: fields.projectName ?? '',
    buildingName: fields.buildingName ?? '',
    developerName: fields.developerName ?? '',
  }
}
