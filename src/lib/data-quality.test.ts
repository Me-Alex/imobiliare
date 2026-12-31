import { describe, expect, it } from 'vitest'
import {
  addDismissal,
  applyDismissals,
  buildDataQualityReport,
  findDuplicatePairs,
  haversineMeters,
  missingTrustQueue,
  normalizeAddress,
  normalizePhotoUrl,
  parseDismissals,
  scoreDuplicatePair,
  serializeDismissals,
  staleQueue,
  titleSimilarity,
  trustCompleteness,
  type DataQualityProperty,
} from './data-quality'

const NOW = new Date('2026-12-29T12:00:00Z')

const row = (patch: Partial<DataQualityProperty>): DataQualityProperty => ({
  id: 'p1',
  title: 'Apartament 2 camere Floreasca luminos',
  slug: 'apartament-floreasca-1',
  description: 'Descriere reală, suficient de lungă pentru un anunț obișnuit.',
  status: 'PUBLISHED',
  price: 150000,
  currency: 'EUR',
  type: 'APARTMENT',
  transaction_type: 'VANZARE',
  area_sqm: 60,
  rooms: 2,
  floor: 3,
  address: 'Strada Aviatorilor 10',
  city: 'București',
  zone: 'Floreasca',
  lat: 44.46,
  lng: 26.1,
  cover_image_url: 'https://cdn.example.ro/a.jpg',
  gallery_urls: ['https://cdn.example.ro/a.jpg', 'https://cdn.example.ro/b.jpg'],
  owner_id: 'owner-1',
  agent_id: 'agent-1',
  published_at: '2026-12-01T10:00:00Z',
  created_at: '2026-11-30T10:00:00Z',
  updated_at: '2026-12-20T10:00:00Z',
  ...patch,
})

describe('normalization', () => {
  it('normalizes diacritics, punctuation and address abbreviations', () => {
    expect(normalizeAddress('Str. Aviatorilor, nr. 10')).toBe('strada aviatorilor numarul 10')
    expect(normalizeAddress('Șoseaua București-Ploiești 42')).toBe(
      'soseaua bucuresti ploiesti 42',
    )
  })

  it('photo identity ignores resize query params, rejects data URLs', () => {
    // Phase 62: canonical identity preserves path case (storage paths
    // are case-sensitive) and unifies storage public/render/signed
    // variants — see duplicate-depth.test.ts.
    expect(normalizePhotoUrl('https://CDN.example.ro/A.jpg?w=800')).toBe(
      'https://cdn.example.ro/A.jpg',
    )
    expect(normalizePhotoUrl('data:image/png;base64,xyz')).toBeNull()
    expect(normalizePhotoUrl('  ')).toBeNull()
  })

  it('title similarity and haversine are deterministic', () => {
    expect(titleSimilarity('Apartament Floreasca', 'Apartament Floreasca')).toBe(1)
    expect(titleSimilarity('Apartament Floreasca', 'Teren Pipera')).toBe(0)
    expect(haversineMeters({ lat: 44.46, lng: 26.1 }, { lat: 44.46, lng: 26.1 })).toBe(0)
    expect(
      haversineMeters({ lat: 44.46, lng: 26.1 }, { lat: 44.4605, lng: 26.1 }),
    ).toBeGreaterThan(50)
  })
})

