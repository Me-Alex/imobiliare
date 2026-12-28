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
import type { PageKey } from '@/store/slices/navigation'

export interface NavigationItem {
  label: string
  page: PageKey
  children?: readonly NavigationItem[]
}
export interface AccountNavigationItem extends NavigationItem {
  description: string
  icon: LucideIcon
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
  dashboard: { label: 'Dosarele mele', page: 'dashboard', icon: LayoutDashboard, description: 'Rezumatul și prioritățile contului' },
  admin: { label: 'Operațiuni și audit', page: 'admin', icon: Shield, description: 'Cozi de lucru, moderare și jurnal de audit' },
  crm: { label: 'Clienți și solicitări', page: 'crm', icon: BriefcaseBusiness, description: 'Solicitări, contacte și următoarea acțiune' },
  'owner-dashboard': { label: 'Performanță', page: 'owner-dashboard', icon: BarChart3, description: 'Interes, feedback și recomandări' },
  'proprietatile-mele': { label: 'Proprietățile mele', page: 'proprietatile-mele', icon: Building2, description: 'Anunțuri, stare și administrare' },
  'admin-property-portfolio': { label: 'Portofoliu', page: 'proprietatile-mele', icon: Building2, description: 'Audit proprietăți, status și calitate' },
  'admin-owner-performance': { label: 'Performanță proprietari', page: 'owner-dashboard', icon: BarChart3, description: 'Interes, feedback și prețuri pe proprietăți' },
  'adauga-proprietate': { label: 'Adaugă proprietate', page: 'adauga-proprietate', icon: Plus, description: 'Publică un anunț nou' },
  'programare-vizionare': { label: 'Programează', page: 'programare-vizionare', icon: CalendarPlus, description: 'Alege proprietatea și intervalul' },
  'vizionarile-mele': { label: 'Vizionări', page: 'vizionarile-mele', icon: CalendarCheck, description: 'Programări, prezență și feedback' },
  'disponibilitate-staff': { label: 'Disponibilitatea echipei', page: 'disponibilitate-staff', icon: Users, description: 'Agenda echipei și intervalele libere' },
  'deal-room': { label: 'Tranzacții', page: 'deal-room', icon: WalletCards, description: 'Oferte, documente și pașii următori' },
  documente: { label: 'Documente', page: 'documente', icon: FileText, description: 'Documente, versiuni și semnături' },
  monede: { label: 'Recompense', page: 'monede', icon: CircleDollarSign, description: 'Monede HQS: sold, activitate și recompense' },
  favorite: { label: 'Favorite', page: 'favorite', icon: Heart, description: 'Proprietăți salvate pentru comparație' },
  'cautari-salvate': { label: 'Căutări salvate', page: 'cautari-salvate', icon: Bookmark, description: 'Criterii salvate, verificate la vizită' },
  profil: { label: 'Profil', page: 'profil', icon: User, description: 'Datele și preferințele contului' },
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

function resolveItems(order: readonly string[]): AccountNavigationItem[] {
  return order.map((key) => ACCOUNT_ITEMS[key]).filter((item): item is AccountNavigationItem => Boolean(item))
}

export function getAccountMenuItems(role: AccountRole): AccountNavigationItem[] {
  return resolveItems(ACCOUNT_MENU_ORDER[role])
}

export function getAccountNavigationGroups(role: AccountRole) {
  const items = getAccountMenuItems(role)
  const workflow: PageKey[] = ['dashboard', 'programare-vizionare', 'vizionarile-mele', 'favorite', 'cautari-salvate', 'deal-room', 'documente']
  const account: PageKey[] = ['profil']
  return [
    { label: 'Dosare și programări', items: items.filter(item => workflow.includes(item.page)) },
    { label: 'Proprietăți și echipă', items: items.filter(item => !workflow.includes(item.page) && !account.includes(item.page)) },
    { label: 'Contul meu', items: items.filter(item => account.includes(item.page)) },
  ].filter(group => group.items.length > 0)

}

export function getWorkspaceNavigation(role: AccountRole): AccountNavigationItem[] {
  return resolveItems(WORKSPACE_NAV_ORDER[role])
}

export function isAccountWorkspacePage(page: PageKey): boolean {
  return ACCOUNT_WORKSPACE_PAGES.has(page)
}
