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
    'programare-vizionare',
    'vizionarile-mele',
    'deal-room',
    'documente',
    'monede',
    'profil',
  ],
  OWNER: [
    'dashboard',
    'proprietatile-mele',
    'owner-dashboard',
    'vizionarile-mele',
    'deal-room',
    'documente',
    'monede',
    'profil',
  ],
  AGENT: [
    'dashboard',
    'crm',
    'adauga-proprietate',
    'vizionarile-mele',
    'deal-room',
    'documente',
    'disponibilitate-staff',
    'monede',
    'profil',
  ],
  ADMIN: [
    'admin',
    'dashboard',
    'crm',
    'admin-property-portfolio',
    'admin-owner-performance',
    'adauga-proprietate',
    'vizionarile-mele',
    'deal-room',
    'documente',
    'disponibilitate-staff',
    'monede',
    'profil',
  ],
}

const WORKSPACE_NAV_ORDER: Record<AccountRole, readonly string[]> = {
  CLIENT: ['dashboard', 'vizionarile-mele', 'deal-room', 'documente', 'monede'],
  OWNER: [
    'dashboard',
    'proprietatile-mele',
    'owner-dashboard',
    'vizionarile-mele',
    'deal-room',
    'documente',
    'monede',
  ],
  AGENT: [
    'dashboard',
    'crm',
    'vizionarile-mele',
    'deal-room',
    'documente',
    'disponibilitate-staff',
    'monede',
  ],
  ADMIN: [
    'admin',
    'crm',
    'admin-property-portfolio',
    'admin-owner-performance',
    'vizionarile-mele',
    'deal-room',
    'documente',
    'disponibilitate-staff',
    'monede',
  ],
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

function resolveItems(order: readonly string[]): AccountNavigationItem[] {
  return order.map((key) => ACCOUNT_ITEMS[key]).filter(Boolean)
}

export function getAccountMenuItems(role: AccountRole): AccountNavigationItem[] {
  return resolveItems(ACCOUNT_MENU_ORDER[role])
}

export function getAccountNavigationGroups(role: AccountRole) {
  const items = getAccountMenuItems(role)
  const workflow: PageKey[] = [
    'dashboard',
    'programare-vizionare',
    'vizionarile-mele',
    'deal-room',
    'documente',
  ]
  const account: PageKey[] = ['profil', 'monede']
  return [
    {
      label: '1. Parcursul tranzacției',
      items: items.filter((item) => workflow.includes(item.page)),
    },
    {
      label: '2. Proprietăți și administrare',
      items: items.filter(
        (item) => !workflow.includes(item.page) && !account.includes(item.page),
      ),
    },
    {
      label: '3. Cont și recompense',
      items: items.filter((item) => account.includes(item.page)),
    },
  ].filter((group) => group.items.length > 0)
}

export function getWorkspaceNavigation(role: AccountRole): AccountNavigationItem[] {
  return resolveItems(WORKSPACE_NAV_ORDER[role])
}

export function isAccountWorkspacePage(page: PageKey): boolean {
  return ACCOUNT_WORKSPACE_PAGES.has(page)
}
