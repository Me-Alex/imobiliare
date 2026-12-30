import { describe, expect, it } from 'vitest'
import { mortgageEstimate } from './listing-trust'
import {
  buildMortgageComparisonUrl,
  computeMortgageComparison,
  emptyComparison,
  emptyScenario,
  MAX_SCENARIOS,
  parseMortgageComparisonParams,
  sanitizeLabel,
  serializeMortgageComparisonParams,
  type MortgageComparisonInput,
  type MortgageScenarioInput,
} from './mortgage-comparison'

function scenario(overrides: Partial<MortgageScenarioInput> = {}): MortgageScenarioInput {
  return { ...emptyScenario(0), ...overrides }
}

/** Complete scenario: every fee/insurance line explicitly known. */
function complete(overrides: Partial<MortgageScenarioInput> = {}): MortgageScenarioInput {
  return scenario({
    annualRatePercent: 0,
    loanYears: 10,
    downPaymentPercent: 20,
    bankFeesUpfront: 500,
    insuranceUpfront: 200,
    otherUpfrontFees: 0,
    monthlyFees: 10,
    insuranceMonthly: 15,
    otherMonthlyFees: 0,
    ...overrides,
  })
}

function comparison(
  scenarios: MortgageScenarioInput[],
  overrides: Partial<MortgageComparisonInput> = {},
): MortgageComparisonInput {
  return { price: 100_000, currency: 'EUR', scenarios, baselineIndex: 0, ...overrides }
}

describe('computeMortgageComparison arithmetic', () => {
  it('complete 0% scenario: monthly, interest, credit cost and all-in total are exact', () => {
    const result = computeMortgageComparison(comparison([complete(), complete()]))
    const a = result.scenarios[0]
    expect(a?.isComplete).toBe(true)
    expect(a?.mortgage?.downPayment).toBe(20_000)
    expect(a?.mortgage?.loanAmount).toBe(80_000)
    expect(a?.knownMonthlyTotal).toBeCloseTo(80_000 / 120 + 25, 6)
    expect(a?.totalInterest).toBeCloseTo(0, 6)
    // Interest 0 + upfront 700 + monthly extras 25 × 120.
    expect(a?.knownCreditCost).toBeCloseTo(700 + 3_000, 6)
    // Price 100k + interest 0 + same fees/insurance.
    expect(a?.knownTotalCost).toBeCloseTo(100_000 + 3_700, 6)
    expect(a?.knownCashToClose).toBe(20_700)
    expect(a?.totalIsPartial).toBe(false)
  })

  it('reuses mortgageEstimate for a positive rate instead of re-deriving annuity math', () => {
    const result = computeMortgageComparison(
      comparison([complete({ annualRatePercent: 6, loanYears: 25 }), complete()]),
    )
    const expected = mortgageEstimate({
      price: 100_000,
      downPaymentPercent: 20,
      years: 25,
      annualRatePercent: 6,
    })
    expect(result.scenarios[0]?.mortgage).toEqual(expected)
    expect(result.scenarios[0]?.totalInterest).toBe(expected?.totalInterest)
  })

  it('monthly fees/insurance are charged for every month of that scenario term', () => {
    const short = complete({ loanYears: 10 })
    const long = complete({ loanYears: 20 })
    const result = computeMortgageComparison(comparison([short, long]))
    // Same monthly extras (25), double the months: +25 × 120.
    expect(
      (result.scenarios[1]?.knownCreditCost ?? 0) -
        (result.scenarios[0]?.knownCreditCost ?? 0),
    ).toBeCloseTo(3_000, 6)
  })
})

