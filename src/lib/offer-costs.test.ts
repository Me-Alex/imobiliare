import { describe, expect, it } from 'vitest'
import {
  buildOfferCalculatorUrl,
  commissionAmount,
  computeAcquisition,
  computeMonthlyOwnership,
  computeOfferScenarios,
  EMPTY_OFFER_INPUT,
  offerInputFromProperty,
  parseOfferParams,
  serializeOfferParams,
  type OfferCostsInput,
} from './offer-costs'
import type { Property } from './types'

function input(overrides: Partial<OfferCostsInput> = {}): OfferCostsInput {
  return { ...EMPTY_OFFER_INPUT, ...overrides }
}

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

describe('computeAcquisition partial totals', () => {
  it('empty fees stay unknown and the total is partial, never price-as-total', () => {
    const summary = computeAcquisition(input({ askingPrice: 150000 }))
    expect(summary.knownTotal).toBe(150000)
    expect(summary.isPartial).toBe(true)
    expect(summary.unknownLabels).toContain('Taxe notariale')
    expect(summary.unknownLabels.some((l) => l.includes('carte funciară'))).toBe(true)
    expect(summary.unknownLabels.some((l) => l.includes('ANEVAR'))).toBe(true)
    expect(summary.lines.find((l) => l.key === 'notar')?.amount).toBeNull()
  })

  it('fully entered costs produce a complete total', () => {
    const summary = computeAcquisition(
      input({
        askingPrice: 100000,
        commissionPercent: 2,
        notary: 1000,
        landBook: 200,
        evaluation: 150,
        bankFees: 300,
        insuranceUpfront: 100,
        otherUpfront: 50,
      }),
    )
    expect(summary.isPartial).toBe(false)
    expect(summary.unknownLabels).toEqual([])
    expect(summary.knownTotal).toBe(100000 + 2000 + 1000 + 200 + 150 + 300 + 100 + 50)
  })

  it('a typed 0 is a known zero, distinct from unknown', () => {
    const summary = computeAcquisition(input({ askingPrice: 100000, notary: 0 }))
    expect(summary.lines.find((l) => l.key === 'notar')?.amount).toBe(0)
    expect(summary.unknownLabels).not.toContain('Taxe notariale')
  })

  it('no price at all yields no total and no mortgage', () => {
    const summary = computeAcquisition(input({ notary: 500 }))
    expect(summary.knownTotal).toBe(500)
    expect(summary.isPartial).toBe(true)
    expect(summary.mortgage).toBeNull()
    expect(summary.knownCashToClose).toBeNull()
  })

  it('cash to close is down payment plus known fees, partial when fees missing', () => {
    const summary = computeAcquisition(
      input({
        askingPrice: 100000,
        downPaymentPercent: 20,
        loanYears: 25,
        annualRatePercent: 5,
        notary: 1000,
      }),
    )
    expect(summary.mortgage?.downPayment).toBe(20000)
    expect(summary.knownCashToClose).toBe(21000)
    expect(summary.cashIsPartial).toBe(true)
  })
})

describe('commissionAmount', () => {
  it('percent applies to the offer price, not the asking price', () => {
    expect(
      commissionAmount(input({ askingPrice: 150000, offerPrice: 140000, commissionPercent: 2 })).amount,
    ).toBe(2800)
  })

  it('both percent and fixed is a conflict, treated as unknown', () => {
    const result = commissionAmount(
      input({ askingPrice: 150000, commissionPercent: 2, commissionFixed: 3000 }),
    )
    expect(result).toEqual({ amount: null, conflict: true })
    const summary = computeAcquisition(
      input({ askingPrice: 150000, commissionPercent: 2, commissionFixed: 3000 }),
    )
    expect(summary.commissionConflict).toBe(true)
    expect(summary.isPartial).toBe(true)
  })

  it('declared zero is known 0; undeclared is unknown', () => {
    expect(commissionAmount(input({ commissionDeclaredZero: true })).amount).toBe(0)
    expect(commissionAmount(input({})).amount).toBeNull()
  })
})

describe('computeOfferScenarios', () => {
  it('scenario math vs asking price', () => {
    const { scenarios } = computeOfferScenarios(
      input({ askingPrice: 200000, areaSqm: 80, offerPrice: 185000 }),
      { medianPricePerSqm: null, sample: 0 },
    )
    const minus10 = scenarios.find((s) => s.key === 'minus-10')
    expect(minus10?.price).toBe(180000)
    expect(minus10?.deltaVsAskingPercent).toBeCloseTo(-10)
    expect(minus10?.pricePerSqm).toBe(2250)
    const own = scenarios.find((s) => s.key === 'oferta-ta')
    expect(own?.deltaVsAskingPercent).toBeCloseTo(-7.5)
  })

  it('median comparison only with a credible sample; insufficient keeps n', () => {
    const insufficient = computeOfferScenarios(input({ askingPrice: 200000, areaSqm: 80 }), {
      medianPricePerSqm: 2400,
      sample: 2,
    })
    expect(insufficient.medianUsable).toBe(false)
    expect(insufficient.sample).toBe(2)
    expect(insufficient.medianImpliedPrice).toBeNull()
    expect(insufficient.scenarios.every((s) => s.deltaVsMedianPercent === null)).toBe(true)
    expect(insufficient.scenarios.some((s) => s.key === 'mediana-zonei')).toBe(false)

    const enough = computeOfferScenarios(input({ askingPrice: 200000, areaSqm: 80 }), {
      medianPricePerSqm: 2400,
      sample: 5,
    })
    expect(enough.medianUsable).toBe(true)
    expect(enough.medianImpliedPrice).toBe(192000)
    const asking = enough.scenarios.find((s) => s.key === 'cerut')
    expect(asking?.deltaVsMedianPercent).toBeCloseTo(((2500 - 2400) / 2400) * 100)
  })

  it('non-EUR listings never get an €/m² median comparison', () => {
    const result = computeOfferScenarios(
      input({ askingPrice: 900000, areaSqm: 80, currency: 'RON' }),
      { medianPricePerSqm: 2400, sample: 9 },
    )
    expect(result.medianUsable).toBe(false)
  })
})