describe('scoreDuplicatePair', () => {
  it('exact clone scores 100 (capped) with every signal listed', () => {
    const { score, signals } = scoreDuplicatePair(row({}), row({ id: 'p2', slug: 'alt-slug' }))
    expect(score).toBe(100)
    expect(signals.map((signal) => signal.id)).toEqual([
      'address',
      'coords',
      'photos',
      'price',
      'area',
      'title',
    ])
    expect(signals.every((signal) => signal.points > 0 && signal.detail.length > 0)).toBe(true)
  })

  it('same cadastral number is the strongest single signal', () => {
    const { score, signals } = scoreDuplicatePair(
      row({ cadastral_number: '123456-C1-U2', address: 'Strada A 1', lat: null, lng: null, gallery_urls: [], cover_image_url: null, price: 1, area_sqm: 10, title: 'Unu' }),
      row({ id: 'p2', cadastral_number: '123456-C1-U2', address: 'Strada B 2', lat: null, lng: null, gallery_urls: [], cover_image_url: null, price: 2, area_sqm: 99, title: 'Doi' }),
    )
    expect(signals).toHaveLength(1)
    expect(score).toBe(35)
  })

  it('different currency never earns price points; invalid coords earn none', () => {
    const { signals } = scoreDuplicatePair(
      row({ currency: 'EUR', lat: 0, lng: 0 }),
      row({ id: 'p2', currency: 'RON', lat: 0, lng: 0 }),
    )
    expect(signals.some((signal) => signal.id === 'price')).toBe(false)
    expect(signals.some((signal) => signal.id === 'coords')).toBe(false)
  })

  it('near price/area/title earn the lower tier', () => {
    const { signals } = scoreDuplicatePair(
      row({ address: null, lat: null, lng: null, gallery_urls: [], cover_image_url: null }),
      row({
        id: 'p2',
        address: null,
        lat: null,
        lng: null,
        gallery_urls: [],
        cover_image_url: null,
        price: 152000,
        area_sqm: 62,
        title: 'Apartament 2 camere Floreasca renovat',
      }),
    )
    const byId = Object.fromEntries(signals.map((signal) => [signal.id, signal.points]))
    expect(byId.price).toBe(8)
    expect(byId.area).toBe(5)
    expect(byId.title).toBe(5)
  })
})

describe('findDuplicatePairs', () => {
  it('queues clones, separates demo pairs, ignores closed rows', () => {
    const scan = findDuplicatePairs([
      row({}),
      row({ id: 'p2', slug: 'apartament-floreasca-2' }),
      row({ id: 'p3', slug: 'studio-unirii', title: 'Studio Unirii (demo)' }),
      row({ id: 'p4', slug: 'studio-unirii-2', title: 'Studio Unirii (demo)' }),
      row({ id: 'p5', status: 'SOLD' }),
      row({
        id: 'p6',
        title: 'Teren extravilan departe',
        address: 'Drumul Fermei 99',
        lat: 44.1,
        lng: 25.9,
        price: 40000,
        area_sqm: 900,
        gallery_urls: ['https://cdn.example.ro/teren.jpg'],
        cover_image_url: 'https://cdn.example.ro/teren.jpg',
      }),
    ])
    expect(scan.pairs.map((pair) => pair.key)).toEqual(['p1::p2'])
    expect(scan.pairs[0]?.band).toBe('strong')
    expect(scan.demoPairs.length).toBeGreaterThan(0)
    expect(scan.demoPairs.every((pair) => pair.demoSuspected)).toBe(true)
    expect(scan.scanned).toBe(5)
    expect(scan.truncated).toBe(false)
    expect(scan.pairsConsidered).toBe(10)
  })

  it('one signal alone never queues, even a shared address in same building', () => {
    const scan = findDuplicatePairs([
      row({ price: 100000, area_sqm: 40, title: 'Garsonieră etaj 1', gallery_urls: [], cover_image_url: null, lat: null, lng: null }),
      row({ id: 'p2', price: 300000, area_sqm: 120, title: 'Penthouse terasă mare', gallery_urls: [], cover_image_url: null, lat: null, lng: null }),
    ])
    expect(scan.pairs).toHaveLength(0)
  })

  it('scan limit truncates and is reported', () => {
    const rows = Array.from({ length: 5 }, (_, index) =>
      row({ id: `p${index}`, title: `Anunț distinct ${index}`, address: `Strada ${index}` }),
    )
    const scan = findDuplicatePairs(rows, { scanLimit: 3 })
    expect(scan.scanned).toBe(3)
    expect(scan.truncated).toBe(true)
    expect(scan.pairsConsidered).toBe(3)
  })
})

