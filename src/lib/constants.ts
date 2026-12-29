import type { StaffMember, Vizionare, DocTypeLabelMap } from './types'

// ─── Document type labels ──────────────────────────────────────────────────

export const DOC_TYPE_LABELS: DocTypeLabelMap = {
  id_card: 'Carte de Identitate',
  proof_of_income: 'Adeverinta de Venit',
  ownership_title: 'Act de Proprietate',
  land_registry_excerpt: 'Extras de Carte Funciara',
  fiscal_certificate: 'Certificat Fiscal',
  energy_certificate: 'Certificat Energetic',
  vizionare_sign: 'Fisa de Vizionare',
  brokerage_contract: 'Contract de Intermediere',
  owner_mandate: 'Mandat Proprietar',
  reservation_offer: 'Oferta / Rezervare',
  rental_contract: 'Contract de Inchiriere',
  handover_protocol: 'Predare-Primire',
  addendum: 'Act Aditional',
  termination_notice: 'Incetare Contract',
  other: 'Alt Document',
}

// ─── Property form constants ───────────────────────────────────────────────

export const PROPERTY_TYPES = [
  'Apartament', 'Garsoniera', 'Casa', 'Vila', 'Teren', 'Spatiu Comercial',
  'Birou', 'Depozit', 'Pensiune', 'Apartament Nou', 'Studio',
] as const

export const TRANSACTIONS = [
  { value: 'VANZARE', label: 'Vanzare' },
  { value: 'INCHIRIERE', label: 'Inchiriere' },
] as const

export const CURRENCIES = ['EUR', 'RON', 'USD'] as const

export const SECTOARE = [
  'Sector 1', 'Sector 2', 'Sector 3', 'Sector 4', 'Sector 5', 'Sector 6',
] as const

export const ZONES = [
  'Dorobanti', 'Victoriei', 'Floreasca', 'Aviatorilor', 'Primaverii',
  'Herastrau', 'Baneasa', 'Pipera', 'Barbu Vacarescu', 'Romană',
  'Universitate', 'Unirii', 'Centru Civic', 'Parlament',
  'Vitan', 'Titan', 'Pantelimon', 'Colentina', 'Obor',
  'Militari', 'Drumul Taberei', 'Ghencea', 'Rahova', 'Crangasi',
  'Grozavesti', 'Politehnica', 'Iancului', 'Mihai Bravu',
] as const

// ─── Date / Time constants ─────────────────────────────────────────────────

