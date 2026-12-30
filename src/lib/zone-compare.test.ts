import { describe, expect, it } from 'vitest'
import {
  MAX_COMPARE_ZONES,
  buildZoneCompareUrl,
  buildZoneComparison,
  parseZoneCompareParam,
  selectCompareZones,
  summarizeZoneOsm,
  toggleZoneCompareSelection,
  type ZoneOsmApiResponse,
} from './zone-compare'
import type { Property, Zone } from './types'

const NOW = new Date('2026-12-28T12:00:00Z')

let seq = 0
function property(overrides: Partial<Property>): Property {
  seq += 1
  return {
    id: `p${seq}`,
    title: 'Anunț',
    slug: `anunt-${seq}`,
    description: '',
    type: 'APARTMENT',
    transaction: 'SALE',
    price: 100000,
    currency: 'EUR',
    areaSqm: 50,
    rooms: 2,
    bathrooms: 1,
    floor: 1,
    yearBuilt: 2000,
    address: '',
    zone: 'Militari',
    sector: 'Sector 6',
    city: 'București',
    lat: null,
    lng: null,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: null,
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    ...overrides,
  }
}

function zone(overrides: Partial<Zone>): Zone {
  return {
    id: overrides.slug ?? 'militari',
    name: 'Militari',
    slug: 'militari',
    sector: 'Sector 6',
    description: null,
    avgPriceSqm: 1900,
    demand: '',
    popularFor: '',
    sortOrder: 0,
    ...overrides,
  }
}

/** n sale listings in a zone at the given €/m² values (area 50 m²). */
function saleListings(zoneName: string, perSqm: number[]): Property[] {
  return perSqm.map((value) => property({ zone: zoneName, price: value * 50 }))
}

const MILITARI = zone({})
const TITAN = zone({ id: 'titan', name: 'Titan', slug: 'titan', sector: 'Sector 3' })
const DRUMUL = zone({ id: 'drumul-taberei', name: 'Drumul Taberei', slug: 'drumul-taberei' })

