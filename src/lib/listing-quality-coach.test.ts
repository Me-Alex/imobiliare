import { describe, expect, it } from 'vitest'
import {
  buildListingQualityCoach,
  buildPhotoChecklist,
  parseAmenitiesInput,
  summarizeCoachPortfolio,
  type CoachPropertyRow,
} from './listing-quality-coach'
import { getPublishedPropertyQuality } from './property-publication-readiness'

const completeRow: CoachPropertyRow = {
  id: 'p1',
  slug: 'apartament-2-camere-titan',
  status: 'PUBLISHED',
  title: 'Apartament 2 camere Titan, lângă metrou',
  description: 'x'.repeat(200),
  type: 'Apartament',
  transaction_type: 'VANZARE',
  price: 95000,
  area_sqm: 54,
  rooms: 2,
  address: 'Str. Exemplu nr. 1',
  zone: 'Titan',
  city: 'București',
  lat: 44.42,
  lng: 26.15,
  cover_image_url: 'https://cdn.example/1.jpg',
  gallery_urls: [
    'https://cdn.example/1.jpg',
    'https://cdn.example/2.jpg',
    'https://cdn.example/3.jpg',
    'https://cdn.example/4.jpg',
    'https://cdn.example/5.jpg',
  ],
  amenities: ['parcare', 'lift', 'balcon', 'centrală'],
  year_built: 1985,
  virtual_tours: [{ status: 'PUBLISHED', provider: 'matterport' }],
  created_at: '2026-01-01T00:00:00.000Z',
}

describe('buildListingQualityCoach', () => {
  it('complete listing: full progress, no fix steps, groups sum to total', () => {
    const coach = buildListingQualityCoach(completeRow)
    expect(coach.passed).toBe(coach.total)
    expect(coach.quality.score).toBe(100)
    expect(coach.fixSteps).toEqual([])
    expect(coach.nextStep).toBeNull()
    expect(coach.groups.reduce((sum, group) => sum + group.total, 0)).toBe(coach.total)
    expect(coach.groups.every((group) => group.passed === group.total)).toBe(true)
    expect(coach.isDemoSuspect).toBe(false)
  })

  it('evidence quotes the real current values', () => {
    const coach = buildListingQualityCoach({
      ...completeRow,
      title: 'Scurt',
      description: 'y'.repeat(50),
      gallery_urls: ['https://cdn.example/1.jpg'],
      amenities: ['lift'],
    })
    const byId = new Map(coach.fixSteps.map((step) => [step.criterionId, step]))
    expect(byId.get('title-depth')?.evidence).toContain('5 din minimum 20')
    expect(byId.get('description-depth')?.evidence).toContain('50 din minimum 180')
    expect(byId.get('gallery-depth')?.evidence).toContain('1 din minimum 5')
    expect(byId.get('amenities')?.evidence).toContain('1 din minimum 4')
  })

  it('orders editable high-priority fixes first; non-editable stay listed with a note', () => {
    const coach = buildListingQualityCoach({
      ...completeRow,
      title: 'Scurt',
      lat: null,
      lng: null,
      virtual_tours: [],
    })
    expect(coach.fixSteps.map((step) => step.criterionId)).toEqual([
      'title-depth',
      'map-pin',
      'virtual-tour',
    ])
    expect(coach.nextStep?.target).toMatchObject({
      sectionId: 'edit-section-basic',
      fieldId: 'edit-title',
      editableInDialog: true,
    })
    const pin = coach.fixSteps.find((step) => step.criterionId === 'map-pin')
    expect(pin?.target.editableInDialog).toBe(false)
    expect(pin?.target.sectionId).toBeNull()
    expect(pin?.target.note).toContain('nu are editor de hartă')
  })

  it('map pin: null, empty, 0,0 and out-of-range coordinates do not pass', () => {
    for (const [lat, lng] of [
      [null, null],
      ['', ''],
      [0, 0],
      [91, 26],
      [44, 181],
      [undefined, 26],
    ] as const) {
      const quality = getPublishedPropertyQuality({ ...completeRow, lat, lng })
      expect(
        quality.criteria.find((criterion) => criterion.id === 'map-pin')?.passed,
      ).toBe(false)
    }
    const quality = getPublishedPropertyQuality({ ...completeRow, lat: '44.42', lng: '26.15' })
    expect(quality.criteria.find((criterion) => criterion.id === 'map-pin')?.passed).toBe(true)
  })

  it('unloaded amenities/gallery are stated as not loaded, not empty', () => {
    const { amenities: _amenities, gallery_urls: _gallery, ...rest } = completeRow
    const coach = buildListingQualityCoach(rest)
    const byId = new Map(coach.fixSteps.map((step) => [step.criterionId, step]))
    expect(byId.get('amenities')?.evidence).toContain('nu au fost încărcate')
    expect(byId.get('gallery-depth')?.evidence).toContain('nu a fost încărcată')
  })

  it('land passes rooms/year without inventing values', () => {
    const coach = buildListingQualityCoach({
      ...completeRow,
      type: 'Teren',
      rooms: 0,
      year_built: null,
    })
    expect(coach.fixSteps.map((step) => step.criterionId)).not.toContain('rooms')
    expect(coach.fixSteps.map((step) => step.criterionId)).not.toContain('year-built')
  })

  it('demo-suspect rows are labelled with reasons', () => {
    const coach = buildListingQualityCoach({
      ...completeRow,
      slug: 'studio-unirii',
      gallery_urls: ['https://images.unsplash.com/photo-1'],
      cover_image_url: 'https://images.unsplash.com/photo-1',
    })
    expect(coach.isDemoSuspect).toBe(true)
    expect(coach.demoReasons).toContain('slug din catalogul demo')
    expect(coach.demoReasons.join(' ')).toContain('Unsplash')
  })
})

