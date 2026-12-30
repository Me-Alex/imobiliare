import { escapeCsvCell } from '@/lib/listing-import-export'
import { normalizeZoneName } from '@/lib/zone-evidence'
import type {
  ValuationConfidenceBand,
  ValuationDispersion,
  ValuationEstimate,
  ValuationInsufficient,
  ValuationSensitivityRow,
} from '@/lib/valuation'

/**
 * Exportable valuation report (Phase 41).
 *
 * Serialises exactly the result the server computed — subject inputs,
 * sample counts (demo/unusable exclusions included), dispersion and
 * empirical bands, the sensitivity table and the comparable listings
 * shown on screen. Nothing is recomputed or added here, so the export
 * cannot drift from the on-screen figure. An insufficient-data result
 * exports its counts and tier table and no value figure.
 *
 * Results saved to browser history before Phase 41 (`comparables-v1`)
 * lack dispersion/bands/sensitivity-table; the builders accept that
 * shape and state the gap in the report instead of inventing rows.
 * CSV cells go through the same formula-injection escape as the
 * listing export (Phase 36).
 */

export interface ValuationReportSubject {
  type: string
  transaction: string
  zone: string
  sector?: string | null
  areaSqm: number
  rooms: number
  floor?: number | null
  yearBuilt?: number | null
  condition?: string | null
}

/** Pre-Phase-41 saved estimate: Phase 41 fields may be absent. */
export type ValuationReportEstimate = Omit<
  ValuationEstimate,
  | 'method'
  | 'dispersion'
  | 'confidenceBands'
  | 'outerBandUnavailableReason'
  | 'sensitivityTable'
> & {
  /** 'comparables-v2' fresh, 'comparables-v1' for pre-Phase-41 saves. */
  method: string
  dispersion?: ValuationDispersion
  confidenceBands?: ValuationConfidenceBand[]
  outerBandUnavailableReason?: string | null
  sensitivityTable?: ValuationSensitivityRow[]
}

export type ValuationReportInsufficient = Omit<ValuationInsufficient, 'method'> & {
  method: string
}

export type ValuationReportResult =
  | ValuationReportEstimate
  | ValuationReportInsufficient

const DISCLAIMER =
  'Prețurile comparabilelor sunt prețuri de listare, nu prețuri de tranzacție. ' +
  'Benzile sunt empirice (distribuția anunțurilor comparabile), nu intervale ' +
  'statistice de încredere. Estimarea nu înlocuiește o evaluare autorizată ANEVAR.'

function subjectRows(subject: ValuationReportSubject): [string, string][] {
  const rows: [string, string][] = [
    ['tip', subject.type],
    ['tranzactie', subject.transaction],
    ['zona', subject.zone],
  ]
  if (subject.sector) rows.push(['sector', subject.sector])
  rows.push(['suprafata_mp', String(subject.areaSqm)])
  rows.push(['camere', String(subject.rooms)])
  if (subject.floor !== null && subject.floor !== undefined) {
    rows.push(['etaj', String(subject.floor)])
  }
  if (subject.yearBuilt) rows.push(['an_constructie', String(subject.yearBuilt)])
  if (subject.condition) rows.push(['stare', subject.condition])
  return rows
}

function isEstimate(
  result: ValuationReportResult,
): result is ValuationReportEstimate {
  return result.status === 'estimated'
}

