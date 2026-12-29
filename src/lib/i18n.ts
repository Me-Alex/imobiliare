/**
 * English i18n foundation (Phase 9 slice 2) — deliberately minimal.
 *
 * Scope: public chrome only (nav, home, catalog, listing-detail labels)
 * for the read-only English routes under /en. Romanian remains the
 * default and its routes are unchanged.
 *
 * NOT translated (by design, documented in PHASE9-SLICE2.md):
 * - Listing content (titles, descriptions, zone names) — stays Romanian
 *   and is labelled as such on English pages. No machine-translation
 *   claims are made anywhere.
 * - The interactive app (search, account, deal room, documents, admin),
 *   legal pages, emails/notifications, and SEO copy beyond /en metadata.
 * - The root <html lang="ro">: per-route lang needs a route-group root
 *   layout refactor; English pages wrap content in lang="en" instead.
 */

export const LOCALES = ['ro', 'en'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'ro'

/**
 * Chrome dictionary. Romanian is the source of truth; the parity test
 * asserts the English dictionary has exactly the same keys, so a new
 * chrome string cannot ship untranslated.
 */
export const ro = {
  'nav.home': 'Acasă',
  'nav.properties': 'Proprietăți',
  'nav.zones': 'Zone',
  'nav.calculator': 'Calculator',
  'nav.romanianSite': 'Site-ul în română',
  'nav.englishSite': 'English version',
  'nav.mainLabel': 'Navigare principală',
  'switcher.label': 'Limba / Language',
  'home.eyebrow': 'București',
  'home.title': 'Proprietăți în București, cu datele la vedere',
  'home.lead':
    'Anunțuri de vânzare și închiriere cu verificări de transparență, context de preț pe zone și costuri necunoscute marcate explicit.',
  'home.browseCatalog': 'Vezi proprietățile',
  'home.recentListings': 'Proprietăți recente',
  'home.howItWorks': 'Cum funcționează',
  'home.howTrustTitle': 'Transparență declarată',
  'home.howTrustText':
    'Fiecare anunț arată ce este declarat, ce este verificat și ce lipsește — comision, costuri lunare, certificat energetic, cadastru.',
  'home.howPriceTitle': 'Context de preț pe zonă',
  'home.howPriceText':
    'Prețul pe metru pătrat este comparat cu mediana zonei doar când există suficiente anunțuri reale; altfel spunem că datele sunt insuficiente.',
  'home.howCostsTitle': 'Costuri fără presupuneri',
  'home.howCostsText':
    'Calculatorul de ofertă nu inventează taxe: ce nu știi rămâne „necunoscut”, iar totalul este etichetat parțial.',
  'catalog.title': 'Proprietăți în București',
  'catalog.lead': 'Catalog public, doar pentru citire, în engleză. Pentru căutare, filtre și programări folosește site-ul în română.',
  'catalog.empty': 'Nu există încă anunțuri publicate.',
  'catalog.demoNote': 'Anunțuri demonstrative (Demo) — catalogul real nu este încă publicat.',
  'catalog.rooms': 'camere',
  'catalog.viewDetails': 'Vezi detaliile',
  'detail.price': 'Preț',
  'detail.area': 'Suprafață utilă',
  'detail.rooms': 'Camere',
  'detail.bathrooms': 'Băi',
  'detail.zone': 'Zonă',
  'detail.floor': 'Etaj',
  'detail.yearBuilt': 'An construcție',
  'detail.notSpecified': 'Nespecificat',
  'detail.description': 'Descriere',
  'detail.openRomanian': 'Deschide anunțul complet în română',
  'detail.backToCatalog': 'Înapoi la catalog',
  'detail.demo': 'Demo — anunț demonstrativ, nu o proprietate reală.',
  'content.listingLanguageNote':
    'Titlul și descrierea anunțului sunt în română, așa cum au fost publicate; nu sunt traduse automat.',
  'footer.note':
    'Versiune în engleză, doar pentru citire: pagina principală, catalogul și detaliile de bază ale anunțurilor. Restul platformei este în română.',
  'footer.rights': 'HQS Imobiliare — București',
} as const

export type ChromeKey = keyof typeof ro

export const en: Record<ChromeKey, string> = {
  'nav.home': 'Home',
  'nav.properties': 'Properties',
  'nav.zones': 'Zones',
  'nav.calculator': 'Calculator',
  'nav.romanianSite': 'Romanian site',
  'nav.englishSite': 'English version',
  'nav.mainLabel': 'Main navigation',
  'switcher.label': 'Language / Limba',
  'home.eyebrow': 'Bucharest',
  'home.title': 'Property in Bucharest, with the data in plain sight',
  'home.lead':
    'Homes for sale and rent with transparency checks, zone price context, and unknown costs marked explicitly instead of guessed.',
  'home.browseCatalog': 'Browse properties',
  'home.recentListings': 'Recent listings',
  'home.howItWorks': 'How it works',
  'home.howTrustTitle': 'Declared transparency',
  'home.howTrustText':
    'Every listing shows what is declared, what is verified, and what is missing — commission, monthly costs, energy certificate, cadastre.',
  'home.howPriceTitle': 'Zone price context',
  'home.howPriceText':
    'Price per square metre is compared with the zone median only when there are enough real listings; otherwise we say the data is insufficient.',
  'home.howCostsTitle': 'Costs without assumptions',
  'home.howCostsText':
    'The offer calculator invents no fees: what you do not know stays “unknown”, and the total is labelled partial.',
  'catalog.title': 'Properties in Bucharest',
  'catalog.lead': 'Read-only public catalog in English. For search, filters, and viewings, use the Romanian site.',
  'catalog.empty': 'No listings have been published yet.',
  'catalog.demoNote': 'Demonstration listings (Demo) — the real catalog is not published yet.',
  'catalog.rooms': 'rooms',
  'catalog.viewDetails': 'View details',
  'detail.price': 'Price',
  'detail.area': 'Usable area',
  'detail.rooms': 'Rooms',
  'detail.bathrooms': 'Bathrooms',
  'detail.zone': 'Zone',
  'detail.floor': 'Floor',
  'detail.yearBuilt': 'Year built',
  'detail.notSpecified': 'Not specified',
  'detail.description': 'Description',
  'detail.openRomanian': 'Open the full listing in Romanian',
  'detail.backToCatalog': 'Back to the catalog',
  'detail.demo': 'Demo — a demonstration listing, not a real property.',
  'content.listingLanguageNote':
    'The listing title and description are in Romanian, as published; they are not machine-translated.',
  'footer.note':
    'Read-only English version: the home page, the catalog, and basic listing details. The rest of the platform is in Romanian.',
  'footer.rights': 'HQS Imobiliare — Bucharest',
}

export const DICTIONARIES: Record<Locale, Record<ChromeKey, string>> = { ro, en }

export function t(locale: Locale, key: ChromeKey): string {
  return DICTIONARIES[locale][key]
}

/**
 * Route pairs covered by the English foundation. Anything outside this
 * map has no English equivalent yet — the switcher falls back to the
 * other locale's home page rather than linking to a 404.
 */
export const LOCALE_ROUTE_PAIRS: ReadonlyArray<{ ro: string; en: string }> = [
  { ro: '/', en: '/en' },
  { ro: '/proprietati', en: '/en/properties' },
]

export function counterpartPath(path: string, target: Locale): string {
  const clean = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
  for (const pair of LOCALE_ROUTE_PAIRS) {
    if (pair.ro === clean || pair.en === clean) return pair[target]
  }
  // Listing detail pairs follow the slug pattern.
  const roDetail = clean.match(/^\/proprietati\/(.+)$/)
  if (roDetail) return target === 'en' ? `/en/properties/${roDetail[1]}` : clean
  const enDetail = clean.match(/^\/en\/properties\/(.+)$/)
  if (enDetail) return target === 'ro' ? `/proprietati/${enDetail[1]}` : clean
  return target === 'en' ? '/en' : '/'
}

/**
 * Next.js metadata alternates with hreflang for a covered route pair.
 * Romanian is x-default, matching it being the default locale.
 */
export function languageAlternates(roPath: string, enPath: string) {
  return {
    languages: {
      ro: roPath,
      en: enPath,
      'x-default': roPath,
    },
  }
}
