import type { MarketDataPoint, Property, Zone } from '@/lib/types'
import { formatPrice, formatSector } from '@/lib/utils'
import { PROPERTY_TYPE_LABELS } from '@/lib/property-details'

export type NormalizedPropertyType = 'APARTMENT' | 'HOUSE' | 'VILLA' | 'LAND' | 'COMMERCIAL'

export interface AdaptivePropertyMetric {
  key: string
  label: string
  value: string
  sublabel?: string
}

export type MarketPositioningTone = 'under' | 'aligned' | 'premium'

export interface MarketPositionInsight {
  isRental: boolean
  zoneName: string
  zoneDescription: string | null
  demand: string | null
  popularFor: string[]
  listingPricePerSqm: number | null
  benchmarkPricePerSqm: number | null
  benchmarkLabel: string
  deltaPercent: number | null
  positioningTone: MarketPositioningTone
  positioningBadge: string
  positioningSummary: string
  trendPercent: number | null
  weeklySeries: Array<{ week: string; value: number }>
  estimatedMonthlyRentEur: number | null
  estimatedGrossYieldPercent: number | null
}

export interface SaleScenarioInput {
  price: number
  downPaymentPercent: number
  loanYears: number
  annualInterestRate: number
}

export interface SaleScenarioResult {
  downPaymentEur: number
  loanAmountEur: number
  monthlyPaymentEur: number
  totalLoanCostEur: number
  totalInterestEur: number
  notaryEstimateEur: number
  ancpiFeeEur: number
  closingCostsEur: number
  totalUpfrontCashEur: number
}

export interface RentScenarioInput {
  monthlyRent: number
  depositMonths: number
  contractMonths: number
  includeBrokerageHalfMonth: boolean
}

export interface RentScenarioResult {
  firstMonthRentEur: number
  securityDepositEur: number
  brokerageEstimateEur: number
  moveInTotalEur: number
  contractTotalEur: number
}

export function stripDiacritics(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function zonesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false
  const left = stripDiacritics(a).replace(/herestrau/g, 'herastrau')
  const right = stripDiacritics(b).replace(/herestrau/g, 'herastrau')
  return left === right
}

export function normalizePropertyTypeKey(type: string): NormalizedPropertyType {
  const cleaned = stripDiacritics(type)
  if (cleaned === 'house' || cleaned === 'casa') return 'HOUSE'
  if (cleaned === 'villa' || cleaned === 'vila') return 'VILLA'
  if (cleaned === 'land' || cleaned === 'teren') return 'LAND'
  if (cleaned === 'commercial' || cleaned.includes('comercial')) return 'COMMERCIAL'
  return 'APARTMENT'
}

export function isRentalProperty(property: Pick<Property, 'transaction'>): boolean {
  const cleaned = stripDiacritics(property.transaction)
  return cleaned === 'rent' || cleaned === 'inchiriere'
}

export function getEffectivePricePerSqm(
  property: Pick<Property, 'price' | 'areaSqm' | 'pricePerSqm'>,
): number | null {
  if (typeof property.pricePerSqm === 'number' && Number.isFinite(property.pricePerSqm) && property.pricePerSqm > 0) {
    return property.pricePerSqm
  }
  if (property.areaSqm > 0 && property.price > 0) {
    return Math.round((property.price / property.areaSqm) * 100) / 100
  }
  return null
}

export function formatListingPricePerSqm(
  property: Pick<Property, 'price' | 'areaSqm' | 'pricePerSqm' | 'transaction' | 'currency'>,
): string | null {
  const sqm = getEffectivePricePerSqm(property)
  if (sqm === null) return null

  const currency = property.currency || 'EUR'
  if (isRentalProperty(property)) {
    const formatted = new Intl.NumberFormat('ro-RO', {
      style: 'currency',
      currency,
      minimumFractionDigits: sqm % 1 === 0 ? 0 : 1,
      maximumFractionDigits: 1,
    }).format(sqm)
    return `${formatted}/m² · lună`
  }

  return `${formatPrice(Math.round(sqm), currency)}/m²`
}

export function formatFloorLabel(floor: number | null, type: string): string {
  const normalizedType = normalizePropertyTypeKey(type)
  if (normalizedType === 'LAND') return 'Teren intravilan'
  if (floor === null) {
    if (normalizedType === 'HOUSE' || normalizedType === 'VILLA') return 'Individual (P+E)'
    return 'Se confirmă'
  }
  if (floor < 0) return 'Demisol'
  if (floor === 0) return 'Parter'
  return `Etaj ${floor}`
}