export function buildValuationReportCsv(
  result: ValuationReportResult,
  subject: ValuationReportSubject,
): string {
  const lines: string[] = []
  const push = (cells: (string | number)[]) =>
    lines.push(cells.map((cell) => escapeCsvCell(String(cell))).join(','))

  push(['sectiune', 'camp', 'valoare'])
  push(['raport', 'metoda', result.method])
  push(['raport', 'calculat_la', result.computedAt])
  push(['raport', 'status', result.status])
  push(['raport', 'tip_tranzactie', result.transactionKind])
  for (const [key, value] of subjectRows(subject)) push(['subiect', key, value])
  push(['esantion', 'demo_excluse', result.demoExcluded])
  push(['esantion', 'neutilizabile_excluse', result.unusableExcluded])
  for (const factor of result.unquantifiedFactors) {
    push(['necuantificat', 'factor', factor])
  }

  if (!isEstimate(result)) {
    push(['esantion', 'comparabile_reale', result.sample])
    lines.push('')
    push(['nivel_cautat', 'eticheta', 'anunturi_reale'])
    for (const tier of result.tierCounts) push([tier.tier, tier.label, tier.count])
    lines.push('')
    push(['nota', 'disclaimer', DISCLAIMER])
    return lines.join('\n') + '\n'
  }

  push(['esantion', 'comparabile', result.sample])
  push(['esantion', 'nivel', result.tier])
  push(['esantion', 'nivel_eticheta', result.tierLabel])
  push(['estimare', 'mediana_eur_mp', result.medianPricePerSqm])
  push(['estimare', 'valoare_estimata_eur', result.estimatedValue])
  push(['estimare', 'interval_jos_eur', result.rangeLow])
  push(['estimare', 'interval_sus_eur', result.rangeHigh])
  push(['estimare', 'baza_interval', result.rangeBasis])
  if (result.newestComparableAt) {
    push(['esantion', 'cel_mai_recent_comparabil', result.newestComparableAt])
  }

  if (result.dispersion) {
    const d = result.dispersion
    push(['dispersie', 'n', d.sample])
    if (d.q1PricePerSqm !== null) push(['dispersie', 'q1_eur_mp', d.q1PricePerSqm])
    if (d.q3PricePerSqm !== null) push(['dispersie', 'q3_eur_mp', d.q3PricePerSqm])
    if (d.iqrPricePerSqm !== null) push(['dispersie', 'iqr_eur_mp', d.iqrPricePerSqm])
    if (d.relativeIqrPercent !== null) {
      push(['dispersie', 'iqr_relativ_procent', d.relativeIqrPercent])
    }
    push(['dispersie', 'min_eur_mp', d.minPricePerSqm])
    push(['dispersie', 'max_eur_mp', d.maxPricePerSqm])
    push(['dispersie', 'grad_incredere_esantion', d.grade])
    push(['dispersie', 'grad_baza', d.gradeBasis])
  } else {
    push([
      'dispersie',
      'indisponibil',
      'rezultat salvat anterior (comparables-v1), fără dispersie/benzi',
    ])
  }

  if (result.confidenceBands && result.confidenceBands.length > 0) {
    lines.push('')
    push([
      'banda',
      'eticheta',
      'baza',
      'acoperire',
      'jos_eur_mp',
      'sus_eur_mp',
      'jos_eur',
      'sus_eur',
    ])
    for (const band of result.confidenceBands) {
      push([
        band.key,
        band.label,
        band.basis,
        band.coverageLabel,
        band.lowPricePerSqm,
        band.highPricePerSqm,
        band.lowValue,
        band.highValue,
      ])
    }
    if (result.outerBandUnavailableReason) {
      push(['banda_extinsa', 'neafisata', result.outerBandUnavailableReason])
    }
  }

  if (result.sensitivityTable && result.sensitivityTable.length > 0) {
    lines.push('')
    push([
      'sensibilitate',
      'dimensiune',
      'scenariu',
      'n',
      'mediana_eur_mp',
      'valoare_implicita_eur',
      'delta_eur',
      'delta_procent',
    ])
    for (const row of result.sensitivityTable) {
      push([
        row.key,
        row.dimension,
        row.scenario,
        row.sample,
        row.medianPricePerSqm,
        row.impliedValue,
        row.deltaValue,
        row.deltaPercent === null ? '' : row.deltaPercent,
      ])
    }
  }

  lines.push('')
  push([
    'comparabil',
    'titlu',
    'slug',
    'zona',
    'tip',
    'pret_eur',
    'suprafata_mp',
    'camere',
    'eur_mp',
  ])
  for (const comparable of result.comparables) {
    push([
      comparable.id,
      comparable.title,
      comparable.slug,
      comparable.zone,
      comparable.type,
      comparable.price,
      comparable.areaSqm,
      comparable.rooms,
      comparable.pricePerSqm,
    ])
  }
  lines.push('')
  push(['nota', 'disclaimer', DISCLAIMER])
  return lines.join('\n') + '\n'
}

function formatEur(value: number, rent: boolean): string {
  return `${value.toLocaleString('ro-RO')} EUR${rent ? '/lună' : ''}`
}

