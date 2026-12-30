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
 * Editorial guides under /ghiduri and /en/guides ARE translated
 * (Phase 27, src/lib/guides.ts) with the same structure both locales.
 * - The root <html lang="ro">: per-route lang needs a route-group root
 *   layout refactor; English pages wrap content in lang="en" instead.
 */

import { GUIDE_ROUTE_PAIRS } from './guides'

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
  'nav.guides': 'Ghiduri',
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
  'zones.title': 'Zone și cartiere din București',
  'zones.lead':
    'Mediane calculate din anunțurile reale publicate, cu mărimea eșantionului afișată. Sub pragul minim spunem că datele sunt insuficiente, nu estimăm.',
  'zones.medianPerSqm': 'Mediană vânzare',
  'zones.insufficient': 'Date insuficiente pentru o mediană',
  'zones.listings': 'anunțuri reale',
  'zones.demoNote': 'Zone demonstrative (Demo) — catalogul real nu este încă publicat.',
  'zones.backToZones': 'Înapoi la zone',
  'zones.surroundings': 'Împrejurimi (OpenStreetMap)',
  'zones.openRomanian': 'Deschide zona completă în română',
  'zones.inZone': 'Anunțuri în zonă',
  'calculator.title': 'Calculator ipotecar și cost total de achiziție',
  'calculator.lead':
    'Completezi cifrele din oferta băncii și din cotațiile tale. Ce lași gol rămâne necunoscut, iar totalul este etichetat parțial — nu inventăm taxe.',
  'calculator.price': 'Preț (EUR)',
  'calculator.downPaymentPercent': 'Avans (%)',
  'calculator.years': 'Perioadă (ani)',
  'calculator.rate': 'Dobândă anuală (%)',
  'calculator.commissionPercent': 'Comision cumpărător (%)',
  'calculator.notary': 'Taxe notariale (EUR)',
  'calculator.landBook': 'Intabulare / carte funciară (EUR)',
  'calculator.evaluation': 'Evaluare ANEVAR (EUR)',
  'calculator.bankFees': 'Comisioane bancare (EUR)',
  'calculator.monthlyCosts': 'Întreținere + utilități lunar (EUR)',
  'calculator.monthlyPayment': 'Rată lunară estimată',
  'calculator.loanAmount': 'Credit',
  'calculator.downPayment': 'Avans',
  'calculator.totalInterest': 'Dobândă totală pe perioadă',
  'calculator.knownTotal': 'Total cunoscut de achiziție',
  'calculator.cashToClose': 'Numerar cunoscut la semnare',
  'calculator.monthlyTotal': 'Cost lunar cunoscut',
  'calculator.partial': 'parțial — costuri necunoscute excluse',
  'calculator.unknown': 'necunoscut',
  'calculator.enterPrice': 'Introdu un preț pentru a vedea calculele.',
  'calculator.mortgageNeedsInputs':
    'Rata lunară apare după ce completezi avansul, perioada și dobânda din oferta băncii.',
  'guides.eyebrow': 'Ghiduri editoriale',
  'guides.title': 'Ghiduri imobiliare pentru București',
  'guides.lead':
    'Pașii generali ai cumpărării, închirierii și vânzării, categoriile de cost de bugetat și metoda de comparare a zonelor — informații generale, fără statistici, taxe sau termene inventate.',
  'guides.readGuide': 'Citește ghidul',
  'guides.backToGuides': 'Înapoi la ghiduri',
  'guides.toolsTitle': 'Instrumente și pagini utile',
  'guides.otherGuides': 'Alte ghiduri',
  'guides.published': 'Publicat',
  'guides.disclaimer':
    'Acest ghid are caracter de informare generală și nu este consultanță juridică, fiscală sau financiară. Pașii, documentele și costurile exacte depind de cazul tău concret; verifică-le cu notarul, banca, avocatul sau contabilul, după caz, înainte să iei o decizie.',
  'guides.faqNote': 'Ai o întrebare punctuală? Vezi și întrebările frecvente.',
  'guides.faqLink': 'Întrebări frecvente',
  'footer.note':
    'Versiune în engleză, doar pentru citire: pagina principală, catalogul, zonele, calculatorul și detaliile de bază ale anunțurilor. Restul platformei este în română.',
  'footer.rights': 'HQS Imobiliare — București',
} as const

