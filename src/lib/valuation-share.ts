import type { ValuationResult } from './valuation'

/**
 * Valuation share / print (Phase 116).
 *
 * Inventory: the result already had print + CSV/TXT export (Phase 41)
 * for estimates, but no shareable link, and the insufficient-data
 * state had exports without print/share parity.
 *
 * Share model: the link carries the INPUTS only, never a figure.
 * Whoever opens it recomputes from the listings published at that
 * moment, so the result may legitimately differ from the sender's —
 * the UI says so, and the computed-at date is always the fresh one.
 * That also makes the insufficient state shareable without inventing
 * a number: the recipient sees the same honest counts, recomputed.
 * Print remains the PDF route (browser "Save as PDF"), labelled as
 * such; no server PDF is claimed.
 */

export const VALUATION_SHARE_PATH = '/evaluare'
export const VALUATION_SHARE_HONESTY =
  'Linkul conține doar datele introduse, nu o cifră. La deschidere, estimarea se recalculează ' +
  'din anunțurile publicate atunci, deci rezultatul poate diferi de cel văzut de expeditor. ' +
  'Pentru PDF folosește „Printează / salvează PDF” din browser.'

export interface ValuationShareInput {
  type: string
  transaction: string
  zone: string
  sector: string
  areaSqm: number
  rooms: number
  floor: number | null
  yearBuilt: number | null
  condition: string
}

function cleanText(value: unknown, max = 80): string {
  if (typeof value !== 'string') return ''
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

export function buildValuationShareUrl(input: ValuationShareInput): string {
  const params = new URLSearchParams()
  params.set('tip', cleanText(input.type))
  params.set('tranzactie', cleanText(input.transaction))
  params.set('zona', cleanText(input.zone))
  if (cleanText(input.sector)) params.set('sector', cleanText(input.sector))
  params.set('suprafata', String(input.areaSqm))
  params.set('camere', String(input.rooms))
  if (input.floor !== null && Number.isFinite(input.floor)) params.set('etaj', String(input.floor))
  if (input.yearBuilt !== null && Number.isFinite(input.yearBuilt)) params.set('an', String(input.yearBuilt))
  if (cleanText(input.condition)) params.set('stare', cleanText(input.condition))
  return `${VALUATION_SHARE_PATH}?${params.toString()}`
}

/**
 * Parse a share link. Returns null unless the required inputs are
 * present and inside the same bounds the form/API enforce; unknown
 * params (including any figure a crafted link might carry) are
 * ignored, never surfaced.
 */
export function parseValuationShareParams(search: string): ValuationShareInput | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const type = cleanText(params.get('tip') ?? '')
  const transaction = cleanText(params.get('tranzactie') ?? '')
  const zone = cleanText(params.get('zona') ?? '')
  const areaSqm = Number(params.get('suprafata'))
  const rooms = Number(params.get('camere'))
  if (!type || !transaction || !zone) return null
  if (!Number.isFinite(areaSqm) || areaSqm < 1 || areaSqm > 10_000) return null
  if (!Number.isFinite(rooms) || rooms < 1 || rooms > 50) return null
  const floorRaw = params.get('etaj')
  const floor = floorRaw === null || floorRaw === '' ? null : Number(floorRaw)
  if (floor !== null && (!Number.isFinite(floor) || floor < -2 || floor > 50)) return null
  const yearRaw = params.get('an')
  const yearBuilt = yearRaw === null || yearRaw === '' ? null : Number(yearRaw)
  if (yearBuilt !== null && (!Number.isFinite(yearBuilt) || yearBuilt < 1800 || yearBuilt > 2100)) return null
  return {
    type,
    transaction,
    zone,
    sector: cleanText(params.get('sector') ?? ''),
    areaSqm,
    rooms,
    floor,
    yearBuilt,
    condition: cleanText(params.get('stare') ?? ''),
  }
}

function subjectLine(input: ValuationShareInput): string {
  const parts = [
    input.type, input.transaction, input.zone,
    ...(input.sector ? [input.sector] : []),
    `${input.areaSqm} m²`, `${input.rooms} camere`,
    ...(input.floor !== null ? [`etaj ${input.floor}`] : []),
    ...(input.yearBuilt !== null ? [`an ${input.yearBuilt}`] : []),
    ...(input.condition ? [input.condition] : []),
  ]
  return parts.join(' · ')
}

/**
 * Copyable summary: inputs + method + n= always; a figure only when
 * the result actually estimated one. Insufficient shares its counts.
 */
export function valuationShareSummary(
  result: ValuationResult,
  input: ValuationShareInput,
  shareUrl?: string,
): string {
  const lines = [
    'Estimare din comparabile — HQS Imobiliare',
    `Date introduse: ${subjectLine(input)}`,
    `Metodă: ${result.method} (mediană €/m² din anunțuri reale publicate, demo excluse)`,
    `Calculat la: ${result.computedAt}`,
  ]
  if (result.status === 'insufficient_data') {
    lines.push(
      `Rezultat: date insuficiente — n=${result.sample} anunțuri comparabile reale ` +
        `(minim 3 pentru o mediană). Nu există o cifră estimată.`,
    )
    for (const tier of result.tierCounts) {
      lines.push(`- ${tier.label}: n=${tier.count}`)
    }
  } else {
    const rent = result.transactionKind === 'rent'
    lines.push(
      `Eșantion: n=${result.sample} anunțuri comparabile (${result.tierLabel})`,
      `Mediană: ${result.medianPricePerSqm.toLocaleString('ro-RO')} EUR/m²${rent ? '/lună' : ''}`,
      `Valoare estimată: ${result.estimatedValue.toLocaleString('ro-RO')} EUR${rent ? '/lună' : ''} ` +
        `(interval ${result.rangeLow.toLocaleString('ro-RO')} – ${result.rangeHigh.toLocaleString('ro-RO')} EUR, ${result.rangeBasis})`,
    )
  }
  if (result.demoExcluded > 0) lines.push(`Anunțuri demonstrative excluse: ${result.demoExcluded}`)
  if (result.unquantifiedFactors.length) {
    lines.push(`Factori necuantificați: ${result.unquantifiedFactors.join('; ')}`)
  }
  lines.push(
    'Prețurile comparabilelor sunt prețuri de listare, nu de tranzacție. Nu înlocuiește o evaluare ANEVAR.',
  )
  if (shareUrl) lines.push(`Link (recalculează la deschidere): ${shareUrl}`)
  return lines.join('\n')
}
