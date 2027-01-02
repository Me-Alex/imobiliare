import {
  BadgeDollarSign,
  BarChart3,
  Building2,
  BriefcaseBusiness,
  Calculator,
  CalendarCheck,
  CalendarPlus,
  CircleDollarSign,
  FileText,
  LayoutDashboard,
  MapPin,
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
}

export interface MarketToolNavigationItem extends NavigationItem {
  shortLabel: string
  description: string
  badge?: string
  icon: LucideIcon
}

export interface AccountNavigationItem extends NavigationItem {
  description: string
  icon: LucideIcon
  step?: number
  shortLabel?: string
}

export interface WorkspaceNavigationItem extends AccountNavigationItem {
  shortLabel: string
}

export const PUBLIC_NAVIGATION: readonly NavigationItem[] = [
  { label: 'Acasă', page: 'acasa' },
  { label: 'Proprietăți', page: 'proprietati' },
  { label: 'Analiza pieței', page: 'analiza' },
  { label: 'Zone București', page: 'zone' },
  { label: 'Evaluare AI', page: 'evaluare' },
  { label: 'Calculator credit', page: 'calculator' },
  { label: 'Servicii', page: 'servicii' },
  { label: 'Cum funcționează', page: 'de-ce-noi' },
]

export const MARKET_TOOLS_NAVIGATION: readonly MarketToolNavigationItem[] = [
  {
    label: 'Analiza pieței București',
    shortLabel: 'Analiză €/m²',
    description: 'Evoluția prețurilor, cererea și randamentul din chirii',
    page: 'analiza',
    icon: BarChart3,
  },
  {
    label: 'Ghidul zonelor și sectoarelor',
    shortLabel: 'Zone & Sectoare',
    description: 'Harta interactivă a celor 6 sectoare și prețuri pe cartiere',
    page: 'zone',
    icon: MapPin,
  },
  {
    label: 'Evaluare AI gratuită',
    shortLabel: 'Evaluare AI',
    description: 'Estimează valoarea oricărei locuințe în 30 de secunde',
    badge: 'AI',
    page: 'evaluare',
    icon: BadgeDollarSign,
  },
  {
    label: 'Calculator credit ipotecar',
    shortLabel: 'Calculator rată',
    description: 'Simulează rata lunară, avansul și graficul de rambursare',
    page: 'calculator',
    icon: Calculator,
  },
]

const MARKET_TOOL_PAGES = new Set<PageKey>(
  MARKET_TOOLS_NAVIGATION.map((item) => item.page),
)

export function isMarketToolPage(page: PageKey): boolean {
  return MARKET_TOOL_PAGES.has(page)
}

const ACCOUNT_ITEMS: Record<string, AccountNavigationItem> = {
  dashboard: {
    label: 'Parcursul meu',
    page: 'dashboard',
    icon: LayoutDashboard,
    description: 'Pașii tăi în ordine, recomandări și dosare active',
  },
  admin: {
    label: 'Administrare',
    page: 'admin',
    icon: Shield,
    description: 'Utilizatori, moderare anunțuri și operațiuni',
  },
  crm: {
    label: 'Clienți & Solicitări',
    page: 'crm',
    icon: BriefcaseBusiness,
    description: 'Cereri noi, contacte și următoarea acțiune',
  },
  'owner-dashboard': {
    label: 'Statistici anunțuri',
    page: 'owner-dashboard',
    icon: BarChart3,
    description: 'Vizualizări, impresii după vizită și recomandări',
  },
  'proprietatile-mele': {
    label: 'Anunțurile mele',
    page: 'proprietatile-mele',
    icon: Building2,
    description: 'Proprietățile publicate, stare și editare',
  },
  'admin-property-portfolio': {
    label: 'Portofoliu anunțuri',
    page: 'proprietatile-mele',
    icon: Building2,
    description: 'Verificare proprietăți, status și calitate',
  },
  'admin-owner-performance': {
    label: 'Statistici proprietari',
    page: 'owner-dashboard',
    icon: BarChart3,
    description: 'Interes, feedback și prețuri pe proprietăți',
  },
  'adauga-proprietate': {
    label: 'Publică anunț',
    page: 'adauga-proprietate',
    icon: Plus,
    description: 'Adaugă o proprietate nouă pas cu pas',
  },
  'programare-vizionare': {
    label: 'Programează vizionare',
    page: 'programare-vizionare',
    icon: CalendarPlus,
    description: 'Alege proprietatea, ziua și intervalul orar',
  },
  'vizionarile-mele': {
    label: 'Vizionările mele',
    page: 'vizionarile-mele',
    icon: CalendarCheck,
    description: 'Programări confirmate, prezență și feedback',
  },
  'disponibilitate-staff': {
    label: 'Program echipă',
    page: 'disponibilitate-staff',
    icon: Users,
    description: 'Agenda echipei și intervalele disponibile',
  },
  'deal-room': {
    label: 'Oferte & Negociere',
    page: 'deal-room',
    icon: WalletCards,
    description: 'Propuneri de preț, contraoferte și stadiul tranzacției',
  },
  documente: {
    label: 'Acte & Semnare',
    page: 'documente',
    icon: FileText,
    description: 'Documentele tranzacției și semnătura electronică',
  },
  monede: {
    label: 'HQS Monede',
    page: 'monede',
    icon: CircleDollarSign,
    description: 'Soldul tău, activitate și beneficii deblocate',
  },
  profil: {
    label: 'Profil & Setări',
    page: 'profil',
    icon: User,
    description: 'Datele personale, notificări și preferințe',
  },
}

