import { describe, expect, it } from 'vitest'
import {
  buildRentVsBuyCalculatorUrl,
  computeRentVsBuy,
  EMPTY_RENT_VS_BUY_INPUT,
  parseRentVsBuyParams,
  rentVsBuyInputFromProperty,
  serializeRentVsBuyParams,
  type RentVsBuyInput,
} from './rent-vs-buy'
import type { Property } from './types'

const complete: RentVsBuyInput = {
  currency: 'EUR',
  horizonYears: 5,
  monthlyRent: 600,
  rentMonthlyCosts: 100,
  rentAnnualIncreasePercent: 0,
  rentDeposit: 600,
  rentCommission: 300,
  purchasePrice: 120000,
  downPaymentPercent: 20,
  loanYears: 25,
  annualRatePercent: 0,
  acquisitionCosts: 3000,
  ownershipMonthlyCosts: 150,
  annualAppreciationPercent: 0,
  sellingCosts: 2000,
}

function prop(overrides: Partial<Property> = {}): Property {
  return {
    id: 'p1',
    title: 'Apartament test',
    slug: 'apartament-test',
    description: '',
    type: 'Apartament',
    transaction: 'Inchiriere',
    price: 700,
    currency: 'EUR',
    areaSqm: 55,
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
    pricePerSqm: null,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    ...overrides,
  }
}

describe('computeRentVsBuy honesty rules', () => {
  it('empty input has no totals and no verdict — nothing is defaulted', () => {
    const summary = computeRentVsBuy(EMPTY_RENT_VS_BUY_INPUT)
    expect(summary.horizonYears).toBeNull()
    expect(summary.rent.knownTotal).toBeNull()
    expect(summary.buy.netCost).toBeNull()
    expect(summary.verdict).toBeNull()
    expect(summary.rent.unknownLabels.length).toBeGreaterThan(0)
    expect(summary.buy.unknownLabels.length).toBeGreaterThan(0)
  })

  it('without a horizon there are no totals even with every other input', () => {
    const summary = computeRentVsBuy({ ...complete, horizonYears: null })
    expect(summary.rent.knownTotal).toBeNull()
    expect(summary.buy.netCost).toBeNull()
    expect(summary.verdict).toBeNull()
  })

  it('unknown rent increase keeps the rent total partial and blocks the verdict', () => {
    const summary = computeRentVsBuy({ ...complete, rentAnnualIncreasePercent: null })
    // Flat-rent floor is still shown, labelled partial.
    expect(summary.rent.totalRent).toBe(600 * 12 * 5)
    expect(summary.rent.isPartial).toBe(true)
    expect(summary.rent.unknownLabels.join(' ')).toContain('Creștere anuală')
    expect(summary.verdict).toBeNull()
    expect(summary.difference).toBeNull()
  })

  it('unknown appreciation makes the buy net cost null, never partial', () => {
    const summary = computeRentVsBuy({ ...complete, annualAppreciationPercent: null })
    expect(summary.buy.resaleValue).toBeNull()
    expect(summary.buy.netCost).toBeNull()
    expect(summary.buy.isPartial).toBe(true)
    expect(summary.verdict).toBeNull()
  })

  it('deposit is reported separately and never added to the rent cost', () => {
    const withDeposit = computeRentVsBuy(complete)
    const biggerDeposit = computeRentVsBuy({ ...complete, rentDeposit: 5000 })
    expect(withDeposit.rent.deposit).toBe(600)
    expect(biggerDeposit.rent.knownTotal).toBe(withDeposit.rent.knownTotal)
  })
})

describe('computeRentVsBuy arithmetic', () => {
  it('complete inputs produce exact totals at 0% rate/increase/appreciation', () => {
    const summary = computeRentVsBuy(complete)
    // Rent: 600*60 + 100*60 + 300 = 42.300
    expect(summary.rent.knownTotal).toBe(42300)
    expect(summary.rent.isPartial).toBe(false)
    // Buy net: 120.000 + 3.000 + 0 interest + 150*60 − 120.000 + 2.000 = 14.000
    expect(summary.buy.netCost).toBe(14000)
    expect(summary.buy.isPartial).toBe(false)
    expect(summary.difference).toBe(42300 - 14000)
    expect(summary.verdict).toBe('buy-cheaper')
    // Loan 96.000 over 25y at 0%: 320/month, 60 payments = 19.200 principal.
    expect(summary.buy.principalRepaidInHorizon).toBeCloseTo(19200, 6)
    expect(summary.buy.remainingBalance).toBeCloseTo(76800, 6)
    expect(summary.buy.equityAtHorizon).toBeCloseTo(120000 - 76800 - 2000, 6)
    expect(summary.buy.knownCashToClose).toBe(24000 + 3000)
  })

  it('rent increase compounds yearly', () => {
    const summary = computeRentVsBuy({
      ...complete,
      horizonYears: 2,
      monthlyRent: 1000,
      rentAnnualIncreasePercent: 10,
    })
    expect(summary.rent.totalRent).toBeCloseTo(12000 + 13200, 6)
  })

  it('interest in horizon plus principal equals payments made', () => {
    const summary = computeRentVsBuy({ ...complete, annualRatePercent: 5.5 })
    expect(summary.buy.interestInHorizon).not.toBeNull()
    expect(
      (summary.buy.interestInHorizon ?? 0) + (summary.buy.principalRepaidInHorizon ?? 0),
    ).toBeCloseTo(summary.buy.paymentsInHorizon ?? 0, 4)
    expect(summary.buy.remainingBalance ?? 0).toBeGreaterThan(0)
    expect(summary.buy.remainingBalance ?? 0).toBeLessThan(96000)
  })

  it('horizon beyond the loan term stops payments at payoff', () => {
    const summary = computeRentVsBuy({ ...complete, horizonYears: 30, loanYears: 10 })
    expect(summary.buy.remainingBalance).toBeCloseTo(0, 4)
    expect(summary.buy.principalRepaidInHorizon).toBeCloseTo(96000, 4)
  })

  it('break-even year is the first year buy net cost reaches rent cost', () => {
    // At 0% everything: rent/year = 8.400 (+300 once), buy net/year =
    // 1.800 monthly costs + 5.000 one-offs spread — buy is already
    // cheaper cumulatively by year 1? rent y1 = 8.700, buy net y1 =
    // 3.000+1.800+2.000 = 6.800 → break-even year 1.
    expect(computeRentVsBuy(complete).breakEvenYear).toBe(1)
    // Expensive purchase, cheap rent: no break-even in horizon.
    const pricey = computeRentVsBuy({
      ...complete,
      monthlyRent: 300,
      purchasePrice: 300000,
      annualAppreciationPercent: -2,
    })
    expect(pricey.verdict).toBe('rent-cheaper')
    expect(pricey.breakEvenYear).toBeNull()
  })

  it('monthly snapshot is partial without monthly costs', () => {
    const summary = computeRentVsBuy({ ...complete, rentMonthlyCosts: null, ownershipMonthlyCosts: null })
    expect(summary.rent.knownMonthly).toBe(600)
    expect(summary.rent.monthlyIsPartial).toBe(true)
    expect(summary.buy.monthlyIsPartial).toBe(true)
  })
})