describe('computeMortgageComparison honesty rules', () => {
  it('empty input computes nothing — no default price, rate, term or fees', () => {
    const result = computeMortgageComparison(emptyComparison())
    expect(result.price).toBeNull()
    for (const entry of result.scenarios) {
      expect(entry.mortgage).toBeNull()
      expect(entry.knownMonthlyTotal).toBeNull()
      expect(entry.knownTotalCost).toBeNull()
      expect(entry.isComplete).toBe(false)
      expect(entry.unknownLabels.length).toBe(6)
    }
    expect(result.deltasVsBaseline[1]).toEqual({
      monthlyTotal: null,
      totalInterest: null,
      totalCost: null,
      cashToClose: null,
    })
  })

  it('unknown fees stay unknown: known totals are partial and list what is missing', () => {
    const partial = scenario({
      annualRatePercent: 5,
      loanYears: 25,
      downPaymentPercent: 20,
    })
    const result = computeMortgageComparison(comparison([partial, complete()]))
    const a = result.scenarios[0]
    expect(a?.mortgage).not.toBeNull()
    expect(a?.totalIsPartial).toBe(true)
    expect(a?.monthlyIsPartial).toBe(true)
    expect(a?.cashIsPartial).toBe(true)
    expect(a?.unknownLabels).toContain('Comisioane bancare la semnare')
    expect(a?.unknownLabels).toContain('Asigurare lunară')
    // Known total excludes the unknowns rather than counting them as 0
    // in a "complete" figure: it is exactly price + interest here.
    expect(a?.knownTotalCost).toBeCloseTo(100_000 + (a?.totalInterest ?? 0), 6)
  })

  it('explicit zeros are known zeros and complete the scenario', () => {
    const zeros = complete({
      bankFeesUpfront: 0,
      insuranceUpfront: 0,
      monthlyFees: 0,
      insuranceMonthly: 0,
    })
    const result = computeMortgageComparison(comparison([zeros, complete()]))
    expect(result.scenarios[0]?.isComplete).toBe(true)
    expect(result.scenarios[0]?.unknownLabels).toEqual([])
    expect(result.scenarios[0]?.knownTotalCost).toBeCloseTo(100_000, 6)
  })

  it('out-of-range input is an issue treated as unknown, never silently clamped', () => {
    const bad = complete({ annualRatePercent: 45, loanYears: 12.5, bankFeesUpfront: -10 })
    const result = computeMortgageComparison(comparison([bad, complete()]))
    const a = result.scenarios[0]
    expect(a?.mortgage).toBeNull()
    expect(a?.issues.some((issue) => issue.includes('Dobândă anuală'))).toBe(true)
    expect(a?.issues.some((issue) => issue.includes('număr întreg'))).toBe(true)
    expect(a?.unknownLabels).toContain('Comisioane bancare la semnare')
  })

  it('missing shared price blocks every mortgage but keeps fee unknowns visible', () => {
    const result = computeMortgageComparison(
      comparison([complete(), complete()], { price: null }),
    )
    expect(result.scenarios.every((entry) => entry.mortgage === null)).toBe(true)
    expect(result.scenarios[0]?.issues[0]).toContain('Prețul proprietății lipsește')
  })
})

describe('deltas versus the baseline scenario', () => {
  it('complete scenarios: deltas are scenario minus baseline, baseline itself is null', () => {
    const cheaper = complete({ bankFeesUpfront: 0, insuranceMonthly: 5 })
    const result = computeMortgageComparison(comparison([complete(), cheaper]))
    expect(result.deltasVsBaseline[0]).toEqual({
      monthlyTotal: null,
      totalInterest: null,
      totalCost: null,
      cashToClose: null,
    })
    const delta = result.deltasVsBaseline[1]
    expect(delta?.monthlyTotal).toBeCloseTo(-10, 6)
    expect(delta?.cashToClose).toBe(-500)
    // −500 upfront and −10/month × 120.
    expect(delta?.totalCost).toBeCloseTo(-1_700, 6)
    expect(delta?.totalInterest).toBeCloseTo(0, 6)
  })

  it('a partial side blocks monthly/total/cash deltas but not the interest delta', () => {
    const partial = scenario({
      annualRatePercent: 4,
      loanYears: 10,
      downPaymentPercent: 20,
    })
    const result = computeMortgageComparison(comparison([complete(), partial]))
    const delta = result.deltasVsBaseline[1]
    expect(delta?.monthlyTotal).toBeNull()
    expect(delta?.totalCost).toBeNull()
    expect(delta?.cashToClose).toBeNull()
    expect(delta?.totalInterest).toBeGreaterThan(0)
  })

  it('baseline can be a later scenario and deltas flip sign accordingly', () => {
    const pricier = complete({ bankFeesUpfront: 1_500 })
    const result = computeMortgageComparison(
      comparison([complete(), pricier], { baselineIndex: 1 }),
    )
    expect(result.baselineIndex).toBe(1)
    expect(result.scenarios[1]?.isBaseline).toBe(true)
    expect(result.deltasVsBaseline[0]?.totalCost).toBeCloseTo(-1_000, 6)
    expect(result.deltasVsBaseline[1]?.totalCost).toBeNull()
  })

  it('an out-of-range baseline index falls back to the first scenario', () => {
    const result = computeMortgageComparison(
      comparison([complete(), complete()], { baselineIndex: 9 }),
    )
    expect(result.baselineIndex).toBe(0)
  })

  it('more than MAX_SCENARIOS scenarios are capped, never ranked or reordered', () => {
    const many = Array.from({ length: MAX_SCENARIOS + 2 }, (_, i) =>
      complete({ label: `Oferta ${i + 1}`, bankFeesUpfront: i * 100 }),
    )
    const result = computeMortgageComparison(comparison(many))
    expect(result.scenarios).toHaveLength(MAX_SCENARIOS)
    expect(result.scenarios.map((entry) => entry.label)).toEqual([
      'Oferta 1',
      'Oferta 2',
      'Oferta 3',
      'Oferta 4',
    ])
  })
})