export function getAdaptivePropertyMetrics(property: Property): AdaptivePropertyMetric[] {
  const normalizedType = normalizePropertyTypeKey(property.type)
  const sqmText = formatListingPricePerSqm(property)

  if (normalizedType === 'LAND') {
    return [
      {
        key: 'area',
        label: 'Suprafață teren',
        value: `${property.areaSqm} m²`,
      },
      {
        key: 'sqmPrice',
        label: 'Preț unitar',
        value: sqmText || 'La cerere',
      },
      {
        key: 'regime',
        label: 'Regim teren',
        value: 'Intravilan',
      },
      {
        key: 'location',
        label: 'Sector / Zonă',
        value: formatSector(property.sector) || property.zone,
      },
    ]
  }

  if (normalizedType === 'COMMERCIAL') {
    return [
      {
        key: 'area',
        label: 'Suprafață utilă',
        value: `${property.areaSqm} m²`,
      },
      {
        key: 'floor',
        label: 'Nivel acces',
        value: formatFloorLabel(property.floor, property.type),
      },
      {
        key: 'bathrooms',
        label: 'Grupuri sanitare',
        value: property.bathrooms > 0 ? String(property.bathrooms) : '1+',
      },
      {
        key: 'yearBuilt',
        label: 'An construcție',
        value: property.yearBuilt ? String(property.yearBuilt) : 'Se confirmă',
      },
    ]
  }

  return [
    {
      key: 'rooms',
      label: property.rooms === 1 ? 'Cameră (studio)' : 'Camere',
      value: property.rooms > 0 ? String(property.rooms) : '—',
    },
    {
      key: 'area',
      label: 'Suprafață utilă',
      value: `${property.areaSqm} m²`,
    },
    {
      key: 'bathrooms',
      label: property.bathrooms === 1 ? 'Baie' : 'Băi',
      value: property.bathrooms > 0 ? String(property.bathrooms) : '1',
    },
    {
      key: 'floor',
      label: normalizedType === 'HOUSE' || normalizedType === 'VILLA' ? 'Regim construcție' : 'Nivel',
      value: formatFloorLabel(property.floor, property.type),
    },
  ]
}

export function parsePopularFor(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : []
  } catch {
    return []
  }
}