describe('dismissals (browser-local)', () => {
  it('hides only the exact fingerprint; an edit resurfaces the pair', () => {
    const scan = findDuplicatePairs([row({}), row({ id: 'p2', slug: 'x2' })])
    const pair = scan.pairs[0]
    expect(pair).toBeDefined()
    if (!pair) return
    const dismissals = addDismissal([], pair, NOW)
    expect(applyDismissals(scan.pairs, dismissals).visible).toHaveLength(0)
    expect(applyDismissals(scan.pairs, dismissals).dismissed).toHaveLength(1)

    const edited = findDuplicatePairs([
      row({}),
      row({ id: 'p2', slug: 'x2', updated_at: '2026-12-28T10:00:00Z' }),
    ])
    expect(applyDismissals(edited.pairs, dismissals).visible).toHaveLength(1)
  })

  it('parse is defensive and round-trips', () => {
    expect(parseDismissals(null)).toEqual([])
    expect(parseDismissals('not json')).toEqual([])
    expect(parseDismissals('[{"key":1},{"key":"a::b","fingerprint":"f","dismissedAt":"d"},{"key":"a::b","fingerprint":"g"}]')).toEqual([
      { key: 'a::b', fingerprint: 'f', dismissedAt: 'd' },
    ])
    const dismissals = [{ key: 'a::b', fingerprint: 'f', dismissedAt: 'd' }]
    expect(parseDismissals(serializeDismissals(dismissals))).toEqual(dismissals)
  })
})

describe('trustCompleteness / missingTrustQueue', () => {
  it('commission needs a value unless NONE; completeness is per group', () => {
    expect(trustCompleteness(row({})).percent).toBe(0)
    expect(trustCompleteness(row({ commission_type: 'PERCENT' })).missingLabels).toContain('Comision')
    expect(
      trustCompleteness(row({ commission_type: 'NONE' })).groups.find((g) => g.id === 'commission')
        ?.present,
    ).toBe(true)
    const full = trustCompleteness(
      row({
        responsible_name: 'Ana Agent',
        commission_type: 'PERCENT',
        commission_percent: 2,
        monthly_costs: 350,
        energy_class: 'B',
        cadastre_status: 'REGISTERED',
        documents_status: 'AVAILABLE',
        trust_verification_status: 'VERIFIED',
      }),
    )
    expect(full.percent).toBe(100)
    expect(full.verificationStatus).toBe('VERIFIED')
  })

  it('rental rows are also scored on declared rental terms, sale rows are not', () => {
    const rent = trustCompleteness(row({ transaction_type: 'INCHIRIERE' }))
    expect(rent.total).toBe(8)
    expect(rent.missingLabels).toContain('Garanție închiriere')
    const rentDeclared = trustCompleteness(row({
      transaction_type: 'RENT',
      rental_deposit_amount: 0,
      rental_utilities_status: 'INCLUDED',
    }))
    expect(rentDeclared.groups.find((g) => g.id === 'rentalDeposit')?.present).toBe(true)
    expect(rentDeclared.groups.find((g) => g.id === 'rentalTerms')?.present).toBe(true)
    expect(trustCompleteness(row({})).total).toBe(6)
  })

  it('queue sorts least complete first, published before draft, demo separated', () => {
    const queue = missingTrustQueue([
      row({ id: 'full', responsible_name: 'Ana', commission_type: 'NONE', monthly_costs: 1, energy_class: 'A', cadastre_status: 'REGISTERED', documents_status: 'AVAILABLE' }),
      row({ id: 'empty-draft', status: 'DRAFT', slug: 'empty-draft' }),
      row({ id: 'empty-published', slug: 'empty-published' }),
      row({ id: 'demo', slug: 'studio-unirii', title: 'Studio (demo)' }),
      row({ id: 'sold', status: 'SOLD', slug: 'sold' }),
    ])
    expect(queue.items.map((item) => item.propertyId)).toEqual(['empty-published', 'empty-draft'])
    expect(queue.demoItems.map((item) => item.propertyId)).toEqual(['demo'])
    expect(queue.completeCount).toBe(1)
    expect(queue.bands).toEqual({ none: 2, low: 0, partial: 0, complete: 1 })
    expect(queue.scanned).toBe(4)
  })
})