export const MONTH_NAMES_SHORT = [
  'Ian', 'Feb', 'Mar', 'Apr', 'Mai', 'Iun',
  'Iul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const

export const MONTH_NAMES_FULL = [
  'Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie',
  'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie',
] as const

export const DAY_NAMES_SHORT = ['Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm', 'Dum'] as const

export const DAY_NAMES_FULL = [
  'Luni', 'Marti', 'Miercuri', 'Joi', 'Vineri', 'Sambata', 'Duminica',
] as const

// ─── Vizionare status config ───────────────────────────────────────────────

export const VIZIONARE_STATUS_CONFIG: Record<
  Vizionare['status'],
  { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline'; className: string }
> = {
  pending: {
    label: 'In asteptare',
    variant: 'outline',
    className: 'bg-yellow-100 text-yellow-800 border-yellow-300 dark:bg-yellow-900/30 dark:text-yellow-400 dark:border-yellow-700',
  },
  confirmed: {
    label: 'Confirmata',
    variant: 'default',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-700',
  },
  checked_in: {
    label: 'Client prezent',
    variant: 'default',
    className: 'bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-900/30 dark:text-violet-400 dark:border-violet-700',
  },
  completed: {
    label: 'Finalizata',
    variant: 'secondary',
    className: 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-700',
  },
  cancelled: {
    label: 'Anulata',
    variant: 'destructive',
    className: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-900/30 dark:text-red-400 dark:border-red-700',
  },
  cancelled_by_client: {
    label: 'Anulată de client',
    variant: 'destructive',
    className: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-900/30 dark:text-red-400 dark:border-red-700',
  },
  cancelled_by_agent: {
    label: 'Anulată de agenție',
    variant: 'destructive',
    className: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-900/30 dark:text-red-400 dark:border-red-700',
  },
  no_show: {
    label: 'Neprezentat',
    variant: 'outline',
    className: 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/30 dark:text-orange-400 dark:border-orange-700',
  },
}

export const VIEWING_BOOKING_TERMS_VERSION = 'RO-VIEWING-BOOKING-1.0'

export const VIEWING_BOOKING_TERMS = {
  actual_viewing_required: true,
  no_automatic_penalty: true,
  cancellation_rule: 'Clientul anunță anularea cât mai curând; reprogramarea se face printr-o programare nouă.',
  no_show_rule: 'Neprezentarea este consemnată de agent numai după sfârșitul intervalului și 15 minute de grație.',
  viewing_report_rule: 'Fișa de vizionare se generează numai după confirmarea prezenței și finalizarea vizionării efective.',
  grace_minutes: 15,
} as const

// ─── localStorage keys ────────────────────────────────────────────────────

export const LS_KEYS = {
  USER_PROPERTIES: 'hqs_user_properties',
  VIZIONARI: 'hqs_vizionari',
  DOCUMENTS: 'hqs_documents',
  STAFF_AVAILABILITY: 'hqs_staff_availability',
  NOTIFICATIONS: 'hqs_notifications',
  SELECTED_VIZIONARE: 'hqs_selected_vizionare_id',
  FAVORITES: 'pm-favorites',
  RECENTLY_VIEWED: 'pm-recently-viewed',
  PRICE_ALERTS: 'pm-price-alerts',
  COOKIES_ACCEPTED: 'pm-cookies-accepted',
  ANNOUNCEMENT_DISMISSED: 'pm-announcement-dismissed',
  SAVED_SEARCHES: 'pm-saved-searches',
  SHORTLIST_META: 'pm-shortlist-meta',
  SAVED_SEARCH_CHECKS: 'pm-saved-search-checks',
  USER_PROFILE: 'pm-user-profile',
  VALUATION_HISTORY: 'pm-valuation-history',
  COINS_BALANCE: 'pm-coins-balance',
  COINS_TRANSACTIONS: 'pm-coins-transactions',
  COINS_STREAK: 'pm-coins-streak',
  COINS_REDEEMED: 'pm-coins-redeemed',
  COINS_ACHIEVEMENTS: 'pm-coins-achievements',
  COINS_CHALLENGES: 'pm-coins-challenges',
} as const

// ─── Default staff members (hardcoded for MVP) ─────────────────────────────

export const DEFAULT_STAFF: [StaffMember, ...StaffMember[]] = [
  { id: 'staff-1', name: 'Maria Ionescu', email: 'maria@hqs.ro', phone: '+40 721 123 456', role: 'Agent Imobiliar', avatarInitials: 'MI', isActive: true },
  { id: 'staff-2', name: 'Alexandru Popa', email: 'alex@hqs.ro', phone: '+40 722 234 567', role: 'Agent Imobiliar', avatarInitials: 'AP', isActive: true },
  { id: 'staff-3', name: 'Elena Dumitrescu', email: 'elena@hqs.ro', phone: '+40 723 345 678', role: 'Consilier Imobiliar', avatarInitials: 'ED', isActive: true },
  { id: 'staff-4', name: 'Cristian Marinescu', email: 'cristian@hqs.ro', phone: '+40 724 456 789', role: 'Director Vanzari', avatarInitials: 'CM', isActive: true },
]

// ─── Coin earn actions ──────────────────────────────────────────────────

export const COIN_EARN_RULES = {
  // Only actions with a live, server-verified award path are listed.
  // view_property / newsletter / add_property / contact / save-search /
  // price-alert awards were revoked (award_coin_action is service-role
  // only with no server caller) — promising them was fake.
  welcome_bonus: { coins: 25, label: 'Bonus de bun venit', description: '+25 monede la crearea portofelului' },
  daily_login: { coins: 5, label: 'Recompensă zilnică', description: '+5 monede pentru revendicarea zilnică' },
  daily_streak_bonus: { coins: 10, label: 'Bonus streak', description: '+10 monede bonus la fiecare 3 zile consecutive' },
  favorite: { coins: 3, label: 'Adăugare la favorite', description: '+3 monede pentru fiecare favorit nou' },
  book_viewing: { coins: 15, label: 'Vizionare confirmată', description: '+15 monede când echipa confirmă vizionarea' },
  complete_viewing: { coins: 25, label: 'Vizionare finalizată', description: '+25 monede pentru o vizionare completată' },
} as const