describe('buildPhotoChecklist', () => {
  it('progress counts only verifiable items; dimensions/coverage stay unknown', () => {
    const checklist = buildPhotoChecklist(completeRow)
    expect(checklist.verifiablePassed).toBe(checklist.verifiableTotal)
    expect(checklist.unknownCount).toBe(2)
    const unknown = checklist.items.filter((item) => item.status === 'unknown')
    expect(unknown.map((item) => item.id)).toEqual(['dimensions', 'room-coverage'])
    expect(unknown[0]?.detail).toContain('1280×960')
    expect(unknown[0]?.detail).toContain('nu pot fi verificate')
  })

  it('flags duplicates, data URLs, insecure URLs and cover mismatch', () => {
    const checklist = buildPhotoChecklist({
      ...completeRow,
      cover_image_url: 'https://cdn.example/cover.jpg',
      gallery_urls: [
        'https://cdn.example/1.jpg',
        'https://cdn.example/1.jpg',
        'data:image/jpeg;base64,abc',
        'http://cdn.example/2.jpg',
      ],
    })
    const byId = new Map(checklist.items.map((item) => [item.id, item]))
    expect(byId.get('no-duplicates')?.status).toBe('fail')
    expect(byId.get('no-duplicates')?.detail).toContain('1 duplicat')
    expect(byId.get('stored-https')?.status).toBe('fail')
    expect(byId.get('stored-https')?.detail).toContain('data:')
    expect(byId.get('cover-first')?.status).toBe('fail')
    expect(byId.get('count-min')?.status).toBe('fail')
  })

  it('over the stored max and missing cover fail; unloaded gallery is unknown', () => {
    const many = buildPhotoChecklist({
      ...completeRow,
      gallery_urls: Array.from({ length: 16 }, (_, i) => `https://cdn.example/${i}.jpg`),
    })
    expect(many.items.find((item) => item.id === 'count-max')?.status).toBe('fail')

    const { gallery_urls: _gallery, cover_image_url: _cover, ...rest } = completeRow
    const unloaded = buildPhotoChecklist(rest)
    expect(unloaded.items.find((item) => item.id === 'gallery-loaded')?.status).toBe('unknown')
    expect(unloaded.items.find((item) => item.id === 'cover')?.status).toBe('fail')
    // Only the cover check is verifiable without a loaded gallery.
    expect(unloaded.verifiableTotal).toBe(1)
  })
})

describe('parseAmenitiesInput', () => {
  it('trims, de-duplicates case-insensitively and drops empties', () => {
    expect(parseAmenitiesInput(' lift, Parcare,,lift , balcon ')).toEqual([
      'lift',
      'Parcare',
      'balcon',
    ])
    expect(parseAmenitiesInput('')).toEqual([])
  })
})

describe('summarizeCoachPortfolio', () => {
  it('excludes demo suspects from aggregates and counts next fixes', () => {
    const summary = summarizeCoachPortfolio([
      completeRow,
      { ...completeRow, id: 'p2', title: 'Scurt' },
      { ...completeRow, id: 'p3', title: 'Alt' },
      { ...completeRow, id: 'p4', slug: 'vila-premium-baneasa', title: 'Scurt' },
    ])
    expect(summary.total).toBe(4)
    expect(summary.demoSuspect).toBe(1)
    expect(summary.assessed).toBe(3)
    expect(summary.complete).toBe(1)
    expect(summary.needingFix).toBe(2)
    expect(summary.topNextFixes[0]).toMatchObject({ criterionId: 'title-depth', count: 2 })
    expect(summary.averageScore).not.toBeNull()
  })

  it('empty portfolio has no invented average', () => {
    expect(summarizeCoachPortfolio([]).averageScore).toBeNull()
  })
})
