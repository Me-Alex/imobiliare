import { getSafeDb } from '@/lib/edge-db'
import { MOCK_PROPERTIES, MOCK_ZONES } from '@/lib/mock-data'

export interface AdvisorProperty {
  id: string
  title: string
  slug: string
  type: string
  transaction: string
  price: number
  currency: string
  areaSqm: number
  rooms: number
  bathrooms: number
  zone: string
  sector?: string | null
  pricePerSqm?: number | null
  featured?: boolean
}

export interface AdvisorZone {
  name: string
  slug: string
  sector?: string | null
  description?: string | null
  avgPriceSqm?: number | null
  demand?: string | null
}

export interface MarketSnapshot {
  properties: AdvisorProperty[]
  zones: AdvisorZone[]
}

export interface AdvisorReply {
  reply: string
  suggestions: string[]
}

function normalizeRo(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function normalizeTransaction(tx: string): 'SALE' | 'RENT' {
  const n = normalizeRo(tx)
  if (n === 'rent' || n.includes('inchir')) return 'RENT'
  return 'SALE'
}

function normalizePropertyType(type: string): string {
  const n = normalizeRo(type)
  if (n.includes('apart')) return 'APARTMENT'
  if (n.includes('vil')) return 'VILLA'
  if (n.includes('cas') || n === 'house') return 'HOUSE'
  if (n.includes('teren') || n === 'land') return 'LAND'
  if (n.includes('comerc')) return 'COMMERCIAL'
  return type.toUpperCase()
}

export async function loadMarketSnapshot(): Promise<MarketSnapshot> {
  try {
    const db = await getSafeDb()
    if (db) {
      const [rawProps, rawZones] = await Promise.all([
        db.property.findMany({
          where: { status: 'PUBLISHED' },
          orderBy: { price: 'asc' },
          take: 60,
        }),
        db.zone.findMany({
          orderBy: { sortOrder: 'asc' },
          take: 25,
        }),
      ])
      if (rawProps.length > 0 || rawZones.length > 0) {
        return {
          properties: rawProps.map((p) => ({
            id: String(p.id),
            title: String(p.title),
            slug: String(p.slug),
            type: normalizePropertyType(String(p.type)),
            transaction: normalizeTransaction(String(p.transaction)),
            price: Number(p.price),
            currency: String(p.currency || 'EUR'),
            areaSqm: Number(p.areaSqm),
            rooms: Number(p.rooms),
            bathrooms: Number(p.bathrooms),
            zone: String(p.zone),
            sector: p.sector ? String(p.sector) : null,
            pricePerSqm: p.pricePerSqm != null ? Number(p.pricePerSqm) : null,
            featured: Boolean(p.featured),
          })),
          zones: rawZones.map((z) => ({
            name: String(z.name),
            slug: String(z.slug),
            sector: z.sector ? String(z.sector) : null,
            description: z.description ? String(z.description) : null,
            avgPriceSqm: z.avgPriceSqm != null ? Number(z.avgPriceSqm) : null,
            demand: z.demand ? String(z.demand) : null,
          })),
        }
      }
    }
  } catch {
    // Fall back to embedded snapshot if DB is unavailable.
  }

  return {
    properties: MOCK_PROPERTIES.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      type: normalizePropertyType(p.type),
      transaction: normalizeTransaction(p.transaction),
      price: p.price,
      currency: p.currency,
      areaSqm: p.areaSqm,
      rooms: p.rooms,
      bathrooms: p.bathrooms,
      zone: p.zone,
      sector: p.sector,
      pricePerSqm: p.pricePerSqm,
      featured: p.featured,
    })),
    zones: MOCK_ZONES.map((z) => ({
      name: z.name,
      slug: z.slug,
      sector: z.sector,
      description: z.description,
      avgPriceSqm: z.avgPriceSqm,
      demand: z.demand,
    })),
  }
}