describe('staleQueue', () => {
  const old = row({ published_at: '2026-09-01T10:00:00Z', created_at: '2026-08-30T10:00:00Z' })

  it('old published with no demand in window is stale; recent demand rescues', () => {
    const queue = staleQueue(
      [old, row({ id: 'p2', slug: 'p2', published_at: '2026-09-01T10:00:00Z' }), row({ id: 'p3', slug: 'p3' })],
      [{ property_id: 'p2', created_at: '2026-12-20T10:00:00Z' }],
      [{ property_id: 'p1', requested_at: '2026-10-01T10:00:00Z' }],
      NOW,
    )
    expect(queue.items.map((item) => item.propertyId)).toEqual(['p1'])
    expect(queue.items[0]?.publishedAgeDays).toBeGreaterThanOrEqual(60)
    expect(queue.items[0]?.lastDemandAt).toBe('2026-10-01T10:00:00.000Z')
    expect(queue.items[0]?.ageBasis).toBe('published_at')
    expect(queue.publishedScanned).toBe(3)
  })

  it('viewing requests count as demand; created_at is the labelled fallback basis', () => {
    const queue = staleQueue(
      [row({ published_at: null, created_at: '2026-09-01T10:00:00Z' })],
      [],
      [{ property_id: 'p1', requested_at: '2026-12-28T10:00:00Z' }],
      NOW,
    )
    expect(queue.items).toHaveLength(0)

    const noDemand = staleQueue(
      [row({ published_at: null, created_at: '2026-09-01T10:00:00Z' })],
      [],
      [],
      NOW,
    )
    expect(noDemand.items[0]?.ageBasis).toBe('created_at')
    expect(noDemand.items[0]?.lastDemandAt).toBeNull()
    expect(noDemand.items[0]?.daysSinceDemand).toBeNull()
  })

  it('drafts, invalid dates and demo rows are handled separately; truncation flagged', () => {
    const queue = staleQueue(
      [
        row({ id: 'draft', status: 'DRAFT', slug: 'draft', published_at: '2026-01-01T10:00:00Z' }),
        row({ id: 'bad-date', slug: 'bad', published_at: 'not-a-date', created_at: 'also-bad' }),
        row({ id: 'demo', slug: 'studio-unirii', title: 'Studio (demo)', published_at: '2026-01-01T10:00:00Z' }),
      ],
      Array.from({ length: 200 }, (_, index) => ({
        property_id: `other-${index}`,
        created_at: '2026-12-01T10:00:00Z',
      })),
      [],
      NOW,
    )
    expect(queue.items).toHaveLength(0)
    expect(queue.demoItems.map((item) => item.propertyId)).toEqual(['demo'])
    expect(queue.invalidDateCount).toBe(1)
    expect(queue.demandScan.leadsTruncated).toBe(true)
    expect(queue.demandScan.appointmentsTruncated).toBe(false)
  })
})

describe('buildDataQualityReport', () => {
  it('combines queues with counts and demo separation', () => {
    const report = buildDataQualityReport(
      [
        row({ published_at: '2026-09-01T10:00:00Z' }),
        row({ id: 'p2', slug: 'clone', published_at: '2026-09-01T10:00:00Z' }),
      ],
      [],
      [],
      NOW,
    )
    expect(report.counts.duplicatePairs).toBe(1)
    expect(report.counts.strongDuplicatePairs).toBe(1)
    expect(report.counts.stale).toBe(2)
    expect(report.counts.missingTrust).toBe(2)
    expect(report.demoSuspectedCount).toBe(0)
    expect(report.duplicateClusters).toEqual([])
    expect(report.photoCoverage).toEqual({
      scanned: 2,
      withPhotoIdentity: 2,
      withBlurFingerprint: 0,
      insufficient: 0,
    })
    expect(report.demoPhotoCoverage.scanned).toBe(0)
  })
})
