import { describe, expect, it } from 'vitest'
import {
  daysOnMarket,
  deriveTrustChecklist,
  documentsReadiness,
  mortgageEstimate,
  priceContext,
} from './listing-trust'
import type { Property } from './types'

function prop(overrides: Partial<Property> = {}): Property {
  return {
    id: 'p1',
    title: 'Apartament test',
    slug: 'apartament-test',
    description: '',
    type: 'Apartament',
    transaction: 'Vanzare',
    price: 150000,
    currency: 'EUR',
    areaSqm: 60,
    rooms: 2,
    bathrooms: 1,
    floor: 3,
    yearBuilt: 2000,
    address: 'Str. Test 1',
    zone: 'Militari',
    sector: 'Sector 6',
    city: 'București',
    lat: 44.43,
    lng: 26.03,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: 2500,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    ...overrides,
  }
}

describe('deriveTrustChecklist', () => {
  it('marks missing trust fields necompletat, never invents values', () => {
    const items = deriveTrustChecklist(prop())
    const byKey = Object.fromEntries(items.map((i) => [i.key, i]))
    expect(byKey.identitate?.status).toBe('necompletat')
    expect(byKey.comision?.status).toBe('necompletat')
    expect(byKey.costuri?.status).toBe('necompletat')
    expect(byKey.energie?.status).toBe('necompletat')
    expect(byKey.cadastru?.status).toBe('necompletat')
    expect(byKey.documente?.status).toBe('necompletat')
    expect(byKey['date-anunt']?.status).toBe('declarat')
    expect(byKey.pozitie?.status).toBe('declarat')
    for (const item of items) {
      expect(item.nextStep.length).toBeGreaterThan(0)
    }
  })

  it('demo listings get demo status everywhere, no verification implied', () => {
    const items = deriveTrustChecklist(prop({ isDemo: true }))
    expect(items.every((i) => i.status === 'demo')).toBe(true)
  })

  it('declared fields become declarat; verificat requires a date', () => {
    const declared = deriveTrustChecklist(
      prop({ commissionPercent: 2, energyClass: 'B' } as Partial<Property>),
    )
    const byKey = Object.fromEntries(declared.map((i) => [i.key, i]))
    expect(byKey.comision?.status).toBe('declarat')
    expect(byKey.comision?.detail).toContain('2%')
    expect(byKey.energie?.status).toBe('declarat')

    const verified = deriveTrustChecklist(
      prop({ energyClass: 'B', verifiedAt: '2026-12-15T00:00:00Z' } as Partial<Property>),
    )
    const energy = verified.find((i) => i.key === 'energie')
    expect(energy?.status).toBe('verificat')
    expect(energy?.detail).toContain('2026')
  })

  it('missing coordinates are necompletat', () => {
    const items = deriveTrustChecklist(prop({ lat: null, lng: null }))
    expect(items.find((i) => i.key === 'pozitie')?.status).toBe('necompletat')
  })
})

describe('daysOnMarket', () => {
  it('counts whole days, clamps future, null on invalid', () => {
    const now = new Date('2026-12-28T12:00:00Z')
    expect(daysOnMarket('2026-12-01T10:00:00Z', now)).toBe(27)
    expect(daysOnMarket('2026-12-28T11:00:00Z', now)).toBe(0)
    expect(daysOnMarket('2027-01-01T00:00:00Z', now)).toBe(0)
    expect(daysOnMarket('nu-e-data', now)).toBeNull()
  })
})

describe('priceContext', () => {
  it('computes delta vs zone median', () => {
    const ctx = priceContext(prop(), 2000, 5)
    expect(ctx?.ownPricePerSqm).toBe(2500)
    expect(ctx?.deltaPercent).toBeCloseTo(25)
    expect(ctx?.sample).toBe(5)
  })

  it('null for demo, rent, missing median, non-EUR', () => {
    expect(priceContext(prop({ isDemo: true }), 2000, 5)).toBeNull()
    expect(priceContext(prop({ transaction: 'Inchiriere' }), 2000, 5)).toBeNull()
    expect(priceContext(prop(), null, 0)).toBeNull()
    expect(priceContext(prop({ currency: 'RON' }), 2000, 5)).toBeNull()
    expect(priceContext(prop({ areaSqm: 0 }), 2000, 5)).toBeNull()
  })
})

describe('mortgageEstimate', () => {
  it('standard annuity math', () => {
    const est = mortgageEstimate({ price: 100000, downPaymentPercent: 20, years: 25, annualRatePercent: 6 })
    expect(est?.downPayment).toBe(20000)
    expect(est?.loanAmount).toBe(80000)
    // 80k, 6%/yr, 300 payments ≈ 515.44/mo
    expect(est?.monthlyPayment).toBeCloseTo(515.44, 1)
    expect(est?.totalInterest).toBeGreaterThan(70000)
  })

  it('zero rate divides evenly; clamps extremes; null on bad price', () => {
    const zero = mortgageEstimate({ price: 120000, downPaymentPercent: 0, years: 10, annualRatePercent: 0 })
    expect(zero?.monthlyPayment).toBe(1000)
    expect(zero?.totalInterest).toBe(0)
    const clamped = mortgageEstimate({ price: 100000, downPaymentPercent: 150, years: 99, annualRatePercent: 99 })
    expect(clamped?.downPayment).toBe(90000)
    expect(mortgageEstimate({ price: 0, downPaymentPercent: 20, years: 25, annualRatePercent: 5 })).toBeNull()
    expect(mortgageEstimate({ price: Number.NaN, downPaymentPercent: 20, years: 25, annualRatePercent: 5 })).toBeNull()
  })
})

describe('documentsReadiness', () => {
  it('sale vs rent document sets, status never assumed', () => {
    const sale = documentsReadiness(prop())
    expect(sale.map((d) => d.key)).toContain('land_registry_excerpt')
    expect(sale.every((d) => d.status === 'necompletat')).toBe(true)
    const rent = documentsReadiness(prop({ transaction: 'Inchiriere' }))
    expect(rent.map((d) => d.key)).toContain('rental_contract')
    const demo = documentsReadiness(prop({ isDemo: true }))
    expect(demo.every((d) => d.status === 'demo')).toBe(true)
  })
})