describe('labels', () => {
  it('default labels are neutral scenario names, user labels are trimmed and capped', () => {
    expect(emptyScenario(0).label).toBe('Scenariul A')
    expect(emptyScenario(1).label).toBe('Scenariul B')
    expect(sanitizeLabel('  Oferta   mea  ', 0)).toBe('Oferta mea')
    expect(sanitizeLabel('   ', 1)).toBe('Scenariul B')
    expect(sanitizeLabel('x'.repeat(80), 0)).toHaveLength(40)
  })
})

describe('URL state', () => {
  it('round-trips price, currency, baseline, labels and known zeros; unknowns omitted', () => {
    const input = comparison(
      [
        complete({ label: 'Oferta primită luni' }),
        scenario({ annualRatePercent: 6.25, loanYears: 30, bankFeesUpfront: 0 }),
        emptyScenario(2),
      ],
      { currency: 'RON', baselineIndex: 1 },
    )
    const params = serializeMortgageComparisonParams(input)
    expect(params.get('s2-comisioane')).toBe('0')
    expect(params.get('s2-asigurare-lunara')).toBeNull()
    expect(params.get('s1-eticheta')).toBe('Oferta primită luni')
    expect(params.get('baza')).toBe('2')
    const parsed = parseMortgageComparisonParams(params)
    expect(parsed).toEqual(input)
    expect(buildMortgageComparisonUrl(input)).toContain('#comparatie-credite')
  })

  it('empty comparison serializes to no params and parses back to two empty scenarios', () => {
    expect(serializeMortgageComparisonParams(emptyComparison()).toString()).toBe('')
    const parsed = parseMortgageComparisonParams(new URLSearchParams())
    expect(parsed.scenarios).toHaveLength(2)
    expect(parsed.price).toBeNull()
    expect(parsed.baselineIndex).toBe(0)
  })

  it('invalid and out-of-range params become unknown, not clamped values', () => {
    const parsed = parseMortgageComparisonParams(
      new URLSearchParams(
        'pret=-5&s1-dobanda=99&s1-ani=abc&s1-avans=20&s2-dobanda=5,5&baza=7',
      ),
    )
    expect(parsed.price).toBeNull()
    expect(parsed.scenarios[0]?.annualRatePercent).toBeNull()
    expect(parsed.scenarios[0]?.loanYears).toBeNull()
    expect(parsed.scenarios[0]?.downPaymentPercent).toBe(20)
    expect(parsed.scenarios[1]?.annualRatePercent).toBe(5.5)
    expect(parsed.baselineIndex).toBe(0)
  })

  it('legacy pret/avans/ani/dobanda link seeds price and scenario 1 only', () => {
    const parsed = parseMortgageComparisonParams(
      new URLSearchParams('pret=150000&avans=20&ani=25&dobanda=5.5'),
    )
    expect(parsed.price).toBe(150_000)
    expect(parsed.scenarios[0]).toMatchObject({
      annualRatePercent: 5.5,
      loanYears: 25,
      downPaymentPercent: 20,
      bankFeesUpfront: null,
    })
    expect(parsed.scenarios[1]).toEqual(emptyScenario(1))
  })

  it('scenario params beyond the second extend the list up to the cap', () => {
    const parsed = parseMortgageComparisonParams(
      new URLSearchParams('s4-dobanda=5&s5-dobanda=6'),
    )
    expect(parsed.scenarios).toHaveLength(MAX_SCENARIOS)
    expect(parsed.scenarios[3]?.annualRatePercent).toBe(5)
    expect(parsed.scenarios[3]?.label).toBe('Scenariul D')
  })
})