describe('computeMonthlyOwnership', () => {
  it('mortgage plus known monthly costs, unknowns listed', () => {
    const withMortgage = input({
      askingPrice: 100000,
      downPaymentPercent: 20,
      loanYears: 25,
      annualRatePercent: 0,
      monthlyCosts: 150,
    })
    const summary = computeAcquisition(withMortgage)
    const monthly = computeMonthlyOwnership(withMortgage, summary.mortgage)
    // 80 000 / 300 months at 0% example rate.
    expect(monthly.mortgagePayment).toBeCloseTo(80000 / 300)
    expect(monthly.knownTotal).toBeCloseTo(80000 / 300 + 150)
    expect(monthly.isPartial).toBe(true)
    expect(monthly.unknownLabels.some((l) => l.includes('Asigurare'))).toBe(true)
  })

  it('without mortgage inputs there is no monthly total', () => {
    const monthly = computeMonthlyOwnership(input({ monthlyCosts: 150 }), null)
    expect(monthly.knownTotal).toBeNull()
    expect(monthly.knownMonthlyCosts).toBe(150)
    expect(monthly.isPartial).toBe(true)
  })
})

describe('offerInputFromProperty', () => {
  it('carries only declared commission and monthly costs', () => {
    const fromListing = offerInputFromProperty(
      prop({ commissionType: 'PERCENT', commissionPercent: 2, commissionPayer: 'BUYER', monthlyCosts: 180 }),
    )
    expect(fromListing.askingPrice).toBe(150000)
    expect(fromListing.commissionPercent).toBe(2)
    expect(fromListing.monthlyCosts).toBe(180)
    expect(fromListing.notary).toBeNull()
  })

  it('undeclared, shared, demo and cross-currency values stay unknown', () => {
    expect(offerInputFromProperty(prop()).commissionPercent).toBeNull()
    const shared = offerInputFromProperty(
      prop({ commissionType: 'PERCENT', commissionPercent: 2, commissionPayer: 'SHARED' }),
    )
    expect(shared.commissionPercent).toBeNull()
    expect(shared.commissionDeclaredZero).toBe(false)
    const demo = offerInputFromProperty(
      prop({ isDemo: true, commissionType: 'PERCENT', commissionPercent: 2, monthlyCosts: 100 }),
    )
    expect(demo.commissionPercent).toBeNull()
    expect(demo.monthlyCosts).toBeNull()
    const crossCurrency = offerInputFromProperty(
      prop({
        commissionType: 'FIXED',
        commissionAmount: 10000,
        commissionCurrency: 'RON',
        monthlyCosts: 900,
        monthlyCostsCurrency: 'RON',
      }),
    )
    expect(crossCurrency.commissionFixed).toBeNull()
    expect(crossCurrency.monthlyCosts).toBeNull()
  })

  it('seller-paid and fără comision are known buyer zeros', () => {
    expect(
      offerInputFromProperty(prop({ commissionType: 'PERCENT', commissionPercent: 2, commissionPayer: 'SELLER' }))
        .commissionDeclaredZero,
    ).toBe(true)
    expect(offerInputFromProperty(prop({ commissionType: 'NONE' })).commissionDeclaredZero).toBe(true)
  })
})

describe('URL state round-trip', () => {
  it('serializes Romanian params and parses them back', () => {
    const original = input({
      askingPrice: 150000,
      offerPrice: 142500,
      areaSqm: 60,
      commissionPercent: 2,
      notary: 1200,
      landBook: 250,
      evaluation: 180,
      downPaymentPercent: 15,
      loanYears: 30,
      annualRatePercent: 5.25,
      monthlyCosts: 200,
      program: 'noua-casa',
    })
    const params = serializeOfferParams(original)
    expect(params.get('pret')).toBe('150000')
    expect(params.get('oferta')).toBe('142500')
    expect(params.get('carte-funciara')).toBe('250')
    expect(params.get('program')).toBe('noua-casa')
    const parsed = parseOfferParams(params)
    expect({ ...EMPTY_OFFER_INPUT, ...parsed }).toEqual(original)
    expect(buildOfferCalculatorUrl(original)).toContain('/calculator-ipotecar?')
  })

  it('unknowns are omitted, invalid values are ignored, ranges enforced', () => {
    const params = serializeOfferParams(input({ askingPrice: 150000 }))
    expect(params.has('notar')).toBe(false)
    expect(params.has('comision-procent')).toBe(false)
    const parsed = parseOfferParams(
      new URLSearchParams('pret=abc&notar=-5&dobanda=99&ani=25.6&program=altceva&moneda=USD'),
    )
    expect(parsed.askingPrice).toBeUndefined()
    expect(parsed.notary).toBeUndefined()
    expect(parsed.annualRatePercent).toBeUndefined()
    expect(parsed.loanYears).toBe(26)
    expect(parsed.program).toBeUndefined()
    expect(parsed.currency).toBeUndefined()
  })
})