export function buildValuationReportText(
  result: ValuationReportResult,
  subject: ValuationReportSubject,
): string {
  const rent = result.transactionKind === 'rent'
  const lines: string[] = [
    'Raport de estimare — HQS Imobiliare',
    `Calculat la ${result.computedAt} · metodă ${result.method}`,
    `Subiect: ${subject.type}, ${subject.zone}` +
      `${subject.sector ? `, ${subject.sector}` : ''} · ${subject.areaSqm} m² · ` +
      `${subject.rooms} camere · ${subject.transaction}`,
    '',
  ]

  if (!isEstimate(result)) {
    lines.push(
      'Date insuficiente pentru o estimare credibilă.',
      `Comparabile reale găsite: n=${result.sample} ` +
        `(demo excluse: ${result.demoExcluded}, neutilizabile excluse: ${result.unusableExcluded}).`,
      '',
      'Eșantioane căutate:',
      ...result.tierCounts.map((tier) => `- ${tier.label}: ${tier.count}`),
    )
  } else {
    lines.push(
      `Valoare estimată: ${formatEur(result.estimatedValue, rent)} ` +
        `(mediană ${result.medianPricePerSqm.toLocaleString('ro-RO')} EUR/m²` +
        `${rent ? '/lună' : ''} × ${subject.areaSqm} m²)`,
      `Eșantion: n=${result.sample} anunțuri reale (${result.tierLabel}); ` +
        `demo excluse: ${result.demoExcluded}, neutilizabile excluse: ${result.unusableExcluded}.`,
      `Interval ${result.rangeBasis === 'interquartile' ? 'intercuartilic' : 'minim–maxim'}: ` +
        `${formatEur(result.rangeLow, rent)} – ${formatEur(result.rangeHigh, rent)}.`,
    )
    if (result.dispersion) {
      const d = result.dispersion
      lines.push(
        `Dispersie: ${d.gradeLabel} (${d.gradeBasis}). ` +
          `Minim–maxim ${d.minPricePerSqm.toLocaleString('ro-RO')}–` +
          `${d.maxPricePerSqm.toLocaleString('ro-RO')} EUR/m²` +
          (d.iqrPricePerSqm !== null
            ? `, IQR ${d.iqrPricePerSqm.toLocaleString('ro-RO')} EUR/m².`
            : '.'),
      )
    } else {
      lines.push(
        'Dispersie/benzi: indisponibile — rezultat salvat anterior (comparables-v1).',
      )
    }
    if (result.confidenceBands && result.confidenceBands.length > 0) {
      lines.push('', 'Benzi empirice ale comparabilelor:')
      for (const band of result.confidenceBands) {
        lines.push(
          `- ${band.label} (${band.coverageLabel}): ` +
            `${formatEur(band.lowValue, rent)} – ${formatEur(band.highValue, rent)} ` +
            `(${band.lowPricePerSqm.toLocaleString('ro-RO')}–` +
            `${band.highPricePerSqm.toLocaleString('ro-RO')} EUR/m²)`,
        )
      }
      if (result.outerBandUnavailableReason) {
        lines.push(`- ${result.outerBandUnavailableReason}`)
      }
    }
    if (result.sensitivityTable && result.sensitivityTable.length > 0) {
      lines.push('', 'Tabel de sensibilitate (subgrupuri ale aceluiași eșantion):')
      for (const row of result.sensitivityTable) {
        const delta = row.isHeadline
          ? 'principal'
          : `${row.deltaValue >= 0 ? '+' : ''}${formatEur(row.deltaValue, rent)}` +
            (row.deltaPercent === null
              ? ''
              : ` (${row.deltaPercent >= 0 ? '+' : ''}${String(row.deltaPercent).replace('.', ',')}%)`)
        lines.push(
          `- ${row.scenario} (n=${row.sample}, mediană ` +
            `${row.medianPricePerSqm.toLocaleString('ro-RO')} EUR/m²): ` +
            `${formatEur(row.impliedValue, rent)} · ${delta}`,
        )
      }
    }
    lines.push('', 'Anunțuri comparabile reale (cele afișate):')
    for (const comparable of result.comparables) {
      lines.push(
        `- ${comparable.title} (${comparable.zone}) — ${formatEur(comparable.price, rent)}, ` +
          `${comparable.areaSqm} m², ${comparable.pricePerSqm.toLocaleString('ro-RO')} EUR/m² ` +
          `[/proprietati/${comparable.slug}]`,
      )
    }
  }

  if (result.unquantifiedFactors.length > 0) {
    lines.push('', 'Factori necuantificați:', ...result.unquantifiedFactors.map((f) => `- ${f}`))
  }
  lines.push('', DISCLAIMER, '')
  return lines.join('\n')
}

/** Deterministic download filename from subject + computed date. */
export function valuationReportFilename(
  result: ValuationReportResult,
  subject: ValuationReportSubject,
  extension: 'csv' | 'txt',
): string {
  const slug = (value: string) =>
    normalizeZoneName(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'evaluare'
  const date = result.computedAt.slice(0, 10)
  return `hqs-estimare-${slug(subject.type)}-${slug(subject.zone)}-${date}.${extension}`
}
