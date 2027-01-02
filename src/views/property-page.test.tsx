// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PropertyPage } from './property-page'
import { useAppStore } from '@/store/use-app-store'
import type { MarketDataPoint, Property, Zone } from '@/lib/types'

const mockPropertySale: Property = {
  id: 'prop-dorobanti-sale',
  title: 'Apartament Luxury 4 Camere cu Vedere spre Parc',
  slug: 'apartament-luxury-4-camere-dorobanti',
  description: 'Apartament interbelic restaurat cu parchet de lemn masiv, lift și smart home.',
  type: 'APARTMENT',
  transaction: 'SALE',
  price: 485000,
  currency: 'EUR',
  areaSqm: 128,
  rooms: 4,
  bathrooms: 2,
  floor: 0,
  yearBuilt: 1938,
  address: 'Strada Dr. Gheorghe Marinescu 15',
  zone: 'Dorobanti',
  sector: 'Sector 1',
  city: 'București',
  lat: 44.4601,
  lng: 26.0852,
  status: 'PUBLISHED',
  featured: true,
  coverUrl: 'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=800&q=80',
  galleryUrls: JSON.stringify([
    'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=800&q=80',
    'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800&q=80',
    'https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?w=800&q=80',
  ]),
  pricePerSqm: 3789,
  virtualTour: {
    id: 'demo-tour-1',
    provider: 'NATIVE',
    status: 'PUBLISHED',
    title: 'Tur virtual demonstrativ',
    isDemo: true,
    entrySceneId: 's-1',
    scenes: [
      { id: 's-1', title: 'Living', imageUrl: '/demo/1.png', sortOrder: 0, initialYaw: 0, initialPitch: 0, initialFov: 100, hotspots: [] },
      { id: 's-2', title: 'Dormitor', imageUrl: '/demo/2.png', sortOrder: 1, initialYaw: 0, initialPitch: 0, initialFov: 100, hotspots: [] },
    ],
  },
  createdAt: '2026-07-01T10:00:00Z',
  updatedAt: '2026-07-15T10:00:00Z',
}

const mockZones: Zone[] = [
  {
    id: 'z-1',
    name: 'Dorobanți',
    slug: 'dorobanti',
    sector: 'Sector 1',
    description: 'Zonă exclusivistă lângă Parcul Kiseleff.',
    avgPriceSqm: 3800,
    demand: 'Foarte Ridicata',
    popularFor: '["Vile interbelice","Parcul Kiseleff"]',
    sortOrder: 1,
  },
]

const mockMarket: MarketDataPoint[] = [
  { id: 'm-1', zone: 'Dorobanti', type: 'APARTMENT', avgPriceSqm: 3720, avgAreaSqm: 95, totalListed: 20, soldCount: 6, week: '2026-W20' },
  { id: 'm-2', zone: 'Dorobanti', type: 'APARTMENT', avgPriceSqm: 3920, avgAreaSqm: 95, totalListed: 21, soldCount: 7, week: '2026-W27' },
]

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({ user: null, profile: null, session: null, loading: false }),
}))

vi.mock('@/hooks/use-coin-actions', () => ({
  useCoinActions: () => ({ onFavorite: vi.fn(), onUnfavorite: vi.fn() }),
}))

vi.mock('@/lib/transaction-workspace', () => ({
  recordPropertyView: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/components/panels/recently-viewed', () => ({
  RecentlyViewed: () => <div data-testid="recently-viewed" />,
}))

vi.mock('@/hooks/use-properties', () => ({
  useProperty: (_slug: string | null, initialData?: Property) => ({
    data: initialData ?? mockPropertySale,
    isLoading: false,
    isError: false,
  }),
  useProperties: () => ({ data: [mockPropertySale], isLoading: false, isError: false }),
  useZones: () => ({ data: mockZones, isLoading: false }),
  useMarketData: () => ({ data: mockMarket, isLoading: false }),
}))

describe('PropertyPage', () => {
  let root: Root
  let container: HTMLDivElement
  let queryClient: QueryClient

  beforeEach(() => {
    vi.stubGlobal('React', React)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    // Radix Slider uses ResizeObserver in jsdom
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    useAppStore.setState({
      chatOpen: false,
      pendingChatPrompt: null,
      favorites: [],
      compareList: [],
    })
    queryClient = new QueryClient()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it('server-renders full property HTML cleanly without window/SSR crashes', () => {
    const html = renderToString(
      <QueryClientProvider client={queryClient}>
        <PropertyPage initialSlug={mockPropertySale.slug} initialProperty={mockPropertySale} standalone />
      </QueryClientProvider>,
    )
    const cleanHtml = html.replace(/<!-- -->/g, '')
    expect(cleanHtml).toContain(mockPropertySale.title)
    expect(cleanHtml).toContain('Parter')
    expect(cleanHtml).toContain('Poziționare în piața din Dorobanți')
    expect(cleanHtml).not.toContain('openstreetmap.org/export/embed.html')
  })

  it('renders editorial sections, embeds 360° tour inline inside the gallery without a standalone page section, and opens contextual AI advisor', async () => {
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <PropertyPage initialSlug={mockPropertySale.slug} initialProperty={mockPropertySale} standalone />
        </QueryClientProvider>,
      )
    })

    expect(container.textContent).toContain('Apartament Luxury 4 Camere cu Vedere spre Parc')
    expect(container.textContent).toContain('Parter')
    expect(container.textContent).toContain('Poziționare în piața din Dorobanți')

    // Standalone #tur-virtual page section must not exist or occupy vertical space on the page
    expect(container.querySelector('#tur-virtual')).toBeNull()

    // Switching to 360° mode renders the virtual tour rooms inline inside #galerie-proprietate
    const gallerySection = container.querySelector('#galerie-proprietate')
    expect(gallerySection).toBeTruthy()
    const galleryTourToggle = Array.from(gallerySection!.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Tur 360°'),
    )
    expect(galleryTourToggle).toBeTruthy()

    await act(async () => {
      galleryTourToggle!.click()
    })

    expect(gallerySection!.textContent).toContain('Living')
    expect(gallerySection!.textContent).toContain('Dormitor')

    const aiAskButton = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Cere opinia consultantului AI'),
    )
    expect(aiAskButton).toBeTruthy()

    await act(async () => {
      aiAskButton!.click()
    })

    expect(useAppStore.getState().chatOpen).toBe(true)
    expect(useAppStore.getState().pendingChatPrompt).toContain(mockPropertySale.title)
  })

  it('adapts simulator and hero metrics for RENT properties', async () => {
    const rentProperty: Property = {
      ...mockPropertySale,
      id: 'prop-rent-1',
      transaction: 'RENT',
      price: 1200,
      areaSqm: 65,
      pricePerSqm: 18.46,
    }

    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <PropertyPage initialSlug={rentProperty.slug} initialProperty={rentProperty} standalone />
        </QueryClientProvider>,
      )
    })

    const simTab = Array.from(container.querySelectorAll('button[role="tab"]')).find((btn) =>
      btn.textContent?.includes('Simulator buget închiriere'),
    )
    expect(simTab).toBeTruthy()
    await act(async () => {
      (simTab as HTMLElement).click()
    })

    expect(container.textContent).toContain('Costuri inițiale la mutare și buget contractual')
    expect(container.textContent).toContain('Garanție returnabilă')
  })
})
