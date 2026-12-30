// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { aggregateOffers, type OfferAnalyticsRow } from '@/lib/offer-analytics'
import { OfferAnalyticsCard } from './offer-analytics-card'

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

let seq = 0
function rows(count: number, status: string, ratio = 0.93): OfferAnalyticsRow[] {
  return Array.from({ length: count }, () => {
    seq += 1
    return {
      id: `o-${seq}`,
      property_id: 'prop-1',
      deal_id: `d-${seq}`,
      offer_kind: 'OFFER',
      offer_price: ratio * 100000,
      list_price: 100000,
      currency: 'EUR',
      status,
      created_at: '2026-12-01T10:00:00Z',
    }
  })
}

async function render(props: Partial<React.ComponentProps<typeof OfferAnalyticsCard>>) {
  const empty = aggregateOffers([])
  await act(async () => {
    root.render(
      <OfferAnalyticsCard
        selected={empty}
        portfolio={empty}
        selectedIsDemo={false}
        unavailable={false}
        truncated={false}
        {...props}
      />,
    )
  })
  return container.textContent ?? ''
}

it('empty state is explicit n=0 with no invented figures', async () => {
  const text = await render({})
  expect(text).toContain('n=0')
  expect(text).not.toContain('mediană 9')
})

it('below floors: counts show, median and acceptance share do not', async () => {
  const selected = aggregateOffers([...rows(2, 'ACCEPTED'), ...rows(1, 'REJECTED')])
  const text = await render({ selected, portfolio: selected })
  expect(text).toContain('date insuficiente pentru mediană')
  expect(text).toContain('n=3 negocieri')
  expect(text).toContain('nu este afișată încă')
  expect(text).toContain('Respinsă / închisă la acceptarea altei oferte')
})

it('at floors: median and deal-level acceptance with denominator', async () => {
  const selected = aggregateOffers([...rows(4, 'ACCEPTED', 0.95), ...rows(2, 'WITHDRAWN', 0.88)])
  const text = await render({ selected, portfolio: selected })
  expect(text).toContain('ofertă inițială mediană')
  expect(text).toContain('4 din n=6 negocieri încheiate (67%)')
  expect(text).toContain('nimic nu este publicat')
})

it('demo and unavailable states never show figures', async () => {
  const selected = aggregateOffers(rows(6, 'ACCEPTED'))
  expect(await render({ selected, selectedIsDemo: true })).toContain('suspect demo')
  expect(await render({ selected, unavailable: true })).toContain('nu este disponibilă')
})
