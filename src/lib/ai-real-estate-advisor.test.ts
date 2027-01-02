import { describe, expect, it } from 'vitest'
import {
  buildMarketContextSummary,
  calculateMonthlyMortgage,
  generateGroundedRealEstateReply,
  type MarketSnapshot,
} from './ai-real-estate-advisor'

const SAMPLE_SNAPSHOT: MarketSnapshot = {
  zones: [
    { name: 'Floreasca', slug: 'floreasca', sector: 'Sector 1', avgPriceSqm: 3200, demand: 'Ridicată' },
    { name: 'Dorobanti', slug: 'dorobanti', sector: 'Sector 1', avgPriceSqm: 3800, demand: 'Foarte Ridicată' },
    { name: 'Militari', slug: 'militari', sector: 'Sector 6', avgPriceSqm: 1900, demand: 'Moderată' },
  ],
  properties: [
    {
      id: 'p1',
      title: 'Apartament Nou 3 Camere cu Balcon Mare',
      slug: 'apartament-nou-3-camere-floreasca',
      type: 'APARTMENT',
      transaction: 'SALE',
      price: 295000,
      currency: 'EUR',
      areaSqm: 92,
      rooms: 3,
      bathrooms: 2,
      zone: 'Floreasca',
      sector: 'Sector 1',
      featured: true,
    },
    {
      id: 'p2',
      title: 'Apartament 3 Camere Militari Residence',
      slug: 'apartament-3-camere-militari',
      type: 'APARTMENT',
      transaction: 'SALE',
      price: 148000,
      currency: 'EUR',
      areaSqm: 72,
      rooms: 3,
      bathrooms: 1,
      zone: 'Militari',
      sector: 'Sector 6',
      featured: false,
    },
    {
      id: 'p3',
      title: 'Apartament 2 Camere Închiriere Floreasca',
      slug: 'apartament-2-camere-inchiriere-floreasca',
      type: 'APARTMENT',
      transaction: 'RENT',
      price: 950,
      currency: 'EUR',
      areaSqm: 58,
      rooms: 2,
      bathrooms: 1,
      zone: 'Floreasca',
      sector: 'Sector 1',
      featured: false,
    },
  ],
}

describe('ai-real-estate-advisor', () => {
  it('computes monthly mortgage payments accurately', () => {
    const res = calculateMonthlyMortgage(200_000, 0.15, 30, 5.9)
    expect(res.downPayment).toBe(30_000)
    expect(res.loanAmount).toBe(170_000)
    expect(res.monthlyPayment).toBeGreaterThan(950)
    expect(res.monthlyPayment).toBeLessThan(1100)
  })

  it('recommends matching properties filtered by rooms and budget with direct links', () => {
    const out = generateGroundedRealEstateReply('Apartamente 3 camere sub 300.000 EUR', [], SAMPLE_SNAPSHOT)
    expect(out.reply).toContain('/proprietati/apartament-nou-3-camere-floreasca')
    expect(out.reply).toContain('/proprietati/apartament-3-camere-militari')
    expect(out.reply).not.toContain('apartament-2-camere-inchiriere-floreasca')
  })

  it('answers zone average price per sqm inquiries', () => {
    const out = generateGroundedRealEstateReply('Care sunt prețurile medii pe mp în Floreasca?', [], SAMPLE_SNAPSHOT)
    expect(out.reply).toContain('Floreasca')
    expect(out.reply).toContain('3.200')
    expect(out.reply).toContain('/analiza-piata')
  })

  it('estimates property value when zone and surface are provided', () => {
    const out = generateGroundedRealEstateReply('Cât valorează 80 mp în Floreasca?', [], SAMPLE_SNAPSHOT)
    expect(out.reply).toContain('Floreasca')
    expect(out.reply).toContain('/evaluare')
    expect(out.reply).toContain('EUR')
  })

  it('explains Romanian legal documents, GDPR, and 14-day withdrawal process', () => {
    const out = generateGroundedRealEstateReply('Ce acte și documente sunt necesare la cumpărare?', [], SAMPLE_SNAPSHOT)
    expect(out.reply).toContain('129/2019')
    expect(out.reply).toContain('14 zile')
    expect(out.reply).toContain('/termeni')
  })

  it('builds a market context summary string for LLM grounding', () => {
    const summary = buildMarketContextSummary(SAMPLE_SNAPSHOT)
    expect(summary).toContain('Floreasca: ~3.200 EUR/mp')
    expect(summary).toContain('/proprietati/apartament-nou-3-camere-floreasca')
  })
})