export function buildMarketContextSummary(snapshot: MarketSnapshot): string {
  const zoneLine = snapshot.zones
    .filter((z) => z.avgPriceSqm)
    .map((z) => `${z.name}: ~${Math.round(z.avgPriceSqm!).toLocaleString('ro-RO')} EUR/mp (cerere ${z.demand || 'Moderată'})`)
    .join('; ')

  const sampleProps = snapshot.properties
    .slice(0, 15)
    .map(
      (p) =>
        `- ${p.title} (${p.zone}, ${p.rooms} cam, ${p.areaSqm} mp, ${p.transaction === 'RENT' ? 'închiriere' : 'vânzare'}: ${p.price.toLocaleString('ro-RO')} ${p.currency}) -> /proprietati/${p.slug}`,
    )
    .join('\n')

  return `Zone București active: ${zoneLine}.\nOferte publicate în platformă (${snapshot.properties.length} total):\n${sampleProps}`
}

function parseBudget(normalized: string): number | null {
  // Match patterns like "300.000", "300000", "250k", "250 mii", "900 eur"
  const kMatch = normalized.match(/(\d+(?:[.,]\d+)?)\s*(?:k|mii)\b/)
  if (kMatch?.[1]) {
    return Math.round(parseFloat(kMatch[1].replace(',', '.')) * 1_000)
  }

  const fullMatch = normalized.match(/(?:sub|maxim|max|pana la|pana in|buget|la|de)\s*(\d{1,3}(?:[.\s]\d{3})+|\d{3,7})\b/)
  if (fullMatch?.[1]) {
    return parseInt(fullMatch[1].replace(/[.\s]/g, ''), 10)
  }

  const eurMatch = normalized.match(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,7})\s*(?:eur|euro|€)\b/)
  if (eurMatch?.[1]) {
    return parseInt(eurMatch[1].replace(/[.\s]/g, ''), 10)
  }

  return null
}

function parseRooms(normalized: string): number | null {
  if (/\b(?:garsoniera|studio|o camera|1 camera)\b/.test(normalized)) return 1
  const m = normalized.match(/\b([1-8])\s*(?:\+\s*)?camere?\b/)
  return m?.[1] ? parseInt(m[1], 10) : null
}

function parseSurface(normalized: string): number | null {
  const m = normalized.match(/\b(\d{2,4})\s*(?:mp|m2|m²|metri patrati)\b/)
  return m?.[1] ? parseInt(m[1], 10) : null
}

function findMentionedZones(normalized: string, zones: AdvisorZone[]): AdvisorZone[] {
  const aliases: Record<string, string> = {
    herastrau: 'herestrau',
    herestrau: 'herestrau',
    centru: 'unirii',
    'centrul vechi': 'unirii',
  }

  const matched = new Map<string, AdvisorZone>()
  for (const zone of zones) {
    const zNorm = normalizeRo(zone.name)
    if (normalized.includes(zNorm)) {
      matched.set(zone.name, zone)
    }
  }

  for (const [alias, target] of Object.entries(aliases)) {
    if (normalized.includes(alias)) {
      const found = zones.find((z) => normalizeRo(z.name) === target)
      if (found) matched.set(found.name, found)
    }
  }

  return Array.from(matched.values())
}

export function calculateMonthlyMortgage(
  propertyPriceEur: number,
  downPaymentRatio = 0.15,
  years = 30,
  annualRatePercent = 5.9,
): { loanAmount: number; downPayment: number; monthlyPayment: number } {
  const downPayment = Math.round(propertyPriceEur * downPaymentRatio)
  const loanAmount = Math.max(0, propertyPriceEur - downPayment)
  const monthlyRate = annualRatePercent / 100 / 12
  const months = years * 12
  const factor = Math.pow(1 + monthlyRate, months)
  const monthlyPayment = monthlyRate === 0
    ? Math.round(loanAmount / months)
    : Math.round((loanAmount * monthlyRate * factor) / (factor - 1))

  return { loanAmount, downPayment, monthlyPayment }
}

