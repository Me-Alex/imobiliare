import { describe, expect, it } from 'vitest'
import {
  computeEnergyCostTransparency,
  type EnergyCostListingRow,
} from './energy-cost-transparency'

const NOW = new Date('2026-12-31T12:00:00Z')

function row(partial: Partial<EnergyCostListingRow>): EnergyCostListingRow {
  return {
    id: Math.random().toString(36).slice(2),
    zone: 'Floreasca',
    transaction: 'sale',
    status: 'PUBLISHED',
    ...partial,
  }
}

describe('computeEnergyCostTransparency', () => {
  it('counts demo/unpublished as excluded and keeps unknowns in the denominator', () => {
    const result = computeEnergyCostTransparency(
      [
        row({ energyClass: 'B', monthlyCosts: 450, monthlyCostsCurrency: 'RON' }),
        row({}),
        row({ isDemo: true, energyClass: 'A', monthlyCosts: 100, monthlyCostsCurrency: 'RON' }),
        row({ status: 'DRAFT', energyClass: 'A' }),
      ],
      NOW,
    )
    expect(result.eligible).toBe(2)
    expect(result.excludedDemo).toBe(1)
    expect(result.excludedUnpublished).toBe(1)
    expect(result.energy.declared).toBe(1)
    expect(result.energy.denominator).toBe(2)
    expect(result.energy.unknown).toBe(1)
    // Share hidden below the n<3 denominator floor; counts stay visible.
    expect(result.energy.declaredSharePercent).toBeNull()
    expect(result.monthlyCosts.unknown).toBe(1)
  })

  it('distributes declared classes A–G, counts invalid, hides shares below n<3 declared', () => {
    const few = computeEnergyCostTransparency(
      [row({ energyClass: 'a' }), row({ energyClass: 'H' }), row({ energyClass: 'A+' })],
      NOW,
    )
    expect(few.energy.declared).toBe(1)
    expect(few.energy.invalidClass).toBe(2)
    expect(few.energy.distribution.find((d) => d.energyClass === 'A')?.count).toBe(1)
    expect(few.energy.distribution.find((d) => d.energyClass === 'G')?.count).toBe(0)
    expect(few.energy.distribution.every((d) => d.sharePercent === null)).toBe(true)

    const many = computeEnergyCostTransparency(
      [
        row({ energyClass: 'A' }),
        row({ energyClass: 'B' }),
        row({ energyClass: 'B' }),
        row({ energyClass: 'C' }),
      ],
      NOW,
    )
    expect(many.energy.declaredSharePercent).toBe(100)
    expect(many.energy.distribution.find((d) => d.energyClass === 'B')?.sharePercent).toBe(50)
  })

  it('counts expired certificates as expired, never valid; missing/invalid expiry stays unknown', () => {
    const result = computeEnergyCostTransparency(
      [
        row({
          energyClass: 'B',
          energyCertificateNumber: 'CE-1',
          energyCertificateExpiresAt: '2026-12-30',
        }),
        row({
          energyClass: 'C',
          energyCertificateNumber: 'CE-2',
          energyCertificateExpiresAt: '2026-12-31',
        }),
        row({ energyClass: 'D', energyCertificateExpiresAt: 'nu-e-data' }),
        row({ energyCertificateNumber: 'CE-orphan' }),
        row({}),
      ],
      NOW,
    )
    expect(result.certificate.numberDeclared).toBe(3)
    expect(result.certificate.expiryDeclared).toBe(3)
    expect(result.certificate.expired).toBe(1)
    expect(result.certificate.notYetExpired).toBe(1)
    expect(result.certificate.invalidExpiry).toBe(1)
    expect(result.certificate.expiryUnknown).toBe(2)
    expect(result.certificate.numberWithoutClass).toBe(1)
  })

  it('monthly costs: per-currency medians, never mixed; missing currency and invalid counted', () => {
    const result = computeEnergyCostTransparency(
      [
        row({ monthlyCosts: 300, monthlyCostsCurrency: 'RON' }),
        row({ monthlyCosts: 450, monthlyCostsCurrency: 'ron' }),
        row({ monthlyCosts: 600, monthlyCostsCurrency: 'RON' }),
        row({ monthlyCosts: 100, monthlyCostsCurrency: 'EUR' }),
        row({ monthlyCosts: 0 }),
        row({ monthlyCosts: -50, monthlyCostsCurrency: 'RON' }),
        row({}),
      ],
      NOW,
    )
    // Declared = 3 RON + 1 EUR + declared 0 without currency; invalid excluded.
    expect(result.monthlyCosts.declared).toBe(5)
    expect(result.monthlyCosts.unknown).toBe(2)
    expect(result.monthlyCosts.missingCurrency).toBe(1)
    expect(result.monthlyCosts.invalidAmount).toBe(1)
    const ron = result.monthlyCosts.byCurrency.find((c) => c.currency === 'RON')
    expect(ron?.sample).toBe(3)
    expect(ron?.medianAmount).toBe(450)
    const eur = result.monthlyCosts.byCurrency.find((c) => c.currency === 'EUR')
    expect(eur?.sample).toBe(1)
    expect(eur?.medianAmount).toBeNull()
    expect(eur?.sufficient).toBe(false)
  })

  it('commission: NONE counts declared, percent/fixed medians separate, invalid stays unknown', () => {
    const result = computeEnergyCostTransparency(
      [
        row({ commissionType: 'NONE' }),
        row({ commissionType: 'PERCENT', commissionPercent: 2 }),
        row({ commissionType: 'PERCENT', commissionPercent: 2.5 }),
        row({ commissionType: 'PERCENT', commissionPercent: 3 }),
        row({ commissionType: 'FIXED', commissionAmount: 1500, commissionCurrency: 'EUR' }),
        row({ commissionType: 'FIXED', commissionAmount: 2000 }),
        row({ commissionType: 'PERCENT' }),
        row({ commissionType: 'ALTCEVA' }),
        row({}),
      ],
      NOW,
    )
    expect(result.commission.declared).toBe(6)
    expect(result.commission.unknown).toBe(3)
    expect(result.commission.none).toBe(1)
    expect(result.commission.percent.sample).toBe(3)
    expect(result.commission.percent.medianPercent).toBe(2.5)
    expect(result.commission.fixedMissingCurrency).toBe(1)
    expect(result.commission.invalidDeclared).toBe(2)
    const eur = result.commission.fixedByCurrency.find((c) => c.currency === 'EUR')
    expect(eur?.sample).toBe(1)
    expect(eur?.medianAmount).toBeNull()
  })

  it('distinguishes declared from verified (per listing, status + date required)', () => {
    const result = computeEnergyCostTransparency(
      [
        row({
          energyClass: 'B',
          monthlyCosts: 450,
          monthlyCostsCurrency: 'RON',
          trustVerificationStatus: 'VERIFIED',
          verifiedAt: '2026-12-20T00:00:00Z',
        }),
        row({ energyClass: 'C', trustVerificationStatus: 'VERIFIED' }),
        row({ energyClass: 'D', trustVerificationStatus: 'REJECTED', verifiedAt: '2026-12-20' }),
        row({}),
      ],
      NOW,
    )
    expect(result.verification.verified).toBe(1)
    expect(result.verification.notVerified).toBe(3)
    expect(result.energy.verifiedAmongDeclared).toBe(1)
    expect(result.monthlyCosts.verifiedAmongDeclared).toBe(1)
  })

  it('zone rows carry their own denominators; zone-less listings counted separately', () => {
    const result = computeEnergyCostTransparency(
      [
        row({ zone: 'Floreasca', energyClass: 'B', commissionType: 'NONE' }),
        row({ zone: 'floreasca', monthlyCosts: 400, monthlyCostsCurrency: 'RON' }),
        row({ zone: 'Titan' }),
        row({ zone: '  ' }),
      ],
      NOW,
    )
    expect(result.withoutZone).toBe(1)
    expect(result.zones).toHaveLength(2)
    const floreasca = result.zones[0]
    expect(floreasca?.eligible).toBe(2)
    expect(floreasca?.energy.declared).toBe(1)
    expect(floreasca?.energy.unknown).toBe(1)
    expect(floreasca?.monthlyCosts.declared).toBe(1)
    expect(floreasca?.commission.declared).toBe(1)
    expect(result.byTransaction).toEqual({ sale: 4, rent: 0, other: 0 })
  })

  it('empty catalogue: zero denominators, no invented figures', () => {
    const result = computeEnergyCostTransparency([], NOW)
    expect(result.eligible).toBe(0)
    expect(result.energy.declaredSharePercent).toBeNull()
    expect(result.monthlyCosts.byCurrency).toEqual([])
    expect(result.commission.percent.medianPercent).toBeNull()
    expect(result.zones).toEqual([])
  })
})