describe('rentVsBuyInputFromProperty', () => {
  it('rental listing seeds rent, declared deposit and costs', () => {
    const input = rentVsBuyInputFromProperty(prop({
      rentalDepositAmount: 700,
      rentalDepositCurrency: 'EUR',
      monthlyCosts: 450,
      monthlyCostsCurrency: 'EUR',
      rentalUtilitiesStatus: 'EXCLUDED',
      commissionType: 'NONE',
    }))
    expect(input.monthlyRent).toBe(700)
    expect(input.rentDeposit).toBe(700)
    expect(input.rentMonthlyCosts).toBe(450)
    expect(input.rentCommission).toBe(0)
    expect(input.horizonYears).toBeNull()
    expect(input.purchasePrice).toBeNull()
  })

  it('utilities included in rent: monthly costs are not double-counted', () => {
    const input = rentVsBuyInputFromProperty(prop({
      monthlyCosts: 450,
      monthlyCostsCurrency: 'EUR',
      rentalUtilitiesStatus: 'INCLUDED',
    }))
    expect(input.rentMonthlyCosts).toBeNull()
  })

  it('currency mismatches stay unknown, demo seeds nothing', () => {
    const mismatched = rentVsBuyInputFromProperty(prop({
      rentalDepositAmount: 3500,
      rentalDepositCurrency: 'RON',
      monthlyCosts: 450,
      monthlyCostsCurrency: 'RON',
    }))
    expect(mismatched.rentDeposit).toBeNull()
    expect(mismatched.rentMonthlyCosts).toBeNull()

    const demo = rentVsBuyInputFromProperty(prop({ isDemo: true, rentalDepositAmount: 700, rentalDepositCurrency: 'EUR' }))
    expect(demo).toEqual({ ...EMPTY_RENT_VS_BUY_INPUT, currency: 'EUR' })
  })

  it('sale listing seeds purchase price and ownership costs only', () => {
    const input = rentVsBuyInputFromProperty(prop({
      transaction: 'Vanzare',
      price: 150000,
      monthlyCosts: 500,
      monthlyCostsCurrency: 'EUR',
    }))
    expect(input.purchasePrice).toBe(150000)
    expect(input.ownershipMonthlyCosts).toBe(500)
    expect(input.monthlyRent).toBeNull()
    expect(input.annualRatePercent).toBeNull()
  })
})

describe('URL state', () => {
  it('round-trips known inputs and omits unknowns', () => {
    const params = serializeRentVsBuyParams({ ...complete, rentDeposit: null })
    expect(params.get('orizont')).toBe('5')
    expect(params.get('chirie')).toBe('600')
    expect(params.get('garantie')).toBeNull()
    const parsed = parseRentVsBuyParams(params)
    expect(parsed.horizonYears).toBe(5)
    expect(parsed.monthlyRent).toBe(600)
    expect(parsed.rentDeposit).toBeUndefined()
    expect(buildRentVsBuyCalculatorUrl(complete)).toContain('#chirie-sau-cumparare')
  })

  it('rejects out-of-range params instead of clamping silently', () => {
    const parsed = parseRentVsBuyParams(new URLSearchParams('orizont=99&dobanda=50&chirie=-5&avans=20'))
    expect(parsed.horizonYears).toBeUndefined()
    expect(parsed.annualRatePercent).toBeUndefined()
    expect(parsed.monthlyRent).toBeUndefined()
    expect(parsed.downPaymentPercent).toBe(20)
  })

  it('negative assumptions round-trip (rent can fall, prices can fall)', () => {
    const parsed = parseRentVsBuyParams(new URLSearchParams('crestere-chirie=-2&apreciere=-1,5'))
    expect(parsed.rentAnnualIncreasePercent).toBe(-2)
    expect(parsed.annualAppreciationPercent).toBe(-1.5)
  })
})
