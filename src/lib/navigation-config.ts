import {
  BarChart3,
  Building2,
  BriefcaseBusiness,
  CalendarCheck,
  CalendarPlus,
  Bookmark,
  CircleDollarSign,
  Heart,
  FileText,
  LayoutDashboard,
  Plus,
  Shield,
  User,
  Users,
  WalletCards,
  type LucideIcon,
} from 'lucide-react'
import type { AccountRole } from '@/lib/account-roles'
import { t, type ChromeKey, type Locale } from '@/lib/i18n'
import type { PageKey } from '@/store/slices/navigation'

export interface NavigationItem {
  label: string
  page: PageKey
  children?: readonly NavigationItem[]
}
export interface AccountNavigationItem extends NavigationItem {
  description: string
  icon: LucideIcon
  /** Dictionary keys (Phase 59): label/description resolve per locale. */
  labelKey: ChromeKey
  descriptionKey: ChromeKey
}

export const PUBLIC_NAVIGATION: readonly NavigationItem[] = [
  { label: 'Proprietăți', page: 'proprietati' },
  {
    label: 'Zone & piață',
    page: 'zone',
    children: [
      { label: 'Zone', page: 'zone' },
      { label: 'Analiză piață', page: 'analiza' },
    ],
  },
  {
    label: 'Vând',
    page: 'evaluare',
    children: [
      { label: 'Evaluare proprietate', page: 'evaluare' },
      { label: 'Adaugă proprietate', page: 'adauga-proprietate' },
      { label: 'Servicii pentru proprietari', page: 'servicii' },
    ],
  },
  { label: 'Calculator', page: 'calculator' },
  {
    label: 'Despre / Contact',
    page: 'de-ce-noi',
    children: [
      { label: 'Despre noi', page: 'de-ce-noi' },
      { label: 'Contact', page: 'contact' },
    ],
  },
]

const ACCOUNT_ITEMS: Record<string, AccountNavigationItem> = {
  dashboard: { label: 'Dosarele mele', page: 'dashboard', icon: LayoutDashboard, description: 'Rezumatul și prioritățile contului', labelKey: 'account.nav.dashboard.label', descriptionKey: 'account.nav.dashboard.description' },
  admin: { label: 'Operațiuni și audit', page: 'admin', icon: Shield, description: 'Cozi de lucru, moderare și jurnal de audit', labelKey: 'account.nav.admin.label', descriptionKey: 'account.nav.admin.description' },
  crm: { label: 'Clienți și solicitări', page: 'crm', icon: BriefcaseBusiness, description: 'Solicitări, contacte și următoarea acțiune', labelKey: 'account.nav.crm.label', descriptionKey: 'account.nav.crm.description' },
  'owner-dashboard': { label: 'Performanță', page: 'owner-dashboard', icon: BarChart3, description: 'Interes, feedback și recomandări', labelKey: 'account.nav.ownerDashboard.label', descriptionKey: 'account.nav.ownerDashboard.description' },
  'proprietatile-mele': { label: 'Proprietățile mele', page: 'proprietatile-mele', icon: Building2, description: 'Anunțuri, stare și administrare', labelKey: 'account.nav.myProperties.label', descriptionKey: 'account.nav.myProperties.description' },
  'admin-property-portfolio': { label: 'Portofoliu', page: 'proprietatile-mele', icon: Building2, description: 'Audit proprietăți, status și calitate', labelKey: 'account.nav.adminPortfolio.label', descriptionKey: 'account.nav.adminPortfolio.description' },
  'admin-owner-performance': { label: 'Performanță proprietari', page: 'owner-dashboard', icon: BarChart3, description: 'Interes, feedback și prețuri pe proprietăți', labelKey: 'account.nav.adminOwnerPerformance.label', descriptionKey: 'account.nav.adminOwnerPerformance.description' },
  'adauga-proprietate': { label: 'Adaugă proprietate', page: 'adauga-proprietate', icon: Plus, description: 'Publică un anunț nou', labelKey: 'account.nav.addProperty.label', descriptionKey: 'account.nav.addProperty.description' },
  'programare-vizionare': { label: 'Programează', page: 'programare-vizionare', icon: CalendarPlus, description: 'Alege proprietatea și intervalul', labelKey: 'account.nav.bookViewing.label', descriptionKey: 'account.nav.bookViewing.description' },
  'vizionarile-mele': { label: 'Vizionări', page: 'vizionarile-mele', icon: CalendarCheck, description: 'Programări, prezență și feedback', labelKey: 'account.nav.myViewings.label', descriptionKey: 'account.nav.myViewings.description' },
  'disponibilitate-staff': { label: 'Disponibilitatea echipei', page: 'disponibilitate-staff', icon: Users, description: 'Agenda echipei și intervalele libere', labelKey: 'account.nav.teamAvailability.label', descriptionKey: 'account.nav.teamAvailability.description' },
  'deal-room': { label: 'Tranzacții', page: 'deal-room', icon: WalletCards, description: 'Oferte, documente și pașii următori', labelKey: 'account.nav.dealRoom.label', descriptionKey: 'account.nav.dealRoom.description' },
  documente: { label: 'Documente', page: 'documente', icon: FileText, description: 'Documente, versiuni și semnături', labelKey: 'account.nav.documents.label', descriptionKey: 'account.nav.documents.description' },
  monede: { label: 'Recompense', page: 'monede', icon: CircleDollarSign, description: 'Monede HQS: sold, activitate și recompense', labelKey: 'account.nav.rewards.label', descriptionKey: 'account.nav.rewards.description' },
  favorite: { label: 'Favorite', page: 'favorite', icon: Heart, description: 'Proprietăți salvate pentru comparație', labelKey: 'account.nav.favorites.label', descriptionKey: 'account.nav.favorites.description' },
  'cautari-salvate': { label: 'Căutări salvate', page: 'cautari-salvate', icon: Bookmark, description: 'Criterii salvate, verificate la vizită', labelKey: 'account.nav.savedSearches.label', descriptionKey: 'account.nav.savedSearches.description' },
  profil: { label: 'Profil', page: 'profil', icon: User, description: 'Datele și preferințele contului', labelKey: 'account.nav.profile.label', descriptionKey: 'account.nav.profile.description' },
}