describe('selection parsing and URL', () => {
  it('parses, dedupes and rejects malformed slugs', () => {
    expect(parseZoneCompareParam('?compara=militari,titan,militari')).toEqual([
      'militari',
      'titan',
    ])
    expect(parseZoneCompareParam('?compara=../etc,ok-slug,a b')).toEqual(['ok-slug'])
    expect(parseZoneCompareParam('')).toEqual([])
    expect(parseZoneCompareParam('?altceva=militari')).toEqual([])
  })

  it('builds a capped shareable URL', () => {
    expect(buildZoneCompareUrl(['militari', 'titan'])).toBe(
      '/zone?compara=militari,titan#comparare-zone',
    )
    expect(buildZoneCompareUrl([])).toBe('/zone#comparare-zone')
    const many = ['a', 'b', 'c', 'd', 'e']
    expect(buildZoneCompareUrl(many)).toContain('compara=a,b,c,d#')
  })

  it('reports unknown and truncated slugs instead of dropping them', () => {
    const zones = [MILITARI, TITAN, DRUMUL, zone({ slug: 'a' }), zone({ slug: 'b' })]
    const selection = selectCompareZones(zones, ['titan', 'necunoscut', 'militari', 'drumul-taberei', 'a', 'b'])
    expect(selection.selected.map((z) => z.slug)).toEqual(['titan', 'militari', 'drumul-taberei', 'a'])
    expect(selection.unknownSlugs).toEqual(['necunoscut'])
    expect(selection.truncatedSlugs).toEqual(['b'])
    expect(selection.selected).toHaveLength(MAX_COMPARE_ZONES)
  })

  it('toggles within the cap', () => {
    expect(toggleZoneCompareSelection(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggleZoneCompareSelection(['a', 'b'], 'a')).toEqual(['b'])
    expect(toggleZoneCompareSelection(['a', 'b', 'c', 'd'], 'e')).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('buildZoneComparison', () => {
  it('keeps selection order (no ranking) and computes deltas with both n=', () => {
    const properties = [
      ...saleListings('Militari', [1800, 1900, 2000, 2100]),
      ...saleListings('Titan', [1400, 1500, 1600, 1700]),
    ]
    // Cheaper zone selected first: order must not flip to a ranking.
    const comparison = buildZoneComparison([TITAN, MILITARI], properties, NOW)
    expect(comparison.columns.map((c) => c.zone.slug)).toEqual(['titan', 'militari'])
    const [reference, second] = comparison.columns
    expect(reference?.isReference).toBe(true)
    expect(reference?.medianVsReference).toBeNull()
    expect(second?.evidence.medianPricePerSqm).toBe(1950)
    expect(second?.medianVsReference).toMatchObject({
      eurPerSqm: 400,
      sample: 4,
      referenceSample: 4,
      weakBasis: true,
    })
    expect(second?.medianVsReference?.percent).toBeCloseTo((400 / 1550) * 100)
    expect(comparison.platform).toEqual({ median: 1750, sample: 8 })
    expect(second?.medianVsPlatform?.eurPerSqm).toBe(200)
    expect(comparison.notes).toContainEqual({ code: 'small_sample', zoneSlug: 'militari' })
  })

  it('withholds the delta when either median is insufficient', () => {
    const properties = [
      ...saleListings('Militari', [1800, 1900, 2000]),
      ...saleListings('Titan', [1500, 1600]),
    ]
    const comparison = buildZoneComparison([MILITARI, TITAN], properties, NOW)
    const titan = comparison.columns[1]
    expect(titan?.evidence.medianPricePerSqm).toBeNull()
    expect(titan?.evidence.saleSample).toBe(2)
    expect(titan?.medianVsReference).toBeNull()
    expect(titan?.medianVsPlatform).toBeNull()
    expect(comparison.notes).toContainEqual({ code: 'insufficient_median', zoneSlug: 'titan' })
  })

  it('excludes demo listings from medians and counts them; demo zone labelled', () => {
    const properties = [
      ...saleListings('Militari', [1800, 1900, 2000]),
      property({ zone: 'Militari', price: 500000, isDemo: true }),
      ...saleListings('Titan', [1400, 1500, 1600]),
    ]
    const demoTitan = { ...TITAN, isDemo: true }
    const comparison = buildZoneComparison([MILITARI, demoTitan], properties, NOW)
    expect(comparison.columns[0]?.evidence.medianPricePerSqm).toBe(1900)
    expect(comparison.columns[0]?.evidence.demoListings).toBe(1)
    expect(comparison.notes).toContainEqual({
      code: 'demo_listings_excluded',
      zoneSlug: 'militari',
    })
    expect(comparison.notes).toContainEqual({ code: 'demo_zone', zoneSlug: 'titan' })
  })

  it('flags overlapping IQRs so a median gap is not sold as separation', () => {
    const properties = [
      ...saleListings('Militari', [1000, 1500, 2000, 2500, 3000]),
      ...saleListings('Titan', [1100, 1600, 2100, 2600, 3100]),
    ]
    const comparison = buildZoneComparison([MILITARI, TITAN], properties, NOW)
    expect(comparison.columns[1]?.iqrOverlapWithReference).toBe(true)
    expect(comparison.notes).toContainEqual({ code: 'iqr_overlap', zoneSlug: 'titan' })
  })

  it('reports no overlap when IQRs are disjoint, null below quartile floor', () => {
    const disjoint = buildZoneComparison(
      [MILITARI, TITAN],
      [
        ...saleListings('Militari', [3000, 3100, 3200, 3300]),
        ...saleListings('Titan', [1000, 1100, 1200, 1300]),
      ],
      NOW,
    )
    expect(disjoint.columns[1]?.iqrOverlapWithReference).toBe(false)

    const small = buildZoneComparison(
      [MILITARI, TITAN],
      [...saleListings('Militari', [1800, 1900, 2000]), ...saleListings('Titan', [1400, 1500, 1600])],
      NOW,
    )
    expect(small.columns[1]?.iqrOverlapWithReference).toBeNull()
    expect(small.columns[1]?.medianVsReference?.weakBasis).toBe(true)
  })

  it('notes a single zone and insufficient rent samples', () => {
    const comparison = buildZoneComparison(
      [MILITARI],
      saleListings('Militari', [1800, 1900, 2000]),
      NOW,
    )
    expect(comparison.notes).toContainEqual({ code: 'single_zone', zoneSlug: null })
    expect(comparison.notes).toContainEqual({ code: 'insufficient_rent', zoneSlug: 'militari' })
    expect(comparison.columns[0]?.evidence.medianRent).toBeNull()
  })

  it('never uses the orientative avgPriceSqm in deltas', () => {
    const inflated = { ...TITAN, avgPriceSqm: 9999 }
    const comparison = buildZoneComparison(
      [MILITARI, inflated],
      [...saleListings('Militari', [1800, 1900, 2000]), ...saleListings('Titan', [1400, 1500, 1600])],
      NOW,
    )
    expect(comparison.columns[1]?.medianVsReference?.eurPerSqm).toBe(-400)
  })
})

describe('summarizeZoneOsm', () => {
  const okResponse: ZoneOsmApiResponse = {
    status: 'ok',
    coordinatedListings: 7,
    fetchedAt: '2026-12-28T10:00:00Z',
    result: {
      radiusM: 1500,
      categories: [
        { key: 'metro', label: 'Metrou', count: 2, nearest: [{ name: 'Gorjului', distanceM: 400 }] },
        { key: 'tram', label: 'Tramvai', count: 0, nearest: [] },
        { key: 'bus', label: 'Autobuz', count: 5, nearest: [{ name: 'Lujerului', distanceM: 120 }] },
        { key: 'school', label: 'Școli', count: 3, nearest: [{ name: 'Școala 1', distanceM: 600 }] },
        { key: 'kindergarten', label: 'Grădinițe', count: 1, nearest: [{ name: 'Grădinița 2', distanceM: 800 }] },
        { key: 'park', label: 'Parcuri', count: 4, nearest: [{ name: 'Parcul Moghioroș', distanceM: 900 }] },
      ],
    },
  }

  it('summarises counts, total, nearest and basis', () => {
    const summary = summarizeZoneOsm(MILITARI, okResponse)
    expect(summary.status).toBe('ok')
    expect(summary.totalNamed).toBe(15)
    expect(summary.radiusM).toBe(1500)
    expect(summary.coordinatedListings).toBe(7)
    expect(summary.categories.find((c) => c.key === 'metro')).toMatchObject({
      count: 2,
      nearestName: 'Gorjului',
      nearestDistanceM: 400,
    })
    // A real zero stays zero — distinct from unavailable.
    expect(summary.categories.find((c) => c.key === 'tram')?.count).toBe(0)
  })

  it('keeps insufficient / unavailable / not-found explicit with null counts', () => {
    const insufficient = summarizeZoneOsm(MILITARI, {
      status: 'insufficient_listings',
      coordinatedListings: 1,
      minimumListings: 3,
    })
    expect(insufficient.status).toBe('insufficient_listings')
    expect(insufficient.coordinatedListings).toBe(1)
    expect(insufficient.totalNamed).toBeNull()
    expect(insufficient.categories.every((c) => c.count === null)).toBe(true)

    expect(summarizeZoneOsm(MILITARI, null).status).toBe('unavailable')
    expect(summarizeZoneOsm(MILITARI, { status: 'unavailable' }).status).toBe('unavailable')
    expect(summarizeZoneOsm(MILITARI, { status: 'zone_not_found' }).status).toBe('not_found')
  })

  it('degrades a malformed ok payload to unavailable, never zeroes', () => {
    expect(summarizeZoneOsm(MILITARI, { status: 'ok' }).status).toBe('unavailable')
    const partial: ZoneOsmApiResponse = {
      status: 'ok',
      result: { radiusM: 1500, categories: [okResponse.result!.categories[0]!] },
    }
    const summary = summarizeZoneOsm(MILITARI, partial)
    expect(summary.status).toBe('unavailable')
    expect(summary.categories.every((c) => c.count === null)).toBe(true)
  })

  it('never reports counts for a demo zone', () => {
    const summary = summarizeZoneOsm({ ...MILITARI, isDemo: true }, okResponse)
    expect(summary.status).toBe('demo')
    expect(summary.totalNamed).toBeNull()
  })
})
