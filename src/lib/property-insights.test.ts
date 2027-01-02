import { describe, expect, it } from 'vitest'
import type { MarketDataPoint, Property, Zone } from '@/lib/types'
import {
  calculateRentScenario,
  calculateSaleScenario,
  computeMarketPosition,
  formatFloorLabel,
  formatListingPricePerSqm,
  getAdaptivePropertyMetrics,
  getEffectivePricePerSqm,
  getPropertyAiPrompts,
  isRentalProperty,
  normalizePropertyTypeKey,
  zonesMatch,
} from './property-insights'

const baseSaleProperty: Property = {
  id: 'prop-dorobanti-1',
  title: 'Apartament Luxury 4 Camere cu Vedere spre Parc',
  slug: 'apartament-luxury-4-camere-dorobanti',
  description: 'Apartament premium în Dorobanți cu parcare subterană și smart home.',
  type: 'APARTMENT',
  transaction: 'SALE',
  price: 485000,
  currency: 'EUR',
  areaSqm: 128,
  rooms: 4,
  bathrooms: 2,
  floor: 3,
  yearBuilt: 1938,
  address: 'Strada Dr. Gheorghe Marinescu 15',
  zone: 'Dorobanti',
  sector: 'Sector 1',
  city: 'București',
  lat: 44.4601,
  lng: 26.0852,
  status: 'PUBLISHED',
  featured: true,
  coverUrl: 'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=800&q=80',
  galleryUrls: '[]',
  pricePerSqm: null,
  createdAt: '2026-07-01T10:00:00Z',
  updatedAt: '2026-07-15T10:00:00Z',
}

const sampleZones: Zone[] = [
  {
    id: 'z-1',
    name: 'Dorobanți',
    slug: 'dorobanti',
    sector: 'Sector 1',
    description: 'Zonă rezidențială de prestigiu lângă Parcul Kiseleff.',
    avgPriceSqm: 3800,
    demand: 'Foarte Ridicata',
    popularFor: '["Vile interbelice","Apartamente de lux"]',
    sortOrder: 1,
  },
]

const sampleMarketData: MarketDataPoint[] = [
  {
    id: 'm-1',
    zone: 'Dorobanti',
    type: 'APARTMENT',
    avgPriceSqm: 3750,
    avgAreaSqm: 95,
    totalListed: 24,
    soldCount: 7,
    week: '2026-W20',
  },
  {
    id: 'm-2',
    zone: 'Dorobanti',
    type: 'APARTMENT',
    avgPriceSqm: 3950,
    avgAreaSqm: 96,
    totalListed: 25,
    soldCount: 8,
    week: '2026-W27',
  },
]