export function computeMarketPosition(
  property: Property,
  zones: Zone[] = [],
  marketData: MarketDataPoint[] = [],
  peerProperties: Property[] = [],
): MarketPositionInsight {
  const rental = isRentalProperty(property)
  const normalizedType = normalizePropertyTypeKey(property.type)
  const typeLabel = PROPERTY_TYPE_LABELS[property.type] || 'Proprietate'
  const listingPricePerSqm = getEffectivePricePerSqm(property)
  const matchedZone = zones.find((z) => zonesMatch(z.name, property.zone)) || null
  const popularFor = parsePopularFor(matchedZone?.popularFor)

  const matchingMarketSeries = marketData
    .filter((point) => zonesMatch(point.zone, property.zone) && point.type === normalizedType)
    .sort((a, b) => a.week.localeCompare(b.week))

  const weeklySeries = matchingMarketSeries.map((point) => ({
    week: point.week,
    value: point.avgPriceSqm,
  }))

  let trendPercent: number | null = null
  if (weeklySeries.length >= 2) {
    const first = weeklySeries[0]!.value
    const last = weeklySeries[weeklySeries.length - 1]!.value
    if (first > 0) {
      trendPercent = Math.round(((last - first) / first) * 1000) / 10
    }
  }

  if (rental) {
    const rentalPeers = peerProperties.filter(
      (candidate) =>
        candidate.id !== property.id &&
        candidate.status === 'PUBLISHED' &&
        isRentalProperty(candidate) &&
        zonesMatch(candidate.zone, property.zone),
    )

    const peerSqmValues = rentalPeers
      .map((peer) => getEffectivePricePerSqm(peer))
      .filter((val): val is number => val !== null && val > 0)

    const saleBenchmarkSqm =
      (weeklySeries.length > 0 ? weeklySeries[weeklySeries.length - 1]!.value : null) ??
      matchedZone?.avgPriceSqm ??
      null

    // Implied monthly rent/sqm from Bucharest gross annual yield (~5.6%) when fewer peers exist
    const impliedRentSqm = saleBenchmarkSqm ? Math.round(((saleBenchmarkSqm * 0.056) / 12) * 10) / 10 : null
    const benchmarkPricePerSqm =
      peerSqmValues.length > 0
        ? Math.round((peerSqmValues.reduce((sum, v) => sum + v, 0) / peerSqmValues.length) * 10) / 10
        : impliedRentSqm

    const deltaPercent =
      listingPricePerSqm && benchmarkPricePerSqm && benchmarkPricePerSqm > 0
        ? Math.round(((listingPricePerSqm - benchmarkPricePerSqm) / benchmarkPricePerSqm) * 100)
        : null

    const { tone, badge, summary } = describePositioning(deltaPercent, property.zone, true)

    return {
      isRental: true,
      zoneName: matchedZone?.name || property.zone,
      zoneDescription: matchedZone?.description || null,
      demand: matchedZone?.demand || null,
      popularFor,
      listingPricePerSqm,
      benchmarkPricePerSqm,
      benchmarkLabel: peerSqmValues.length > 0
        ? `Media chiriilor active în ${matchedZone?.name || property.zone}`
        : `Reper chirie estimat în ${matchedZone?.name || property.zone}`,
      deltaPercent,
      positioningTone: tone,
      positioningBadge: badge,
      positioningSummary: summary,
      trendPercent,
      weeklySeries,
      estimatedMonthlyRentEur: null,
      estimatedGrossYieldPercent:
        saleBenchmarkSqm && property.areaSqm > 0
          ? Math.round(((property.price * 12) / (saleBenchmarkSqm * property.areaSqm)) * 1000) / 10
          : null,
    }
  }

  const latestSegmentSqm =
    weeklySeries.length > 0 ? weeklySeries[weeklySeries.length - 1]!.value : null
  const benchmarkPricePerSqm = latestSegmentSqm ?? matchedZone?.avgPriceSqm ?? null
  const benchmarkLabel = latestSegmentSqm
    ? `Media segmentului ${typeLabel.toLocaleLowerCase('ro-RO')} în ${matchedZone?.name || property.zone}`
    : `Media zonei ${matchedZone?.name || property.zone}`

  const deltaPercent =
    listingPricePerSqm && benchmarkPricePerSqm && benchmarkPricePerSqm > 0
      ? Math.round(((listingPricePerSqm - benchmarkPricePerSqm) / benchmarkPricePerSqm) * 100)
      : null

  const { tone, badge, summary } = describePositioning(deltaPercent, matchedZone?.name || property.zone, false)

  // Estimate potential monthly rent & gross yield for non-land SALE properties
  let estimatedMonthlyRentEur: number | null = null
  let estimatedGrossYieldPercent: number | null = null
  if (normalizedType !== 'LAND' && property.price > 0 && property.areaSqm > 0) {
    const rentalPeers = peerProperties.filter(
      (candidate) =>
        candidate.status === 'PUBLISHED' &&
        isRentalProperty(candidate) &&
        zonesMatch(candidate.zone, property.zone) &&
        normalizePropertyTypeKey(candidate.type) === normalizedType,
    )
    const peerSqm = rentalPeers
      .map((p) => getEffectivePricePerSqm(p))
      .filter((v): v is number => v !== null && v > 0)

    if (peerSqm.length > 0) {
      const avgRentSqm = peerSqm.reduce((sum, v) => sum + v, 0) / peerSqm.length
      estimatedMonthlyRentEur = Math.round((avgRentSqm * property.areaSqm) / 10) * 10
    } else {
      // Conservative Bucharest gross yield curve (higher yield in mid-market zones, tighter in ultra-prime)
      const assumedYield = (benchmarkPricePerSqm ?? 2600) >= 3400 ? 0.052 : 0.058
      estimatedMonthlyRentEur = Math.round(((property.price * assumedYield) / 12) / 10) * 10
    }

    if (estimatedMonthlyRentEur > 0) {
      estimatedGrossYieldPercent =
        Math.round(((estimatedMonthlyRentEur * 12) / property.price) * 1000) / 10
    }
  }

  return {
    isRental: false,
    zoneName: matchedZone?.name || property.zone,
    zoneDescription: matchedZone?.description || null,
    demand: matchedZone?.demand || null,
    popularFor,
    listingPricePerSqm,
    benchmarkPricePerSqm,
    benchmarkLabel,
    deltaPercent,
    positioningTone: tone,
    positioningBadge: badge,
    positioningSummary: summary,
    trendPercent,
    weeklySeries,
    estimatedMonthlyRentEur,
    estimatedGrossYieldPercent,
  }
}

function describePositioning(
  deltaPercent: number | null,
  zoneName: string,
  isRental: boolean,
): { tone: MarketPositioningTone; badge: string; summary: string } {
  if (deltaPercent === null) {
    return {
      tone: 'aligned',
      badge: 'Reper în curs de actualizare',
      summary: `Compară oferta cu tranzacțiile recente și evoluția zonei ${zoneName}.`,
    }
  }

  if (deltaPercent <= -5) {
    return {
      tone: 'under',
      badge: `${deltaPercent}% sub reperul zonei`,
      summary: isRental
        ? `Chiria pe m² este poziționată competitiv față de ofertele similare din ${zoneName}.`
        : `Prețul pe m² este sub media curentă a segmentului din ${zoneName}, oferind o poziționare competitivă la achiziție.`,
    }
  }

  if (deltaPercent <= 6) {
    const prefix = deltaPercent > 0 ? `+${deltaPercent}%` : `${deltaPercent}%`
    return {
      tone: 'aligned',
      badge: deltaPercent === 0 ? 'La nivelul mediei zonei' : `${prefix} față de media zonei`,
      summary: isRental
        ? `Chiria solicitată este aliniată cu nivelul curent al pieței din ${zoneName}.`
        : `Oferta este aliniată cu media curentă a pieței din ${zoneName} pentru acest tip de proprietate.`,
    }
  }

  return {
    tone: 'premium',
    badge: `+${deltaPercent}% segment premium`,
    summary: isRental
      ? `Poziționare superioară mediei zonei ${zoneName}, specifică proprietăților renovate recent sau complet utilate.`
      : `Poziționare peste media standard din ${zoneName}, specifică proprietăților cu finisaje superioare, vedere deschisă sau arhitectură rară.`,
  }
}

