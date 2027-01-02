import {
  BadgeDollarSign,
  BarChart3,
  Bot,
  Building2,
  Calculator,
  CalendarCheck,
  CalendarPlus,
  Camera,
  CircleDollarSign,
  Compass,
  FileSignature,
  Handshake,
  Heart,
  Home,
  LineChart,
  MapPin,
  PlusCircle,
  Search,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import type { PageKey } from '@/store/slices/navigation'

export type FlowPersonaId = 'buyer' | 'owner' | 'explorer'

export interface FlowStepNode {
  stepNumber: number
  title: string
  subtitle: string
  description: string
  features: readonly string[]
  primaryAction: {
    label: string
    page: PageKey
  }
  secondaryAction?: {
    label: string
    page: PageKey
  }
  icon: LucideIcon
}

export interface FlowPersonaTrack {
  id: FlowPersonaId
  tabLabel: string
  badge: string
  headline: string
  summary: string
  steps: readonly FlowStepNode[]
}

export type PlatformNodeAction =
  | { kind: 'page'; page: PageKey }
  | { kind: 'chat' }
  | { kind: 'favorites' }

export interface PlatformTreeLeaf {
  id: string
  label: string
  plainHint: string
  badge?: string
  icon: LucideIcon
  action: PlatformNodeAction
}

export interface PlatformTreeBranch {
  id: string
  order: string
  title: string
  question: string
  accentClass: string
  badgeClass: string
  iconBgClass: string
  icon: LucideIcon
  items: readonly PlatformTreeLeaf[]
}

export const PLATFORM_FLOW_TRACKS: readonly FlowPersonaTrack[] = [
  {
    id: 'buyer',
    tabLabel: 'Cumpăr sau închiriez',
    badge: 'Parcurs în 4 pași simpli',
    headline: 'De la prima căutare până la cheile locuinței, fără drumuri inutile',
    summary:
      'Urmează pașii în ordine sau deschide direct etapa în care te afli acum.',
    steps: [
      {
        stepNumber: 1,
        title: 'Caută și compară locuințe',
        subtitle: 'Găsește rapid ce ți se potrivește',
        description:
          'Filtrezi ofertele după zonă, buget și camere, explorezi harta interactivă și vizitezi locuința din fotoliu prin turul virtual 360°.',
        features: [
          'Filtre clare & hartă pe cartiere',
          'Tur virtual 360° și galerie foto',
          'Comparare paralelă a ofertelor',
          'Salvare la favorite & alerte de preț',
        ],
        primaryAction: { label: 'Caută proprietăți', page: 'proprietati' },
        secondaryAction: { label: 'Vezi ghidul zonelor', page: 'zone' },
        icon: Search,
      },
      {
        stepNumber: 2,
        title: 'Verifică prețul și rata lunară',
        subtitle: 'Știi exact cât costă totul',
        description:
          'Compari prețul pe m² cu media cartierului și calculezi pe loc rata bancară, avansul și costurile notariale.',
        features: [
          'Preț corect față de media zonei',
          'Calculator rată credit ipotecar',
          'Estimare avans și taxe notariale',
          'Evaluator AI pentru orice adresă',
        ],
        primaryAction: { label: 'Calculează rata', page: 'calculator' },
        secondaryAction: { label: 'Analiza prețurilor', page: 'analiza' },
        icon: Calculator,
      },
      {
        stepNumber: 3,
        title: 'Programează vizionarea & Check-in',
        subtitle: 'De la rezervare până la Fișa de vizionare',
        description:
          'Alegi ziua și ora în calendar, agentul confirmă prezența la locație (Check-in), apoi semnezi simplu Fișa de vizionare și lași feedback.',
        features: [
          'Programare vizionare în 3 pași + Google Calendar / .ics',
          'Check-in la locație & finalizare vizită',
          'Fișă de vizionare (semnătură simplă, fără comision)',
          'Feedback după vizionare & HQS Monede',
        ],
        primaryAction: { label: 'Programează vizionare', page: 'programare-vizionare' },
        secondaryAction: { label: 'Vizionările mele', page: 'vizionarile-mele' },
        icon: CalendarPlus,
      },
      {
        stepNumber: 4,
        title: 'Ofertă, documente PDF și semnătură eIDAS',
        subtitle: 'Totul legat în același dosar digital',
        description:
          'Trimiți oferta în Camera Tranzacției, completezi o singură dată datele pentru agent, încarci CI și semnezi electronic tipărit sau desenat cu amprentă SHA-256.',
        features: [
          'Ofertă & contraofertă în Camera Tranzacției (Deal Room)',
          'Cele 6 acte legale PDF (Intermediere, Rezervare, Închiriere, Predare-primire)',
          'Semnătură electronică tipărită sau desenată (SHA-256, eIDAS)',
          'Drept de retragere 14 zile & jurnal complet de audit',
        ],
        primaryAction: { label: 'Oferte & negociere', page: 'deal-room' },
        secondaryAction: { label: 'Acte & semnare', page: 'documente' },
        icon: Handshake,
      },
    ],
  },
  {
    id: 'owner',
    tabLabel: 'Vând sau dau în chirie',
    badge: 'Ghid clar pentru proprietari',
    headline: 'Evaluează corect, prezintă impecabil și urmărește fiecare ofertă',
    summary:
      'Ai control complet asupra anunțului, vizionărilor, ofertelor de preț și documentelor.',
    steps: [
      {
        stepNumber: 1,
        title: 'Află valoarea corectă a proprietății',
        subtitle: 'Începe cu un preț realist',
        description:
          'Obții gratuit o estimare orientativă bazată pe inteligență artificială și pe prețurile reale din cartierul tău.',
        features: [
          'Estimare AI în 30 de secunde',
          'Interval minim – mediu – maxim',
          'Argumente care cresc valoarea',
          'Pachete foto și tur virtual 360°',
        ],
        primaryAction: { label: 'Evaluează gratuit cu AI', page: 'evaluare' },
        secondaryAction: { label: 'Servicii foto & 360°', page: 'servicii' },
        icon: BadgeDollarSign,
      },
      {
        stepNumber: 2,
        title: 'Publică anunțul pas cu pas',
        subtitle: 'Prezentare completă și convingătoare',
        description:
          'Completezi detaliile esențiale, adaugi fotografiile, poziția pe hartă și turul 360° într-un formular simplu și ghidat.',
        features: [
          'Formular ghidat fără termeni complicați',
          'Galerie foto & localizare pe hartă',
          'Suport pentru tur virtual 360°',
          'Administrare simplă din cont',
        ],
        primaryAction: { label: 'Publică anunț nou', page: 'adauga-proprietate' },
        secondaryAction: { label: 'Anunțurile mele', page: 'proprietatile-mele' },
        icon: PlusCircle,
      },
      {
        stepNumber: 3,
        title: 'Vezi interesul și vizionările',
        subtitle: 'Știi permanent ce spun vizitatorii',
        description:
          'Urmărești numărul de vizualizări, programările confirmate și feedbackul real lăsat de clienți după vizită.',
        features: [
          'Statistici de vizualizări și interes',
          'Calendarul vizionărilor programate',
          'Impresii reale după fiecare vizită',
          'Recomandări pentru vânzare mai rapidă',
        ],
        primaryAction: { label: 'Statistici proprietar', page: 'owner-dashboard' },
        secondaryAction: { label: 'Programări vizionări', page: 'vizionarile-mele' },
        icon: LineChart,
      },
      {
        stepNumber: 4,
        title: 'Primește oferte și semnează',
        subtitle: 'Închide tranzacția organizat',
        description:
          'Răspunzi la oferte, accepți condițiile convenabile și parcurgi lista de acte până la semnarea finală.',
        features: [
          'Oferte și contraoferte centralizate',
          'Listă clară cu actele necesare',
          'Semnare electronică din browser',
          'Sprijin dedicat din partea agentului',
        ],
        primaryAction: { label: 'Vezi ofertele primite', page: 'deal-room' },
        secondaryAction: { label: 'Dosar acte', page: 'documente' },
        icon: FileSignature,
      },
    ],
  },
  {
    id: 'explorer',
    tabLabel: 'Explorez piața & calculez',
    badge: 'Acces liber, fără cont',
    headline: 'Instrumente gratuite ca să înțelegi piața din București înainte să decizi',
    summary:
      'Folosește oricare dintre cele 4 instrumente deschise tuturor vizitatorilor.',
    steps: [
      {
        stepNumber: 1,
        title: 'Analiza prețurilor din București',
        subtitle: 'Cifre actualizate pe €/m²',
        description:
          'Vezi cum au evoluat prețurile, care este raportul cerere-ofertă și ce randament aduc chiriile.',
        features: [
          'Evoluție preț mediu €/m²',
          'Vânzare vs. închiriere',
          'Comparație între cartiere',
          'Indicatori clari de tendință',
        ],
        primaryAction: { label: 'Deschide analiza pieței', page: 'analiza' },
        icon: BarChart3,
      },
      {
        stepNumber: 2,
        title: 'Ghidul celor 6 sectoare și zone',
        subtitle: 'Descoperă cartierul potrivit',
        description:
          'Explorezi harta Bucureștiului pe sectoare și afli rapid prețurile medii, transportul și facilitățile fiecărei zone.',
        features: [
          'Harta interactivă pe sectoare',
          'Prețuri medii pe cartiere',
          'Metrou, parcuri și școli',
          'Filtrare rapidă a ofertelor din zonă',
        ],
        primaryAction: { label: 'Explorează zonele', page: 'zone' },
        icon: MapPin,
      },
      {
        stepNumber: 3,
        title: 'Evaluator AI de proprietate',
        subtitle: 'Cât face un apartament sau o casă?',
        description:
          'Completezi câteva detalii despre locuință și primești pe loc estimarea de piață plus factorii care influențează prețul.',
        features: [
          'Calcul instant cu AI',
          'Raport ușor de citit',
          'Istoric al evaluărilor tale',
          'Util atât la cumpărare, cât și la vânzare',
        ],
        primaryAction: { label: 'Începe evaluarea AI', page: 'evaluare' },
        icon: Sparkles,
      },
      {
        stepNumber: 4,
        title: 'Calculator rată & credit ipotecar',
        subtitle: 'Planifică bugetul fără surprize',
        description:
          'Simulezi avansul, dobânda și perioada creditului pentru a vedea rata lunară și graficul complet de rambursare.',
        features: [
          'Rată lunară calculată instant',
          'Simulare avans 15% – 50%',
          'Cost total și DAE explicat simplu',
          'Grafic de rambursare pe ani',
        ],
        primaryAction: { label: 'Deschide calculatorul', page: 'calculator' },
        icon: Calculator,
      },
    ],
  },
]

export const PLATFORM_TREE_BRANCHES: readonly PlatformTreeBranch[] = [
  {
    id: 'discover',
    order: 'Ramura 1',
    title: 'Căutare & Proprietăți',
    question: '„Vreau să văd locuințele disponibile”',
    accentClass: 'border-emerald-500/30 bg-emerald-500/[0.04]',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    iconBgClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    icon: Home,
    items: [
      {
        id: 'catalog',
        label: 'Catalog proprietăți',
        plainHint: 'Apartamente, case, vile, terenuri și spații comerciale cu filtre clare',
        badge: 'Principal',
        icon: Building2,
        action: { kind: 'page', page: 'proprietati' },
      },
      {
        id: 'zones',
        label: 'Harta și ghidul cartierelor',
        plainHint: 'Cele 6 sectoare din București explicate cu prețuri și facilități',
        icon: Compass,
        action: { kind: 'page', page: 'zone' },
      },
      {
        id: 'favorites',
        label: 'Favorite & comparare oferte',
        plainHint: 'Salvează locuințele preferate și compară-le una lângă alta',
        icon: Heart,
        action: { kind: 'favorites' },
      },
    ],
  },
  {
    id: 'market',
    order: 'Ramura 2',
    title: 'Piață & Calculatoare',
    question: '„Vreau să verific prețurile și bugetul”',
    accentClass: 'border-teal-500/30 bg-teal-500/[0.04]',
    badgeClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300',
    iconBgClass: 'bg-teal-500/15 text-teal-600 dark:text-teal-400',
    icon: BarChart3,
    items: [
      {
        id: 'analytics',
        label: 'Analiza pieței (€/m²)',
        plainHint: 'Tendințe de preț, tranzacții lunare și randament din chirii',
        badge: 'Gratuit',
        icon: BarChart3,
        action: { kind: 'page', page: 'analiza' },
      },
      {
        id: 'valuation',
        label: 'Evaluare AI gratuită',
        plainHint: 'Află în 30 de secunde cât valorează o locuință',
        badge: 'AI',
        icon: BadgeDollarSign,
        action: { kind: 'page', page: 'evaluare' },
      },
      {
        id: 'mortgage',
        label: 'Calculator credit ipotecar',
        plainHint: 'Estimează rata lunară, avansul necesar și costul total',
        icon: Calculator,
        action: { kind: 'page', page: 'calculator' },
      },
    ],
  },
  {
    id: 'transaction',
    order: 'Ramura 3',
    title: 'Vizionări, Oferte & Acte',
    question: '„Vreau să vizitez, să negociez și să semnez”',
    accentClass: 'border-sky-500/30 bg-sky-500/[0.04]',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    iconBgClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    icon: Handshake,
    items: [
      {
        id: 'book-viewing',
        label: 'Programare vizionare (3 pași)',
        plainHint: 'Alegere proprietate, agent + interval liber și consimțământ GDPR',
        badge: 'Pasul 1',
        icon: CalendarPlus,
        action: { kind: 'page', page: 'programare-vizionare' },
      },
      {
        id: 'my-viewings',
        label: 'Vizionările mele, Check-in & Feedback',
        plainHint: 'Confirmare, Check-in la locație, finalizare vizită și evaluare',
        badge: 'Pasul 2',
        icon: CalendarCheck,
        action: { kind: 'page', page: 'vizionarile-mele' },
      },
      {
        id: 'offers',
        label: 'Camera Tranzacției (Oferte & Deal Room)',
        plainHint: 'Propunere ofertă, contraofertă, acceptare și cerințe acte',
        badge: 'Pasul 3',
        icon: Handshake,
        action: { kind: 'page', page: 'deal-room' },
      },
      {
        id: 'documents',
        label: 'Dosar Documente PDF & Semnătură eIDAS',
        plainHint: 'Fișă vizionare, Mandat, Intermediere, Rezervare, Închiriere, Predare-primire & semnare SHA-256',
        badge: 'Pasul 4',
        icon: FileSignature,
        action: { kind: 'page', page: 'documente' },
      },
    ],
  },
  {
    id: 'services',
    order: 'Ramura 4',
    title: 'Proprietari, Servicii & Suport',
    question: '„Vreau să public un anunț sau să cer ajutor”',
    accentClass: 'border-amber-500/30 bg-amber-500/[0.04]',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    iconBgClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    icon: Sparkles,
    items: [
      {
        id: 'publish',
        label: 'Publică un anunț',
        plainHint: 'Adaugă proprietatea ta cu poze, hartă și detalii verificate',
        icon: PlusCircle,
        action: { kind: 'page', page: 'adauga-proprietate' },
      },
      {
        id: 'services-packages',
        label: 'Servicii foto, tur 360° & promovare',
        plainHint: 'Alege fotografie profesională, tur virtual sau pregătire acte',
        icon: Camera,
        action: { kind: 'page', page: 'servicii' },
      },
      {
        id: 'coins',
        label: 'Recompense HQS Monede',
        plainHint: 'Primești monede pentru acțiuni utile și deblochezi beneficii',
        icon: CircleDollarSign,
        action: { kind: 'page', page: 'monede' },
      },
      {
        id: 'ai-advisor',
        label: 'Consultant virtual AI',
        plainHint: 'Pune orice întrebare despre zone, prețuri, acte sau pași',
        badge: '24/7',
        icon: Bot,
        action: { kind: 'chat' },
      },
    ],
  },
]