describe('property-insights', () => {
  it('matches Bucharest zone names ignoring diacritics and Herăstrău/Herestrau variants', () => {
    expect(zonesMatch('Dorobanți', 'Dorobanti')).toBe(true)
    expect(zonesMatch('Herăstrău', 'Herestrau')).toBe(true)
    expect(zonesMatch('Floreasca', 'Pipera')).toBe(false)
  })

  it('normalizes legacy and canonical property types and transactions', () => {
    expect(normalizePropertyTypeKey('Apartament')).toBe('APARTMENT')
    expect(normalizePropertyTypeKey('Vila')).toBe('VILLA')
    expect(normalizePropertyTypeKey('Teren')).toBe('LAND')
    expect(normalizePropertyTypeKey('Spațiu comercial')).toBe('COMMERCIAL')
    expect(isRentalProperty({ transaction: 'RENT' })).toBe(true)
    expect(isRentalProperty({ transaction: 'Inchiriere' })).toBe(true)
    expect(isRentalProperty({ transaction: 'SALE' })).toBe(false)
  })

  it('computes fallback pricePerSqm when DB value is null and formats sale vs rental units cleanly', () => {
    expect(getEffectivePricePerSqm(baseSaleProperty)).toBe(3789.06)
    expect(formatListingPricePerSqm(baseSaleProperty)).toContain('/m²')
    expect(formatListingPricePerSqm(baseSaleProperty)).not.toContain('lună')

    const rentProp: Property = {
      ...baseSaleProperty,
      transaction: 'RENT',
      price: 1200,
      areaSqm: 65,
      pricePerSqm: null,
    }
    expect(formatListingPricePerSqm(rentProp)).toContain('lună')
  })

  it('formats Romanian floor labels and adapts hero metrics for LAND and COMMERCIAL listings', () => {
    expect(formatFloorLabel(0, 'APARTMENT')).toBe('Parter')
    expect(formatFloorLabel(4, 'APARTMENT')).toBe('Etaj 4')
    expect(formatFloorLabel(null, 'VILLA')).toBe('Individual (P+E)')
    expect(formatFloorLabel(null, 'LAND')).toBe('Teren intravilan')

    const landMetrics = getAdaptivePropertyMetrics({
      ...baseSaleProperty,
      type: 'LAND',
      rooms: 0,
      bathrooms: 0,
      floor: null,
      price: 200000,
      areaSqm: 500,
    })
    expect(landMetrics.map((m) => m.key)).toEqual(['area', 'sqmPrice', 'regime', 'location'])
  })

  it('computes accurate SALE market positioning, 12-week trend, and gross yield without mixing rental units', () => {
    const insight = computeMarketPosition(baseSaleProperty, sampleZones, sampleMarketData, [])
    expect(insight.isRental).toBe(false)
    expect(insight.zoneName).toBe('Dorobanți')
    expect(insight.benchmarkPricePerSqm).toBe(3950)
    expect(insight.deltaPercent).toBe(-4)
    expect(insight.positioningTone).toBe('aligned')
    expect(insight.trendPercent).toBe(5.3)
    expect(insight.popularFor).toEqual(['Vile interbelice', 'Apartamente de lux'])
    expect(insight.estimatedMonthlyRentEur).toBeGreaterThan(1500)
    expect(insight.estimatedGrossYieldPercent).toBeGreaterThan(4.5)
  })

  it('computes RENT positioning against peer rentals or implied rental yield instead of sale €/m²', () => {
    const rentListing: Property = {
      ...baseSaleProperty,
      id: 'rent-1',
      transaction: 'RENT',
      price: 1200,
      areaSqm: 65,
      pricePerSqm: 18.46,
    }
    const peerRental: Property = {
      ...baseSaleProperty,
      id: 'rent-2',
      transaction: 'RENT',
      price: 1400,
      areaSqm: 70,
      pricePerSqm: 20,
    }
    const insight = computeMarketPosition(rentListing, sampleZones, sampleMarketData, [peerRental])
    expect(insight.isRental).toBe(true)
    expect(insight.benchmarkPricePerSqm).toBe(20)
    expect(insight.deltaPercent).toBe(-8)
    expect(insight.positioningTone).toBe('under')
  })

  it('calculates SALE mortgage and Romanian notary + ANCPI closing costs accurately', () => {
    const scenario = calculateSaleScenario({
      price: 250000,
      downPaymentPercent: 20,
      loanYears: 25,
      annualInterestRate: 5.5,
    })
    expect(scenario.downPaymentEur).toBe(50000)
    expect(scenario.loanAmountEur).toBe(200000)
    expect(scenario.monthlyPaymentEur).toBe(1228)
    expect(scenario.notaryEstimateEur).toBe(2125)
    expect(scenario.ancpiFeeEur).toBe(375)
    expect(scenario.totalUpfrontCashEur).toBe(52500)
  })

  it('calculates RENT move-in budget and contract total accurately', () => {
    const scenario = calculateRentScenario({
      monthlyRent: 1200,
      depositMonths: 1,
      contractMonths: 12,
      includeBrokerageHalfMonth: true,
    })
    expect(scenario.firstMonthRentEur).toBe(1200)
    expect(scenario.securityDepositEur).toBe(1200)
    expect(scenario.brokerageEstimateEur).toBe(600)
    expect(scenario.moveInTotalEur).toBe(3000)
    expect(scenario.contractTotalEur).toBe(14400)
  })

  it('builds tailored Romanian AI consultant prompts for sale and rental listings', () => {
    const salePrompts = getPropertyAiPrompts(baseSaleProperty)
    expect(salePrompts).toHaveLength(3)
    expect(salePrompts[0]).toContain('Dorobanti')

    const rentPrompts = getPropertyAiPrompts({
      ...baseSaleProperty,
      transaction: 'RENT',
      price: 1200,
    })
    expect(rentPrompts[0]).toContain('chiria')
  })
})
