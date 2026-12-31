import type { PriceHistoryEntry } from './price-history'
import type { PropertyPriceRange } from './property-price-range'
import type { PropertyTrustFields } from './trust-fields'
import type { VirtualTour } from '@/lib/virtual-tours'
import type { StructuredViewingFeedback } from '@/lib/viewing-feedback'

// Vizionare (viewing appointment)
export interface Vizionare {
  id: string
  clientId?: string | null
  ownerId?: string | null
  propertyId: string
  propertyUuid?: string | null
  propertyTitle: string
  userId: string
  userName: string
  userEmail: string
  staffId: string
  staffName: string
  date: string
  startTime: string
  endTime: string
  status:
    | 'pending'
    | 'confirmed'
    | 'checked_in'
    | 'completed'
    | 'cancelled'
    | 'cancelled_by_client'
    | 'cancelled_by_agent'
    | 'no_show'
  notes: string
  createdAt: string
  rating?: number
  feedback?: string
  wouldProceed?: boolean
  /** Phase 53 structured dimensions/tags; absent pre-migration or when not recorded. */
  structuredFeedback?: StructuredViewingFeedback
  completedAt?: string
  checkedInAt?: string
  cancellationReason?: string
  noShowMarkedAt?: string
  checkInOpensAt?: string
  noShowEligibleAt?: string
  bookingTermsAcceptedAt?: string
  /** Recorded property location (Phase 24 planner); absent/null = not recorded, never guessed. */
  propertyAddress?: string | null
  propertyZone?: string | null
  propertyCity?: string | null
  propertyLat?: number | null
  propertyLng?: number | null
}

// Uploaded Document
export interface UploadedDocument {
  id: string
  vizionareId: string
  fileName: string
  fileType: string
  fileData: string // base64
  filePreview: string // data URL for preview
  docType:
    | 'id_card'
    | 'proof_of_income'
    | 'ownership_title'
    | 'land_registry_excerpt'
    | 'fiscal_certificate'
    | 'energy_certificate'
    | 'vizionare_sign'
    | 'brokerage_contract'
    | 'owner_mandate'
    | 'reservation_offer'
    | 'rental_contract'
    | 'handover_protocol'
    | 'addendum'
    | 'termination_notice'
    | 'other'
  uploadedAt: string
}

export type ViewingDocumentType = UploadedDocument['docType']

export type ViewingDocumentStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'UPLOADED'
  | 'READY_TO_SIGN'
  | 'PARTIALLY_SIGNED'
  | 'SIGNED'
  | 'DECLINED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'SUPERSEDED'

export interface DocumentSigner {
  id: string
  userId: string
  role: 'CLIENT' | 'OWNER' | 'AGENT' | 'ADMIN'
  status: 'PENDING' | 'SIGNED' | 'DECLINED'
  required: boolean
  signatureName: string | null
  signatureMethod: 'TYPED' | 'EXTERNAL_PROVIDER' | null
  documentChecksum: string | null
  signedAt: string | null
}

export interface DocumentEvent {
  id: number
  actorId: string | null
  eventType:
    | 'CREATED'
    | 'UPLOADED'
    | 'GENERATED'
    | 'VALIDATED'
    | 'CONSENT_RECORDED'
    | 'APPROVED'
    | 'SENT_FOR_SIGNATURE'
    | 'SIGNED'
    | 'DECLINED'
    | 'COMPLETED'
    | 'SUPERSEDED'
    | 'EXPIRED'
    | 'EXTERNAL_SIGNATURE_ATTACHED'
  metadata: Record<string, unknown>
  createdAt: string
}

export interface ViewingDocument {
  id: string
  appointmentId: string | null
  propertyId: string | null
  templateId: string | null
  userId: string
  title: string
  docType: ViewingDocumentType
  status: ViewingDocumentStatus
  visibility: 'PRIVATE' | 'PARTICIPANTS' | 'AGENT' | 'OWNER'
  storageBucket: string
  storagePath: string | null
  fileName: string
  fileType: string
  byteSize: number
  checksum: string | null
  version: number
  uploadedAt: string
  lockedAt: string | null
  signedAt: string | null
  signatureLevel: string | null
  signatureRequirement: 'SIMPLE' | 'ADVANCED_OR_QUALIFIED' | 'QUALIFIED'
  templateName: string | null
  templateVersion: number | null
  legalVersion: string | null
  consumerContract: boolean
  fiscalRegistrationDueAt: string | null
  retentionUntil: string | null
  /** Phase 55 owner-declared validity end; null = unknown, never invented. */
  expiresAt: string | null
  /** Phase 55: the document this record replaces, if it is a new version. */
  supersedesDocumentId: string | null
  /** Transient: upload landed pre-migration, vault fields not recorded. */
  vaultFieldsPending?: boolean
  signers: DocumentSigner[]
  events: DocumentEvent[]
}

export type LegalDocumentRequestStatus =
  | 'REQUESTED'
  | 'IN_REVIEW'
  | 'NEEDS_INFO'
  | 'FULFILLED'
  | 'CANCELLED'
  | 'REJECTED'

