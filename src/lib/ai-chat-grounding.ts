import type { Property } from '@/lib/types'
import { median, normalizeZoneName, transactionKind } from '@/lib/zone-evidence'

/**
 * Grounded catalogue chat (Phase 7 slice 5).
 *
 * The chat assistant previously answered from the language model's
 * memory alone: no catalogue data was supplied, so prices, zones and
 * availability in its replies were invented. This module is the pure
 * grounding layer:
 *
 * 1. Retrieve real published, non-demo listings relevant to the
 *    question (zone / rooms / budget / transaction / type parsed from
 *    the message, keyword overlap as a tie-breaker).
 * 2. Build a context block containing ONLY those listings and
 *    computed zone medians (with n=). The model is instructed to use
 *    nothing else for factual claims and to cite listing slugs.
 * 3. Verify the model's reply: every cited slug must be one of the
 *    retrieved listings and every euro amount must appear in the
 *    context. A reply that fails verification is discarded and
 *    replaced with a deterministic catalogue summary — never shown.
 * 4. When no AI provider is configured, the deterministic summary is
 *    the answer (labelled as such), so the surface never fakes a
 *    model reply.
 */

export interface ChatSource {
  slug: string
  title: string
  zone: string
  price: number
  currency: string
}

export interface ZoneStat {
  zone: string
  transaction: 'sale' | 'rent'
  medianPricePerSqm: number
  sampleSize: number
}

export interface GroundingContext {
  /** Retrieved listings the reply may cite (max MAX_SOURCES). */
  sources: ChatSource[]
  zoneStats: ZoneStat[]
  /** Real published listings considered (demo excluded). */
  catalogueSize: number
  demoExcluded: number
  /** Text block handed to the model; the only factual source allowed. */
  contextText: string
  /** Euro amounts (rounded) that may legitimately appear in a reply. */
  allowedAmounts: number[]
}

export const MAX_SOURCES = 6

const TYPE_KEYWORDS: Array<{ pattern: RegExp; match: RegExp }> = [
  { pattern: /garsonier/, match: /garsonier|studio/i },
  { pattern: /apartament/, match: /apartament/i },
  { pattern: /\bcasa\b|\bcase\b|\bvila\b/, match: /cas|vil/i },
  { pattern: /teren/, match: /teren/i },
  { pattern: /spatiu comercial|comercial/, match: /comercial/i },
  { pattern: /birou/, match: /birou|office/i },
]

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

interface ParsedIntent {
  rooms: number | null
  maxPrice: number | null
  transaction: 'sale' | 'rent' | null
  typeMatch: RegExp | null
}

export function parseIntent(message: string): ParsedIntent {
  const text = normalizeText(message)

  const roomsMatch = text.match(/(\d+)\s*(?:de\s*)?camere/)
  const rooms = roomsMatch?.[1] ? Number(roomsMatch[1]) : null

  let maxPrice: number | null = null
  const budgetMatch = text.match(
    /(?:sub|pana la|maxim|buget(?: de)?)\s*([\d][\d.\s]*)\s*(k|mii|euro|eur|€)?/,
  )
  if (budgetMatch?.[1]) {
    const raw = Number(budgetMatch[1].replace(/[.\s]/g, ''))
    if (Number.isFinite(raw) && raw > 0) {
      maxPrice = budgetMatch[2] === 'k' || budgetMatch[2] === 'mii' ? raw * 1_000 : raw
      // "sub 150" with no unit almost certainly means 150k in this market;
      // only apply that reading when the bare number is implausibly small
      // for a purchase and no currency was stated.
      if (!budgetMatch[2] && maxPrice < 1_000) maxPrice *= 1_000
    }
  }

  const transaction = /inchiri|chirie|rent/.test(text)
    ? 'rent'
    : /cumpar|vanzare|vand|achizition/.test(text)
      ? 'sale'
      : null

  const typeMatch = TYPE_KEYWORDS.find((entry) => entry.pattern.test(text))?.match ?? null

  return { rooms, maxPrice, transaction, typeMatch }
}

function isRealPublished(property: Property): boolean {
  return !property.isDemo && property.status === 'PUBLISHED'
}