const ACCOUNT_MENU_ORDER: Record<AccountRole, readonly string[]> = {
  CLIENT: [
    'dashboard',
    'vizionarile-mele',
    'deal-room',
    'documente',
    'programare-vizionare',
    'profil',
    'monede',
  ],
  OWNER: [
    'dashboard',
    'proprietatile-mele',
    'owner-dashboard',
    'vizionarile-mele',
    'deal-room',
    'documente',
    'profil',
    'monede',
  ],
  AGENT: [
    'dashboard',
    'disponibilitate-staff',
    'crm',
    'vizionarile-mele',
    'deal-room',
    'documente',
    'adauga-proprietate',
    'profil',
    'monede',
  ],
  ADMIN: [
    'dashboard',
    'admin',
    'crm',
    'documente',
    'deal-room',
    'admin-property-portfolio',
    'admin-owner-performance',
    'adauga-proprietate',
    'vizionarile-mele',
    'disponibilitate-staff',
    'profil',
    'monede',
  ],
}

const ROLE_STEPS: Record<AccountRole, readonly { key: string; shortLabel: string }[]> = {
  CLIENT: [
    { key: 'vizionarile-mele', shortLabel: 'Vizionări' },
    { key: 'deal-room', shortLabel: 'Oferte' },
    { key: 'documente', shortLabel: 'Acte' },
  ],
  OWNER: [
    { key: 'proprietatile-mele', shortLabel: 'Anunțuri' },
    { key: 'owner-dashboard', shortLabel: 'Statistici' },
    { key: 'vizionarile-mele', shortLabel: 'Vizionări' },
    { key: 'deal-room', shortLabel: 'Oferte' },
    { key: 'documente', shortLabel: 'Acte' },
  ],
  AGENT: [
    { key: 'disponibilitate-staff', shortLabel: 'Program' },
    { key: 'crm', shortLabel: 'Clienți' },
    { key: 'vizionarile-mele', shortLabel: 'Vizionări' },
    { key: 'deal-room', shortLabel: 'Oferte' },
    { key: 'documente', shortLabel: 'Acte' },
  ],
  ADMIN: [
    { key: 'admin', shortLabel: 'Administrare' },
    { key: 'crm', shortLabel: 'Clienți' },
    { key: 'documente', shortLabel: 'Acte' },
    { key: 'deal-room', shortLabel: 'Oferte' },
  ],
}

const WORKSPACE_HOME: Record<AccountRole, { key: string; shortLabel: string }> = {
  CLIENT: { key: 'dashboard', shortLabel: 'Parcursul meu' },
  OWNER: { key: 'dashboard', shortLabel: 'Parcursul meu' },
  AGENT: { key: 'dashboard', shortLabel: 'Parcursul meu' },
  ADMIN: { key: 'dashboard', shortLabel: 'Parcursul meu' },
}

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
])

function resolveItem(key: string): AccountNavigationItem | undefined {
  return ACCOUNT_ITEMS[key]
}

function withRoleSteps(role: AccountRole, item: AccountNavigationItem, key: string): AccountNavigationItem {
  const stepIndex = ROLE_STEPS[role].findIndex((step) => step.key === key)
  if (stepIndex === -1) return { ...item, shortLabel: item.shortLabel ?? item.label }
  return {
    ...item,
    step: stepIndex + 1,
    shortLabel: ROLE_STEPS[role][stepIndex].shortLabel,
    label: `${stepIndex + 1}. ${ROLE_STEPS[role][stepIndex].shortLabel}`,
  }
}

function resolveItems(role: AccountRole, order: readonly string[]): AccountNavigationItem[] {
  return order
    .map((key) => {
      const item = resolveItem(key)
      return item ? withRoleSteps(role, item, key) : null
    })
    .filter((item): item is AccountNavigationItem => Boolean(item))
}

export function getRoleSteps(role: AccountRole) {
  return ROLE_STEPS[role].map((step, index) => ({
    ...step,
    step: index + 1,
    item: resolveItem(step.key)!,
  }))
}

export function getAccountMenuItems(role: AccountRole): AccountNavigationItem[] {
  return resolveItems(role, ACCOUNT_MENU_ORDER[role])
}

export function getAccountNavigationGroups(role: AccountRole) {
  const items = getAccountMenuItems(role)
  const stepPages = new Set(ROLE_STEPS[role].map((step) => resolveItem(step.key)?.page))
  const account: PageKey[] = ['profil', 'monede']
  return [
    {
      label: 'Parcursul meu',
      items: items.filter((item) => item.page === 'dashboard' || stepPages.has(item.page)),
    },
    {
      label: 'Instrumente',
      items: items.filter(
        (item) => item.page !== 'dashboard' && !stepPages.has(item.page) && !account.includes(item.page),
      ),
    },
    {
      label: 'Cont',
      items: items.filter((item) => account.includes(item.page)),
    },
  ].filter((group) => group.items.length > 0)
}

export function getWorkspaceNavigation(role: AccountRole): WorkspaceNavigationItem[] {
  const home = WORKSPACE_HOME[role]
  const homeItem = resolveItem(home.key)
  const steps = ROLE_STEPS[role].map((step, index) => {
    const item = resolveItem(step.key)!
    return {
      ...item,
      step: index + 1,
      shortLabel: step.shortLabel,
      label: `${index + 1}. ${step.shortLabel}`,
    }
  })
  return [
    ...(homeItem ? [{ ...homeItem, shortLabel: home.shortLabel }] : []),
    ...steps,
  ]
}

export function isAccountWorkspacePage(page: PageKey): boolean {
  return ACCOUNT_WORKSPACE_PAGES.has(page)
}
