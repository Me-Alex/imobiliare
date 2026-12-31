// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Property } from '@/lib/types'
import { ListingHistoryTimeline } from './listing-history-timeline'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

function property(patch: Partial<Property>): Property {
  return {
    id: 'prop-1',
    title: 'Apartament test',
    slug: 'apartament-test',
    description: '',
    type: 'Apartament',
    transaction: 'SALE',
    price: 95000,
    currency: 'EUR',
    areaSqm: 60,
    rooms: 2,
    bathrooms: 1,
    floor: 2,
    yearBuilt: 2000,
    address: 'Str. Test',
    zone: 'Test',
    sector: null,
    city: 'București',
    lat: null,
    lng: null,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: null,
    createdAt: '2026-11-01T10:00:00Z',
    publishedAt: '2026-11-02T10:00:00Z',
    updatedAt: '2026-11-02T10:00:00Z',
    priceHistory: [
      {
        id: 'h2',
        oldPrice: 100000,
        newPrice: 95000,
        currency: 'EUR',
        changedAt: '2026-12-10T10:00:00Z',
        source: 'update',
      },
      {
        id: 'h1',
        oldPrice: null,
        newPrice: 100000,
        currency: 'EUR',
        changedAt: '2026-11-01T10:00:00Z',
        source: 'initial',
      },
    ],
    ...patch,
  }
}

async function render(patch: Partial<Property>) {
  await act(async () => {
    root.render(<ListingHistoryTimeline property={property(patch)} />)
  })
  return container.textContent ?? ''
}

it('shows recorded events with n= and stated gaps', async () => {
  const text = await render({})
  expect(text).toContain('n=4 evenimente')
  expect(text).toContain('Preț modificat')
  expect(text).toContain('-5%')
  expect(text).toContain('Anunț publicat')
  expect(text).toContain('Ce nu știm din istoricul înregistrat')
  expect(text).toContain('nu sunt înregistrate')
})

it('demo listings show no timeline dates', async () => {
  const text = await render({ isDemo: true })
  expect(text).toContain('Anunț demonstrativ')
  expect(text).not.toContain('Preț modificat')
  expect(text).not.toContain('n=')
})

it('unavailable price history is explicit, not an empty timeline claim', async () => {
  const text = await render({ priceHistory: undefined, publishedAt: null })
  expect(text).toContain('Istoricul de preț nu este disponibil')
  expect(text).toContain('Data publicării nu este înregistrată separat')
  expect(text).toContain('Anunț creat în platformă')
})