const ACCOUNT_MENU_ORDER: Record<AccountRole, readonly string[]> = {
  CLIENT: ['dashboard', 'vizionarile-mele', 'favorite', 'cautari-salvate', 'deal-room', 'profil'],
  OWNER: ['dashboard', 'proprietatile-mele', 'vizionarile-mele', 'deal-room', 'owner-dashboard', 'profil'],
  AGENT: ['dashboard', 'crm', 'vizionarile-mele', 'deal-room', 'disponibilitate-staff', 'profil'],
  ADMIN: ['admin', 'crm', 'admin-property-portfolio', 'vizionarile-mele', 'deal-room', 'profil'],
}

const WORKSPACE_NAV_ORDER: Record<AccountRole, readonly string[]> = ACCOUNT_MENU_ORDER

const ACCOUNT_WORKSPACE_PAGES = new Set<PageKey>([
  'admin',
  'adauga-proprietate',
  'dashboard',
  'programare-vizionare',
  'disponibilitate-staff',
  'vizionarile-mele',
  'documente',
  'profil',
  'monede',
  'deal-room',
  'crm',
  'owner-dashboard',
  'proprietatile-mele',
  'favorite',
  'cautari-salvate',
])

function resolveItems(order: readonly string[], locale: Locale): AccountNavigationItem[] {
  return order
    .map((key) => ACCOUNT_ITEMS[key])
    .filter((item): item is AccountNavigationItem => Boolean(item))
    .map((item) => ({
      ...item,
      label: t(locale, item.labelKey),
      description: t(locale, item.descriptionKey),
    }))
}

/**
 * Account chrome locale (Phase 59): callers pass the account-stored
 * locale; the default keeps every existing Romanian surface unchanged.
 */
export function getAccountMenuItems(role: AccountRole, locale: Locale = 'ro'): AccountNavigationItem[] {
  return resolveItems(ACCOUNT_MENU_ORDER[role], locale)
}

export function getAccountNavigationGroups(role: AccountRole, locale: Locale = 'ro') {
  const items = getAccountMenuItems(role, locale)
  const workflow: PageKey[] = ['dashboard', 'programare-vizionare', 'vizionarile-mele', 'favorite', 'cautari-salvate', 'deal-room', 'documente']
  const account: PageKey[] = ['profil']
  return [
    { label: t(locale, 'account.group.workflow'), items: items.filter(item => workflow.includes(item.page)) },
    { label: t(locale, 'account.group.propertiesTeam'), items: items.filter(item => !workflow.includes(item.page) && !account.includes(item.page)) },
    { label: t(locale, 'account.group.myAccount'), items: items.filter(item => account.includes(item.page)) },
  ].filter(group => group.items.length > 0)

}

export function getWorkspaceNavigation(role: AccountRole, locale: Locale = 'ro'): AccountNavigationItem[] {
  return resolveItems(WORKSPACE_NAV_ORDER[role], locale)
}

export function isAccountWorkspacePage(page: PageKey): boolean {
  return ACCOUNT_WORKSPACE_PAGES.has(page)
}