export interface LegalDocumentRequestEvent {
  id: number
  actorId: string | null
  eventType:
    | 'REQUESTED'
    | 'DATA_UPDATED'
    | 'IN_REVIEW'
    | 'NEEDS_INFO'
    | 'FULFILLED'
    | 'CANCELLED'
    | 'REJECTED'
  metadata: Record<string, unknown>
  createdAt: string
}

export interface LegalDocumentRequest {
  id: string
  appointmentId: string
  requesterId: string
  documentKind:
    | 'brokerage_agreement'
    | 'owner_mandate'
    | 'reservation_offer'
    | 'rental_contract'
    | 'handover_protocol'
  status: LegalDocumentRequestStatus
  submittedData: Record<string, string>
  notes: string
  staffNote: string
  fulfilledDocumentId: string | null
  handledBy: string | null
  handledAt: string | null
  createdAt: string
  updatedAt: string
  events: LegalDocumentRequestEvent[]
}

// Document type labels (type only — value lives in @/lib/constants)
export type DocTypeLabelMap = Record<UploadedDocument['docType'], string>

// User Property (stored in localStorage, created via adauga-proprietate)
export interface UserProperty {
  id: string
  title: string
  type?: string
  transaction?: string
  price?: string | number
  currency?: string
  areaSqm?: string | number
  rooms?: string | number
  bathrooms?: string | number
  floor?: string | number | null
  yearBuilt?: string | number | null
  address?: string
  zone?: string
  sector?: string
  lat?: number | null
  lng?: number | null
  description?: string
  coverUrl?: string
  cover_url?: string
  galleryUrls?: string[]
  galleryBlurUrls?: (string | null)[]
  amenities?: string[]
  virtual_tour?: VirtualTour | null
  [key: string]: unknown
}

// Property. Trust fields (Phase 5) are optional: absent pre-migration or
// when the publisher declared nothing — absence is shown, never filled in.
export interface Property extends PropertyTrustFields {
  id: string
  title: string
  slug: string
  description: string
  type: string
  transaction: string
  price: number
  currency: string
  areaSqm: number
  rooms: number
  bathrooms: number
  floor: number | null
  yearBuilt: number | null
  address: string
  zone: string
  sector: string | null
  city: string
  lat: number | null
  lng: number | null
  status: string
  featured: boolean
  coverUrl: string | null
  galleryUrls: string
  /** Parallel to galleryUrls; absent pre-migration / for demo rows. */
  galleryBlurUrls?: (string | null)[]
  pricePerSqm: number | null
  virtualTour?: VirtualTour | null
  /**
   * Recorded price history (Phase 5 slice 2), newest first, bounded.
   * Detail payloads only; absent pre-migration, for demo entries, and for
   * D1-legacy rows — absence is shown as "Indisponibil", never filled in.
   */
  priceHistory?: PriceHistoryEntry[]
  /** Last recorded price change (catalog/compare/favorites summary). */
  priceLastChangeAt?: string | null
  previousPrice?: number | null
  previousCurrency?: string | null
  priceChangePercent?: number | null
  /** True for mock/demo catalogue entries that must be labelled as such. */
  isDemo?: boolean
  /** Assigned staff profile id (Supabase rows); absent for demo/D1 rows. */
  agentId?: string | null
  createdAt: string
  /** `properties.published_at` when recorded; absent/null = unknown, never inferred from createdAt (Phase 61). */
  publishedAt?: string | null
  /** `properties.last_confirmed_at` (Phase 81); absent/null = never confirmed, never backfilled. */
  lastConfirmedAt?: string | null
  updatedAt: string
}

export interface MarketDataPoint {
  id: string
  zone: string
  type: string
  avgPriceSqm: number
  avgAreaSqm: number
  totalListed: number
  soldCount: number
  week: string
}

export interface Zone {
  id: string
  name: string
  slug: string
  sector: string | null
  description: string | null
  avgPriceSqm: number | null
  demand: string
  popularFor: string
  sortOrder: number
  /** True for mock/demo zone data that must be labelled as such. */
  isDemo?: boolean
  _count?: { properties: number }
}

export interface ZoneSuggestion {
  type: 'zone'
  name: string
  sector: string | null
  avgPriceSqm: number | null
  isDemo?: boolean
}

export interface PropertySuggestion {
  type: 'property'
  name: string
  slug: string
  zone: string
  propertyType: string
  transaction: string
  price: number
  areaSqm: number
  isDemo?: boolean
}

export type SearchSuggestion = ZoneSuggestion | PropertySuggestion

export interface PropertyFilters {
  zone?: string
  type?: string
  transaction?: string
  minPrice?: number
  maxPrice?: number
  rooms?: number
  featured?: boolean
  search?: string
  sort?: string
  minArea?: number
  maxArea?: number
  virtualTour?: 'with' | 'without'
}