export type ChromeKey = keyof typeof ro

export const en: Record<ChromeKey, string> = {
  'nav.home': 'Home',
  'nav.properties': 'Properties',
  'nav.zones': 'Zones',
  'nav.calculator': 'Calculator',
  'nav.guides': 'Guides',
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
  'zones.title': 'Bucharest zones and neighbourhoods',
  'zones.lead':
    'Medians computed from real published listings, with the sample size shown. Below the minimum threshold we say the data is insufficient instead of estimating.',
  'zones.medianPerSqm': 'Sale median',
  'zones.insufficient': 'Insufficient data for a median',
  'zones.listings': 'real listings',
  'zones.demoNote': 'Demonstration zones (Demo) — the real catalog is not published yet.',
  'zones.backToZones': 'Back to zones',
  'zones.surroundings': 'Surroundings (OpenStreetMap)',
  'zones.openRomanian': 'Open the full zone page in Romanian',
  'zones.inZone': 'Listings in this zone',
  'calculator.title': 'Mortgage and total acquisition cost calculator',
  'calculator.lead':
    'Enter the figures from your bank offer and your own quotes. Anything left blank stays unknown and the total is labelled partial — we invent no fees.',
  'calculator.price': 'Price (EUR)',
  'calculator.downPaymentPercent': 'Down payment (%)',
  'calculator.years': 'Term (years)',
  'calculator.rate': 'Annual interest rate (%)',
  'calculator.commissionPercent': 'Buyer commission (%)',
  'calculator.notary': 'Notary fees (EUR)',
  'calculator.landBook': 'Land-book registration (EUR)',
  'calculator.evaluation': 'ANEVAR valuation (EUR)',
  'calculator.bankFees': 'Bank fees (EUR)',
  'calculator.monthlyCosts': 'Maintenance + utilities monthly (EUR)',
  'calculator.monthlyPayment': 'Estimated monthly payment',
  'calculator.loanAmount': 'Loan amount',
  'calculator.downPayment': 'Down payment',
  'calculator.totalInterest': 'Total interest over the term',
  'calculator.knownTotal': 'Known acquisition total',
  'calculator.cashToClose': 'Known cash needed at signing',
  'calculator.monthlyTotal': 'Known monthly cost',
  'calculator.partial': 'partial — unknown costs excluded',
  'calculator.unknown': 'unknown',
  'calculator.enterPrice': 'Enter a price to see the calculations.',
  'calculator.mortgageNeedsInputs':
    'The monthly payment appears once you enter the down payment, term, and rate from your bank offer.',
  'guides.eyebrow': 'Editorial guides',
  'guides.title': 'Property guides for Bucharest',
  'guides.lead':
    'The general steps of buying, renting and selling, the cost categories to budget for, and how to compare zones — general information, with no invented statistics, fees or timelines.',
  'guides.readGuide': 'Read the guide',
  'guides.backToGuides': 'Back to the guides',
  'guides.toolsTitle': 'Useful tools and pages',
  'guides.otherGuides': 'Other guides',
  'guides.published': 'Published',
  'guides.disclaimer':
    'This guide is general information only and is not legal, tax or financial advice. The exact steps, documents and costs depend on your specific case; verify them with the notary, bank, lawyer or accountant, as applicable, before making a decision.',
  'guides.faqNote': 'Have a specific question? See also the frequently asked questions (Romanian).',
  'guides.faqLink': 'Frequently asked questions',
  'footer.note':
    'Read-only English version: home, catalog, zones, calculator, guides, and basic listing details. The rest of the platform is in Romanian.',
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
  { ro: '/zone', en: '/en/zones' },
  { ro: '/calculator-ipotecar', en: '/en/calculator' },
  // Editorial guides (Phase 27): hub + one pair per guide, slugs differ per locale.
  ...GUIDE_ROUTE_PAIRS,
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
  // Zone detail pairs follow the slug pattern.
  const roZone = clean.match(/^\/zone\/(.+)$/)
  if (roZone) return target === 'en' ? `/en/zones/${roZone[1]}` : clean
  const enZone = clean.match(/^\/en\/zones\/(.+)$/)
  if (enZone) return target === 'ro' ? `/zone/${enZone[1]}` : clean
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