export function generateGroundedRealEstateReply(
  userMessage: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  snapshot: MarketSnapshot,
): AdvisorReply {
  const norm = normalizeRo(userMessage)
  const prevContext = history.length > 0 ? normalizeRo(history[history.length - 1]?.content || '') : ''
  const mentionedZones = findMentionedZones(norm, snapshot.zones)
  const fallbackZones = mentionedZones.length > 0 ? mentionedZones : findMentionedZones(prevContext, snapshot.zones)

  // 1. Mortgage / Credit calculation
  if (/\b(?:credit|ipotec|rata|avans|banca|dobanda|finantare|noua casa)\b/.test(norm)) {
    const amount = parseBudget(norm) ?? 200_000
    const yearsMatch = norm.match(/\b(10|15|20|25|30)\s*(?:de\s*)?ani\b/)
    const years = yearsMatch?.[1] ? parseInt(yearsMatch[1], 10) : 30
    const { loanAmount, downPayment, monthlyPayment } = calculateMonthlyMortgage(amount, 0.15, years, 5.9)

    return {
      reply:
        `Pentru o proprietate de ${amount.toLocaleString('ro-RO')} EUR cu avans standard de 15% (${downPayment.toLocaleString('ro-RO')} EUR), creditul finanțat este ${loanAmount.toLocaleString('ro-RO')} EUR pe ${years} ani. ` +
        `La o dobândă orientativă de 5,9%/an, rata lunară estimată este ~${monthlyPayment.toLocaleString('ro-RO')} EUR/lună. ` +
        `Poți testa scenarii personalizate de avans și dobândă în Calculatorul de credit din platformă sau poți verifica valoarea unei proprietăți pe /evaluare.`,
      suggestions: [
        'Apartamente de vânzare sub 250.000 €',
        'Ce acte sunt necesare la cumpărare?',
        'Prețuri medii pe zone în București',
      ],
    }
  }

  // 2. Legal documents, viewing rules, notary, GDPR, withdrawal
  if (/\b(?:acte|documente|notar|contract|semnatur|gdpr|cadastru|carte funciara|rezervare|comision|vizionare|pasi)\b/.test(norm) && !/\b(?:apartament|casa|vila)\b/.test(norm)) {
    return {
      reply:
        `Pe HQS Imobiliare procesul este complet digitalizat și trasabil: (1) programezi vizionarea cu acceptarea informării GDPR și verificarea identității conform Legii 129/2019; ` +
        `(2) semnezi electronic Fișa de vizionare (tipărit sau desenat pe ecran); ` +
        `(3) pentru rezervare (valabilă 48h) sau intermediere beneficiezi de trasabilitate completă și 14 zile drept legal de retragere (OUG 34/2014), iar pentru vânzare notarială se verifică Extrasul CF, Certificatul energetic și Certificatul fiscal. Vezi detaliile complete în /termeni și /confidentialitate.`,
      suggestions: [
        'Ce oferte aveți disponibile acum?',
        'Cum funcționează evaluarea unei proprietăți?',
        'Prețuri medii în Floreasca și Dorobanți',
      ],
    }
  }

  // 3. Property valuation estimate
  const surface = parseSurface(norm)
  if (/\b(?:evaluare|evalueaza|valoreaza|cat costa un|cat face|estimare)\b/.test(norm) || (surface && mentionedZones.length === 1 && !/\b(?:caut|aveti|vreau sa cumpar)\b/.test(norm))) {
    const targetZone = fallbackZones[0]
    if (targetZone?.avgPriceSqm && surface) {
      const mid = Math.round(surface * targetZone.avgPriceSqm)
      const low = Math.round(mid * 0.93)
      const high = Math.round(mid * 1.08)
      return {
        reply:
          `În zona ${targetZone.name} (medie ~${Math.round(targetZone.avgPriceSqm).toLocaleString('ro-RO')} EUR/m², cerere ${targetZone.demand || 'ridicată'}), o proprietate de ${surface} m² este estimată orientativ între ${low.toLocaleString('ro-RO')} EUR și ${high.toLocaleString('ro-RO')} EUR (medie ~${mid.toLocaleString('ro-RO')} EUR), în funcție de etaj, anul construcției și finisaje. ` +
          `Pentru un raport detaliat pe parametri exacți, folosește instrumentul de pe /evaluare.`,
        suggestions: [
          `Proprietăți disponibile în ${targetZone.name}`,
          `Calcul rată credit la ${mid.toLocaleString('ro-RO')} €`,
          'Compară prețurile pe zone',
        ],
      }
    }

    return {
      reply:
        `Poți obține o estimare instantă bazată pe tranzacțiile și cotațiile din București direct pe pagina /evaluare (introdu zona, suprafața utilă, numărul de camere, etajul și anul construcției). ` +
        `De asemenea, îmi poți scrie direct aici, de exemplu: „Cât valorează 85 mp în Floreasca?”.`,
      suggestions: [
        'Cât valorează 85 mp în Floreasca?',
        'Prețuri medii pe zone în București',
        'Apartamente de vânzare în Sector 1',
      ],
    }
  }

  // 4. Zone pricing & market analysis
  const asksMarketPrice = /\b(?:pret(?:uri|ul)?\s*medi|pe\s*mp|eur\/mp|analiza|piata|randament|investiti|cerere|zone|cartier)\b/.test(norm)
  if (asksMarketPrice && !/\b(?:apartament|garsoniera|studio|casa|vila)\b/.test(norm)) {
    if (mentionedZones.length > 0) {
      const summaries = mentionedZones.map((z) => {
        const zoneListings = snapshot.properties.filter((p) => normalizeRo(p.zone) === normalizeRo(z.name))
        const priceTxt = z.avgPriceSqm ? `~${Math.round(z.avgPriceSqm).toLocaleString('ro-RO')} EUR/m²` : 'preț variabil'
        return `${z.name} (${z.sector || 'București'}): medie ${priceTxt}, cerere ${z.demand || 'stabilă'}, ${zoneListings.length} oferte active`
      })
      return {
        reply:
          `${summaries.join(' • ')}. ` +
          `Poți explora evoluția săptămânală pe /analiza-piata sau ghidul cartierelor pe /zone.`,
        suggestions: [
          `Oferte active în ${mentionedZones[0]!.name}`,
          `Cât valorează 80 mp în ${mentionedZones[0]!.name}?`,
          'Compară toate zonele din București',
        ],
      }
    }

    const sortedZones = [...snapshot.zones].filter((z) => z.avgPriceSqm).sort((a, b) => (b.avgPriceSqm || 0) - (a.avgPriceSqm || 0))
    const top3 = sortedZones.slice(0, 3).map((z) => `${z.name} (~${Math.round(z.avgPriceSqm!).toLocaleString('ro-RO')} €/m²)`)
    const accessible = sortedZones.slice(-2).map((z) => `${z.name} (~${Math.round(z.avgPriceSqm!).toLocaleString('ro-RO')} €/m²)`)
    return {
      reply:
        `În București, cele mai ridicate cotații medii sunt în ${top3.join(', ')}, în timp ce zonele cele mai accesibile din portofoliu sunt ${accessible.join(' și ')}. ` +
        `Avem ${snapshot.properties.length} proprietăți verificate active — consultă graficele complete pe /analiza-piata sau spune-mi ce buget și zonă urmărești.`,
      suggestions: [
        'Apartamente 3 camere sub 300.000 €',
        'Proprietăți de închiriat în București',
        'Oferte în Floreasca și Dorobanți',
      ],
    }
  }

  // 5. Property Search & Recommendations
  const wantsRent = /\b(?:inchiri|chirie|lunar)\b/.test(norm)
  const wantsSale = /\b(?:cumpar|vanzare|achiziti)\b/.test(norm)
  const rooms = parseRooms(norm)
  const budget = parseBudget(norm)
  const wantsVilla = /\bvil[ae]\b/.test(norm)
  const wantsHouse = /\bcas[ae]\b/.test(norm)
  const wantsLand = /\bteren(?:uri)?\b/.test(norm)
  const wantsCommercial = /\bcomercial|birou|spatiu\b/.test(norm)
  const wantsApartment = /\bapartament|garsoniera|studio|penthouse\b/.test(norm)

  const hasPropertyFilter =
    wantsRent ||
    wantsSale ||
    rooms !== null ||
    budget !== null ||
    mentionedZones.length > 0 ||
    wantsVilla ||
    wantsHouse ||
    wantsLand ||
    wantsCommercial ||
    wantsApartment ||
    /\b(?:oferte|proprietati|recomand|disponibil|aveti|caut)\b/.test(norm)

  if (hasPropertyFilter) {
    let matches = [...snapshot.properties]

    if (wantsRent && !wantsSale) {
      matches = matches.filter((p) => p.transaction === 'RENT')
    } else if (wantsSale && !wantsRent) {
      matches = matches.filter((p) => p.transaction === 'SALE')
    } else if (budget !== null && budget <= 5_000) {
      matches = matches.filter((p) => p.transaction === 'RENT')
    }

    if (mentionedZones.length > 0) {
      const allowed = new Set(mentionedZones.map((z) => normalizeRo(z.name)))
      matches = matches.filter((p) => allowed.has(normalizeRo(p.zone)))
    }
    if (wantsVilla) matches = matches.filter((p) => p.type === 'VILLA')
    else if (wantsHouse) matches = matches.filter((p) => p.type === 'HOUSE' || p.type === 'VILLA')
    else if (wantsLand) matches = matches.filter((p) => p.type === 'LAND')
    else if (wantsCommercial) matches = matches.filter((p) => p.type === 'COMMERCIAL')
    else if (wantsApartment) matches = matches.filter((p) => p.type === 'APARTMENT')

    if (rooms !== null) {
      const exact = matches.filter((p) => p.rooms === rooms)
      matches = exact.length > 0 ? exact : matches.filter((p) => p.rooms >= rooms)
    }

    if (budget !== null) {
      matches = matches.filter((p) => p.price <= budget)
    }

    matches.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || a.price - b.price)

    if (matches.length === 0) {
      return {
        reply:
          `Nu am găsit o ofertă publicată care să respecte simultan toate criteriile menționate, însă avem ${snapshot.properties.length} proprietăți active în București pe /proprietati. ` +
          `Îți recomand să ajustezi bugetul sau zona ori să setezi o alertă de preț pentru a fi notificat imediat ce apare o ofertă potrivită.`,
        suggestions: [
          'Arată toate apartamentele de vânzare',
          'Proprietăți de închiriat sub 1.500 €',
          'Prețuri medii pe zone',
        ],
      }
    }

    const top = matches.slice(0, 3)
    const itemsText = top
      .map(
        (p) =>
          `• ${p.title} (${p.zone}, ${p.areaSqm} m²${p.rooms > 0 ? `, ${p.rooms} cam.` : ''}) — ${p.price.toLocaleString('ro-RO')} ${p.currency}${p.transaction === 'RENT' ? '/lună' : ''} (/proprietati/${p.slug})`,
      )
      .join('\n')

    return {
      reply:
        `Am găsit ${matches.length} ${matches.length === 1 ? 'proprietate potrivită' : 'proprietăți potrivite'} în portofoliul HQS Imobiliare:\n${itemsText}\n` +
        `Poți deschide oricare ofertă pentru tur virtual și programare vizionare sau poți filtra tot catalogul pe /proprietati.`,
      suggestions: [
        top[0] && top[0].transaction === 'SALE'
          ? `Calcul rată credit la ${top[0].price.toLocaleString('ro-RO')} €`
          : 'Ce acte sunt necesare pentru închiriere?',
        'Prețuri medii pe zone în București',
        'Cum programez o vizionare?',
      ],
    }
  }

  // 6. Default helpful greeting / guidance
  return {
    reply:
      `Te pot ajuta imediat cu date reale din platforma HQS Imobiliare (${snapshot.properties.length} proprietăți active în ${snapshot.zones.length} zone din București): recomandări după buget și camere, prețuri medii pe m², estimare rapidă de valoare (/evaluare), simulare rată ipotecară sau pașii și actele necesare pentru vizionare și tranzacție.`,
    suggestions: [
      'Apartamente 3 camere sub 300.000 €',
      'Prețuri medii pe zone în București',
      'Calcul rată credit la 200.000 €',
      'Ce acte sunt necesare la cumpărare?',
    ],
  }
}
