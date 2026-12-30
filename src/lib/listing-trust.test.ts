import { describe, expect, it } from 'vitest'
import {
  daysOnMarket,
  declaredCommissionAmount,
  deriveTrustChecklist,
  documentsReadiness,
  mortgageEstimate,
  priceContext,
  rentalUpfrontCash,
  unknownPurchaseCosts,
  unknownRentCosts,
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

describe('Phase 5 declared trust fields', () => {
  const declared = () => prop({
    responsibleName: 'Ana Popescu',
    responsibleRole: 'AGENT',
    commissionType: 'PERCENT',
    commissionPercent: 2,
    commissionPayer: 'BUYER',
    monthlyCosts: 450,
    monthlyCostsCurrency: 'RON',
    energyClass: 'B',
    cadastreStatus: 'REGISTERED',
    cadastralNumber: '123456',
    documentsStatus: 'AVAILABLE',
    trustVerificationStatus: 'UNVERIFIED',
  })

  it('declared values light up as declarat with structured detail', () => {
    const items = deriveTrustChecklist(declared())
    const byKey = Object.fromEntries(items.map((i) => [i.key, i]))
    expect(byKey.identitate?.status).toBe('declarat')
    expect(byKey.identitate?.detail).toContain('Ana Popescu (agent)')
    expect(byKey.comision?.detail).toContain('2%')
    expect(byKey.comision?.detail).toContain('cumpărătorul')
    expect(byKey.costuri?.detail).toContain('450 RON')
    expect(byKey.energie?.detail).toContain('B')
    expect(byKey.cadastru?.detail).toContain('Intabulat')
    expect(byKey.documente?.status).toBe('declarat')
  })

  it('admin verification turns every declared item verificat, with date', () => {
    const items = deriveTrustChecklist(prop({
      ...declared(),
      trustVerificationStatus: 'VERIFIED',
      verifiedAt: '2026-12-20T00:00:00Z',
    }))
    for (const key of ['identitate', 'comision', 'costuri', 'energie', 'cadastru', 'documente']) {
      const item = items.find((i) => i.key === key)
      expect(item?.status).toBe('verificat')
      expect(item?.detail).toContain('2026')
    }
  })

  it('rejected verification stays declarat and says so', () => {
    const items = deriveTrustChecklist(prop({
      ...declared(),
      trustVerificationStatus: 'REJECTED',
      trustReviewedAt: '2026-12-21T00:00:00Z',
      verifiedAt: '2026-12-20T00:00:00Z',
    }))
    const commission = items.find((i) => i.key === 'comision')
    expect(commission?.status).toBe('declarat')
    expect(commission?.detail).toContain('respinsă')
  })

  it('fără comision is a declared value, not an absence', () => {
    const items = deriveTrustChecklist(prop({ commissionType: 'NONE' }))
    const commission = items.find((i) => i.key === 'comision')
    expect(commission?.status).toBe('declarat')
    expect(commission?.detail).toContain('Fără comision')
    expect(declaredCommissionAmount(prop({ commissionType: 'NONE' }))).toEqual({ amount: 0, currency: 'EUR' })
  })

  it('unknown-cost lists shrink when commission/costs are declared', () => {
    expect(unknownPurchaseCosts(prop()).join(' ')).toContain('Comision')
    const known = unknownPurchaseCosts(declared())
    expect(known.join(' ')).not.toContain('Comision')
    expect(known.join(' ')).not.toContain('Costuri lunare')
    expect(known.join(' ')).toContain('notariale')
    const rentKnown = unknownRentCosts(prop({ ...declared(), transaction: 'Inchiriere' }))
    expect(rentKnown.join(' ')).not.toContain('Întreținere')
    expect(rentKnown.join(' ')).toContain('Garanție')
    // Demo never shrinks: nothing in a demo listing is real data.
    expect(unknownPurchaseCosts(prop({ ...declared(), isDemo: true })).join(' ')).toContain('Comision')
  })

  it('declared commission amount is computed, never estimated when absent', () => {
    expect(declaredCommissionAmount(declared())).toEqual({ amount: 3000, currency: 'EUR' })
    expect(declaredCommissionAmount(prop())).toBeNull()
    expect(declaredCommissionAmount(prop({ ...declared(), isDemo: true }))).toBeNull()
  })

  it('documents readiness lights up only what declared fields cover', () => {
    const docs = documentsReadiness(declared())
    const byKey = Object.fromEntries(docs.map((d) => [d.key, d]))
    expect(byKey.energy_certificate?.status).toBe('declarat')
    expect(byKey.land_registry_excerpt?.status).toBe('declarat')
    expect(byKey.ownership_title?.status).toBe('declarat')
    expect(byKey.fiscal_certificate?.status).toBe('necompletat')
    expect(byKey.cadastral_plan?.status).toBe('necompletat')
  })
})


describe('rental trust (Phase 21)', () => {
  const rentProp = (overrides: Partial<Property> = {}) =>
    prop({ transaction: 'Inchiriere', price: 700, ...overrides })

  it('rental listings get rental checklist items, sale listings do not', () => {
    const rentKeys = deriveTrustChecklist(rentProp()).map((i) => i.key)
    expect(rentKeys).toContain('garantie')
    expect(rentKeys).toContain('contract-inchiriere')
    expect(rentKeys).toContain('utilitati')
    expect(rentKeys).toContain('mobilare')
    const saleKeys = deriveTrustChecklist(prop()).map((i) => i.key)
    expect(saleKeys).not.toContain('garantie')
    const missing = deriveTrustChecklist(rentProp()).find((i) => i.key === 'garantie')
    expect(missing?.status).toBe('necompletat')
  })

  it('declared rental terms show as declarat; demo stays demo', () => {
    const items = deriveTrustChecklist(rentProp({
      rentalDepositAmount: 0,
      rentalDepositCurrency: 'EUR',
      rentalAdvanceMonths: 1,
      rentalLeaseTermMonths: 12,
      rentalUtilitiesStatus: 'INCLUDED',
      rentalFurnishedStatus: 'FURNISHED',
      rentalPetsAllowed: false,
    }))
    const byKey = Object.fromEntries(items.map((i) => [i.key, i]))
    expect(byKey.garantie?.status).toBe('declarat')
    expect(byKey.garantie?.detail).toContain('Fără garanție')
    expect(byKey['contract-inchiriere']?.detail).toContain('12 luni')
    expect(byKey['contract-inchiriere']?.detail).toContain('neacceptate')
    expect(byKey.utilitati?.detail).toContain('incluse în chirie')
    expect(byKey.mobilare?.status).toBe('declarat')
    const demo = deriveTrustChecklist(rentProp({ isDemo: true, rentalDepositAmount: 700 }))
    expect(demo.find((i) => i.key === 'garantie')?.status).toBe('demo')
  })

  it('unknown rent costs shrink with declared deposit/utilities', () => {
    const known = unknownRentCosts(rentProp({
      rentalDepositAmount: 700,
      rentalDepositCurrency: 'EUR',
      rentalUtilitiesStatus: 'INCLUDED',
      commissionType: 'NONE',
    }))
    expect(known.join(' ')).not.toContain('Garanție')
    expect(known.join(' ')).not.toContain('Utilități')
    expect(known.join(' ')).not.toContain('Comision')
    // Întreținerea is still unknown: utilities included says nothing about it.
    expect(known.join(' ')).toContain('Întreținere')
  })

  it('upfront cash sums declared lines only and labels partial', () => {
    const partial = rentalUpfrontCash(rentProp({
      rentalDepositAmount: 700,
      rentalDepositCurrency: 'EUR',
    }))
    expect(partial.knownTotal).toBe(700)
    expect(partial.isPartial).toBe(true)
    expect(partial.unknownLabels.join(' ')).toContain('avans')

    const full = rentalUpfrontCash(rentProp({
      rentalDepositAmount: 700,
      rentalDepositCurrency: 'EUR',
      rentalAdvanceMonths: 1,
      commissionType: 'FIXED',
      commissionAmount: 350,
      commissionCurrency: 'EUR',
      commissionPayer: 'TENANT',
    }))
    expect(full.knownTotal).toBe(700 + 700 + 350)
    expect(full.isPartial).toBe(false)

    // Shared/landlord commission and other-currency deposit stay unknown.
    const shared = rentalUpfrontCash(rentProp({
      rentalDepositAmount: 3500,
      rentalDepositCurrency: 'RON',
      commissionType: 'PERCENT',
      commissionPercent: 50,
      commissionPayer: 'SHARED',
    }))
    expect(shared.knownTotal).toBeNull()
    expect(rentalUpfrontCash(rentProp({ isDemo: true, rentalDepositAmount: 700 })).knownTotal).toBeNull()
  })
})