function scoreListing(
  property: Property,
  intent: ParsedIntent,
  matchedZones: Set<string>,
  tokens: string[],
): number {
  let score = 0
  if (matchedZones.has(normalizeZoneName(property.zone))) score += 4
  if (intent.rooms !== null && property.rooms === intent.rooms) score += 3
  if (intent.transaction && transactionKind(property.transaction) === intent.transaction) score += 2
  if (intent.typeMatch && intent.typeMatch.test(property.type)) score += 2
  if (intent.maxPrice !== null && property.currency === 'EUR' && property.price <= intent.maxPrice) score += 2
  const haystack = normalizeText(`${property.title} ${property.zone} ${property.type}`)
  for (const token of tokens) {
    if (token.length >= 4 && haystack.includes(token)) score += 1
  }
  return score
}

function formatAmount(value: number): string {
  return Math.round(value).toLocaleString('ro-RO')
}

export function buildGroundingContext(
  catalogue: Property[],
  message: string,
): GroundingContext {
  const real = catalogue.filter(isRealPublished)
  const demoExcluded = catalogue.length - real.length
  const intent = parseIntent(message)
  const text = normalizeText(message)
  const tokens = text.split(/[^a-z0-9]+/).filter(Boolean)

  const zoneNames = [...new Set(real.map((property) => property.zone).filter(Boolean))]
  const matchedZones = new Set(
    zoneNames
      .filter((zone) => text.includes(normalizeText(zone)))
      .map((zone) => normalizeZoneName(zone)),
  )

  const scored = real
    .map((property) => ({ property, score: scoreListing(property, intent, matchedZones, tokens) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.property.price - b.property.price)

  // Hard filters the user stated explicitly: never cite a listing that
  // breaks the stated budget or room count when matches exist.
  let pool = scored
  if (intent.maxPrice !== null) {
    const within = pool.filter(
      (entry) => entry.property.currency !== 'EUR' || entry.property.price <= (intent.maxPrice ?? Infinity),
    )
    if (within.length > 0) pool = within
  }
  if (intent.rooms !== null) {
    const exact = pool.filter((entry) => entry.property.rooms === intent.rooms)
    if (exact.length > 0) pool = exact
  }

  const retrieved = pool.slice(0, MAX_SOURCES).map((entry) => entry.property)

  const zoneStats: ZoneStat[] = []
  for (const zone of zoneNames) {
    if (!matchedZones.has(normalizeZoneName(zone))) continue
    for (const kind of ['sale', 'rent'] as const) {
      const perSqm = real
        .filter(
          (property) =>
            normalizeZoneName(property.zone) === normalizeZoneName(zone) &&
            transactionKind(property.transaction) === kind &&
            property.currency === 'EUR' &&
            property.areaSqm > 0,
        )
        .map((property) => property.price / property.areaSqm)
      if (perSqm.length >= 3) {
        const value = median(perSqm)
        if (value !== null) {
          zoneStats.push({ zone, transaction: kind, medianPricePerSqm: Math.round(value), sampleSize: perSqm.length })
        }
      }
    }
  }

  const sources: ChatSource[] = retrieved.map((property) => ({
    slug: property.slug,
    title: property.title,
    zone: property.zone,
    price: property.price,
    currency: property.currency,
  }))

  const allowedAmounts = [
    ...retrieved.map((property) => Math.round(property.price)),
    ...zoneStats.map((stat) => stat.medianPricePerSqm),
    ...(intent.maxPrice !== null ? [intent.maxPrice] : []),
  ]

  const listingLines = retrieved.map((property) => {
    const perSqm = property.areaSqm > 0 ? Math.round(property.price / property.areaSqm) : null
    return [
      `- [${property.slug}] ${property.title}`,
      `zona ${property.zone}${property.sector ? `, ${property.sector}` : ''}`,
      `${property.type}, ${transactionKind(property.transaction) === 'rent' ? 'închiriere' : 'vânzare'}`,
      `${property.rooms} camere, ${property.areaSqm} m²`,
      `preț ${formatAmount(property.price)} ${property.currency}${perSqm ? ` (${formatAmount(perSqm)} ${property.currency}/m²)` : ''}`,
    ].join(' · ')
  })

  const statLines = zoneStats.map(
    (stat) =>
      `- Zona ${stat.zone} (${stat.transaction === 'rent' ? 'închiriere' : 'vânzare'}): mediană ${formatAmount(stat.medianPricePerSqm)} EUR/m², calculată din n=${stat.sampleSize} anunțuri publicate.`,
  )

  const contextText = [
    `Catalog publicat: ${real.length} anunțuri reale (${demoExcluded} demo excluse).`,
    listingLines.length
      ? `Anunțuri relevante găsite:\n${listingLines.join('\n')}`
      : 'Niciun anunț publicat nu corespunde cererii.',
    ...(statLines.length ? [`Statistici calculate din catalog:\n${statLines.join('\n')}`] : []),
  ].join('\n')

  return {
    sources,
    zoneStats,
    catalogueSize: real.length,
    demoExcluded,
    contextText,
    allowedAmounts,
  }
}

export function buildChatSystemPrompt(context: GroundingContext): string {
  return [
    'Ești asistentul HQS Imobiliare. Răspunzi scurt, în limba română, maximum 4 propoziții.',
    'Reguli obligatorii de onestitate:',
    '- Folosește EXCLUSIV datele din contextul de mai jos pentru orice afirmație despre anunțuri, prețuri, zone sau disponibilitate. Nu inventa nimic.',
    '- Când menționezi un anunț, citează slug-ul exact între paranteze drepte, ex. [slug-anunt].',
    '- Dacă contextul nu conține răspunsul, spune explicit că nu ai date în catalog pentru asta și sugerează căutarea în catalog. Nu ghici.',
    '- Sfaturile generale (ex. verifică actele la notar) sunt permise, dar fără cifre de piață care nu apar în context.',
    '- Nu promite disponibilitate, randamente sau evoluții de preț.',
    '',
    'Context din catalog:',
    context.contextText,
  ].join('\n')
}

const AMOUNT_PATTERN = /([\d][\d.\s]*)\s*(?:€|eur|euro)/gi
const SLUG_PATTERN = /\[([a-z0-9][a-z0-9-]{2,})\]/gi

export interface ReplyVerification {
  ok: boolean
  inventedSlugs: string[]
  inventedAmounts: number[]
}

/**
 * A reply is shown only if every cited slug was retrieved and every
 * euro amount appears in the grounding context. Amounts the user
 * stated themselves (their budget) are in allowedAmounts.
 */
export function verifyReply(reply: string, context: GroundingContext): ReplyVerification {
  const allowedSlugs = new Set(context.sources.map((source) => source.slug))
  const inventedSlugs = [...reply.matchAll(SLUG_PATTERN)]
    .map((match) => match[1] ?? '')
    .filter((slug) => slug && !allowedSlugs.has(slug))

  const inventedAmounts: number[] = []
  for (const match of reply.matchAll(AMOUNT_PATTERN)) {
    const raw = match[1]
    if (!raw) continue
    const value = Number(raw.replace(/[.\s]/g, ''))
    if (!Number.isFinite(value) || value <= 0) continue
    const known = context.allowedAmounts.some(
      (allowed) => Math.abs(allowed - value) <= Math.max(1, allowed * 0.01),
    )
    if (!known) inventedAmounts.push(value)
  }

  return {
    ok: inventedSlugs.length === 0 && inventedAmounts.length === 0,
    inventedSlugs,
    inventedAmounts,
  }
}

/**
 * Deterministic, catalogue-only answer used when no AI provider is
 * configured or the model reply fails verification. Labelled by the
 * caller via generatedBy: 'catalogue'.
 */
export function buildCatalogueReply(context: GroundingContext): string {
  if (context.sources.length === 0) {
    return context.catalogueSize === 0
      ? 'Momentan nu am anunțuri publicate în catalog pe care să le pot cita, așa că nu pot răspunde cu date reale. Încearcă din nou după publicarea anunțurilor sau folosește pagina de contact.'
      : 'Nu am găsit în catalog anunțuri publicate care să corespundă cererii, așa că nu inventez un răspuns. Încearcă să reformulezi (zonă, număr de camere, buget) sau caută direct în catalog.'
  }
  const lines = context.sources.map(
    (source) =>
      `• ${source.title} — ${source.zone}, ${formatAmount(source.price)} ${source.currency} [${source.slug}]`,
  )
  const stats = context.zoneStats.map(
    (stat) =>
      `Mediana în ${stat.zone} (${stat.transaction === 'rent' ? 'închiriere' : 'vânzare'}) este ${formatAmount(stat.medianPricePerSqm)} EUR/m², din n=${stat.sampleSize} anunțuri.`,
  )
  return [
    `Din catalogul publicat (${context.catalogueSize} anunțuri reale), acestea corespund cererii:`,
    ...lines,
    ...stats,
  ].join('\n')
}