export function calculateSaleScenario(input: SaleScenarioInput): SaleScenarioResult {
  const price = Math.max(0, input.price)
  const clampedDownPct = Math.min(80, Math.max(5, input.downPaymentPercent))
  const clampedYears = Math.min(35, Math.max(5, input.loanYears))
  const clampedRate = Math.min(15, Math.max(0, input.annualInterestRate))

  const downPaymentEur = Math.round(price * (clampedDownPct / 100))
  const loanAmountEur = Math.max(0, price - downPaymentEur)
  const monthlyRate = clampedRate / 100 / 12
  const totalMonths = clampedYears * 12

  let monthlyPaymentRaw = 0
  if (loanAmountEur > 0 && totalMonths > 0) {
    if (monthlyRate > 0) {
      const factor = Math.pow(1 + monthlyRate, totalMonths)
      monthlyPaymentRaw = (loanAmountEur * (monthlyRate * factor)) / (factor - 1)
    } else {
      monthlyPaymentRaw = loanAmountEur / totalMonths
    }
  }

  const monthlyPaymentEur = Math.round(monthlyPaymentRaw)
  const totalLoanCostEur = Math.round(monthlyPaymentRaw * totalMonths)
  const totalInterestEur = Math.max(0, totalLoanCostEur - loanAmountEur)

  // Orientative Romanian closing costs (notary progressive estimate + ANCPI 0.15% land registry fee)
  const notaryRate = price <= 150000 ? 0.0105 : price <= 400000 ? 0.0085 : 0.0072
  const notaryEstimateEur = price > 0 ? Math.max(450, Math.round(price * notaryRate)) : 0
  const ancpiFeeEur = price > 0 ? Math.max(60, Math.round(price * 0.0015)) : 0
  const closingCostsEur = notaryEstimateEur + ancpiFeeEur
  const totalUpfrontCashEur = downPaymentEur + closingCostsEur

  return {
    downPaymentEur,
    loanAmountEur,
    monthlyPaymentEur,
    totalLoanCostEur,
    totalInterestEur,
    notaryEstimateEur,
    ancpiFeeEur,
    closingCostsEur,
    totalUpfrontCashEur,
  }
}

export function calculateRentScenario(input: RentScenarioInput): RentScenarioResult {
  const monthlyRent = Math.max(0, Math.round(input.monthlyRent))
  const depositMonths = Math.min(3, Math.max(1, Math.round(input.depositMonths)))
  const contractMonths = Math.min(36, Math.max(6, Math.round(input.contractMonths)))

  const firstMonthRentEur = monthlyRent
  const securityDepositEur = monthlyRent * depositMonths
  const brokerageEstimateEur = input.includeBrokerageHalfMonth ? Math.round(monthlyRent * 0.5) : 0
  const moveInTotalEur = firstMonthRentEur + securityDepositEur + brokerageEstimateEur
  const contractTotalEur = monthlyRent * contractMonths

  return {
    firstMonthRentEur,
    securityDepositEur,
    brokerageEstimateEur,
    moveInTotalEur,
    contractTotalEur,
  }
}

export function getPropertyAiPrompts(property: Property): string[] {
  const rental = isRentalProperty(property)
  const priceLabel = formatPrice(property.price, property.currency)

  if (rental) {
    return [
      `Cum se poziționează chiria de ${priceLabel}/lună pentru ${property.areaSqm} m² în ${property.zone}?`,
      `Ce documente și clauze verificăm la închirierea proprietății „${property.title}”?`,
      `Arată-mi alte oferte de închiriere în ${property.zone} sau zone apropiate.`,
    ]
  }

  return [
    `Analizează prețul de ${priceLabel} (${property.areaSqm} m²) în ${property.zone} față de media zonei.`,
    `Calculează rata lunară la credit pentru ${priceLabel} cu avans 20% pe 25 ani.`,
    `Ce acte se verifică în Deal Room înainte de cumpărarea acestei proprietăți?`,
  ]
}