export interface PaginatedPropertiesResponse {
  properties: Property[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

// Saved Search
/**
 * How a saved search may alert (Phase 23). Only two modes exist because
 * only two mechanisms exist: the alert runner (invoked by an external
 * scheduler or an admin — no built-in cadence is promised) and the
 * visit-time check on the saved-searches page. There is deliberately no
 * daily/weekly/instant value: nothing in the system could honour it.
 */
export type SavedSearchAlertPreference = 'runner' | 'visit-only'

export interface SavedSearch {
  id: string
  name: string
  filters: {
    selectedType?: string
    selectedZone?: string
    priceRange?: PropertyPriceRange
    priceRangeVersion?: 2
    rooms?: number
    transaction?: string
    featuredOnly?: boolean
    sort?: string
    minArea?: string
    maxArea?: string
    searchQuery?: string
    virtualTourFilter?: 'all' | 'with' | 'without'
    /** Drawn polygon area (Phase 6); absent in older saved searches. */
    mapPolygon?: Array<{ lat: number; lng: number }>
  }
  /**
   * Alert mode (Phase 23); absent in older saved searches, which keep
   * the previous behaviour ('runner' — included whenever the alert
   * runner is invoked).
   */
  alertPreference?: SavedSearchAlertPreference
  /**
   * Organization (Phase 52): one optional folder name and up to 8 tags.
   * Private like the criteria — never in share links, email or logs.
   * Absent in older saved searches (= no folder, no tags).
   */
  folder?: string
  tags?: string[]
  createdAt: string
}

// Valuation Result
export interface ValuationResult {
  estimatedValue: number
  pricePerSqm: number
  confidenceRange: [number, number]
  marketTrend: string
  zoneAnalysis: string
  recommendations: string[]
  comparableProperties: Array<{
    title: string
    zone: string
    price: number
    areaSqm: number
    pricePerSqm: number
  }>
}

// ─── Coins / Loyalty System ───────────────────────────────────────────

export type CoinTransactionType =
  | 'welcome_bonus'
  | 'daily_login'
  | 'daily_streak_bonus'
  | 'view_property'
  | 'favorite'
  | 'contact_form'
  | 'book_viewing'
  | 'complete_viewing'
  | 'newsletter'
  | 'add_property'
  | 'save_search'
  | 'price_alert'
  | 'reward_redemption'
  | 'reward_featured'
  | 'reward_priority'
  | 'reward_valuation'
  | 'reward_voucher_5'
  | 'reward_voucher_10'
  | 'reward_highlight'
  | 'admin_bonus'

export interface CoinTransaction {
  id: string
  type: CoinTransactionType
  amount: number            // positive = earned, negative = spent
  description: string
  timestamp: string
  relatedId?: string        // property id, reward id, etc.
  balanceAfter?: number
}

export interface CoinReward {
  id: string
  title: string
  description: string
  cost: number              // coins needed
  icon: string              // lucide icon name
  category: 'listing' | 'service' | 'discount'
  duration?: string         // e.g. "7 zile"
  value?: string            // e.g. "5% reducere"
}

export interface CoinDailyStreak {
  lastLoginDate: string     // YYYY-MM-DD
  currentStreak: number
}

export type CoinRedemptionStatus = 'REQUESTED' | 'FULFILLED' | 'REJECTED' | 'CANCELLED'

export interface CoinRedemption {
  id: string
  rewardId: string
  title: string
  cost: number
  status: CoinRedemptionStatus
  requestedAt: string
  resolvedAt?: string
  resolutionNote?: string
}

export interface CoinAccountSnapshot {
  wallet: {
    balance: number
    lifetimeEarned: number
    lifetimeSpent: number
    currentStreak: number
    lastClaimDate: string
  }
  transactions: CoinTransaction[]
  rewards: CoinReward[]
  redemptions: CoinRedemption[]
  earned?: number
  alreadyClaimed?: boolean
  reason?: 'awarded' | 'duplicate' | 'daily_limit'
  redemptionId?: string
}

// ─── Coin Achievements ────────────────────────────────────────────────

export interface CoinAchievement {
  id: string
  title: string
  description: string
  icon: string              // lucide icon name
  tier: 'bronze' | 'silver' | 'gold' | 'platinum'
  target: number            // count needed to unlock
  metric: 'total_earned' | 'streak_days' | 'properties_viewed' | 'favorites' | 'viewings_booked' | 'searches_saved'
  reward: number           // coins awarded on unlock
  unlockedAt?: string
}

export interface UserAchievement {
  achievementId: string
  progress: number
  unlockedAt: string | null
}

// ─── Weekly Challenges ────────────────────────────────────────────────

export interface WeeklyChallenge {
  id: string
  title: string
  description: string
  icon: string
  target: number
  current: number
  reward: number
  type: 'view_properties' | 'save_favorites' | 'book_viewings' | 'share_search' | 'complete_profile'
  weekStart: string        // YYYY-MM-DD
  completed: boolean
  claimed: boolean
}

// ─── Leaderboard Entry ────────────────────────────────────────────────

export interface LeaderboardEntry {
  rank: number
  name: string
  initials: string
  balance: number
  streak: number
  isCurrentUser?: boolean
}
