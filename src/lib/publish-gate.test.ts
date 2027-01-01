import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createEmptyTrustFormFields } from './trust-fields'
import {
  assessPublishGate,
  publishGateInputFromForm,
  publishGateInputFromRow,
  type PublishGateInput,
} from './publish-gate'

const COMPLETE: PublishGateInput = {
  title: 'Apartament 3 camere în Floreasca',
  description:
    'Apartament luminos, compartimentat decomandat, cu balcon spre parc, centrală proprie, ' +
    'bucătărie utilată și acces rapid la metrou, școli și magazine. Se vinde cu loc de parcare.',
  type: 'Apartament',
  transaction: 'VANZARE',
  price: 210000,
  currency: 'EUR',
  areaSqm: 82,
  rooms: 3,
  zone: 'Floreasca',
  sector: 'Sector 1',
  address: 'Str. Aviator Popișteanu nr. 10',
  lat: 44.47,
  lng: 26.1,
  photoCount: 6,
  yearBuilt: 2008,
  trust: {
    responsibleName: 'Ana Ionescu',
    responsibleRole: 'AGENT',
    commissionType: 'NONE',
    energyClass: 'B',
    cadastreStatus: 'REGISTERED',
    documentsStatus: 'AVAILABLE',
    monthlyCosts: 450,
  },
  trustKnown: true,
}

describe('publish gate (Phase 104)', () => {
  it('passes a complete listing with no warnings', () => {
    const gate = assessPublishGate(COMPLETE)
    expect(gate.canPublish).toBe(true)
    expect(gate.blockers).toEqual([])
    expect(gate.warnings).toEqual([])
  })

  it('blocks missing photo, price and core data with reasons', () => {
    const gate = assessPublishGate({
      ...COMPLETE,
      photoCount: 0,
      price: 0,
      title: 'Scurt',
      description: 'Mic.',
    })
    expect(gate.canPublish).toBe(false)
    expect(gate.blockers.map((issue) => issue.id)).toEqual(
      expect.arrayContaining(['photos', 'price', 'title', 'description']),
    )
    expect(gate.summary).toContain('blocată')
  })

  it('warns on missing trust data instead of inventing it', () => {
    const gate = assessPublishGate({ ...COMPLETE, trust: {} })
    expect(gate.canPublish).toBe(true)
    expect(gate.warnings.map((issue) => issue.id)).toEqual(
      expect.arrayContaining([
        'trust-responsible',
        'trust-commission',
        'trust-energy',
        'trust-cadastre',
        'trust-documents',
        'trust-monthly-costs',
      ]),
    )
  })

  it('pre-migration trust is one honest unknown warning', () => {
    const gate = assessPublishGate({ ...COMPLETE, trust: null, trustKnown: false })
    expect(gate.warnings.map((issue) => issue.id)).toEqual(['trust-unknown'])
  })

  it('land needs no rooms/energy/year but still needs price and photo', () => {
    const gate = assessPublishGate({
      ...COMPLETE,
      type: 'Teren',
      rooms: null,
      yearBuilt: null,
      trust: { ...COMPLETE.trust, energyClass: null, monthlyCosts: null },
    })
    expect(gate.canPublish).toBe(true)
    expect(gate.warnings).toEqual([])
  })

  it('form adapter counts distinct photos and parses numbers', () => {
    const input = publishGateInputFromForm({
      title: COMPLETE.title,
      description: COMPLETE.description,
      type: 'Apartament',
      transaction: 'VANZARE',
      price: '210000',
      currency: 'EUR',
      areaSqm: '82,5',
      rooms: '3',
      zone: 'Floreasca',
      sector: 'Sector 1',
      address: COMPLETE.address,
      lat: 44.47,
      lng: 26.1,
      coverUrl: 'https://example.ro/1.jpg',
      galleryUrls: ['https://example.ro/1.jpg', 'https://example.ro/2.jpg'],
      yearBuilt: '2008',
      trust: createEmptyTrustFormFields(),
    })
    expect(input.photoCount).toBe(2)
    expect(input.areaSqm).toBe(82.5)
    expect(assessPublishGate(input).warnings.map((issue) => issue.id))
      .toContain('trust-responsible')
  })

  it('row adapter reads gallery JSON and snake_case trust columns', () => {
    const input = publishGateInputFromRow(
      {
        title: COMPLETE.title,
        description: COMPLETE.description,
        type: 'Apartament',
        transaction_type: 'VANZARE',
        price: 210000,
        currency: 'EUR',
        area_sqm: 82,
        rooms: 3,
        zone: 'Floreasca',
        sector: 'Sector 1',
        address: COMPLETE.address,
        lat: 44.47,
        lng: 26.1,
        cover_image_url: null,
        gallery_urls: JSON.stringify(['https://example.ro/1.jpg']),
        year_built: 2008,
        responsible_name: 'Ana Ionescu',
        responsible_role: 'AGENT',
        commission_type: 'NONE',
      },
      true,
    )
    expect(input.photoCount).toBe(1)
    const gate = assessPublishGate(input)
    expect(gate.canPublish).toBe(true)
    expect(gate.warnings.map((issue) => issue.id)).not.toContain('trust-responsible')
  })

  it('guard: create flow, admin flip and DB trigger all enforce the gate', () => {
    const create = readFileSync(
      path.join(process.cwd(), 'src/views/adauga-proprietate-page.tsx'),
      'utf8',
    )
    expect(create).toContain('assessPublishGate')
    const dashboard = readFileSync(
      path.join(process.cwd(), 'src/app/api/admin/dashboard/route.ts'),
      'utf8',
    )
    expect(dashboard).toContain('assessPublishGate')
    const migration = readFileSync(
      path.join(
        process.cwd(),
        'supabase/migrations/20270101010000_listing_publish_gate.sql',
      ),
      'utf8',
    )
    expect(migration).toContain('create or replace function')
    expect(migration).toContain('drop trigger if exists')
  })
})
