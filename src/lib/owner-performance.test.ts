import { describe, expect, it } from 'vitest'
import { analyzeOwnerProperty, ownerFeedbackText, ownerEventSummary } from './owner-performance'
import type { WorkspaceProperty } from './transaction-workspace'

const subject: WorkspaceProperty = { id: 'subject', title: 'Apartment', type: 'APARTMENT', city: 'București', zone: 'Centru', transaction_type: 'SALE', currency: 'EUR', price: 120000, area_sqm: 60 }
const comparables = ['a', 'b', 'c'].map(id => ({ ...subject, id, price: 90000 }))

describe('owner price comparison', () => {
  it('requires three real comparable properties instead of treating the subject price as market data', () => {
    for (const rows of [[], comparables.slice(0, 2)]) {
      expect(analyzeOwnerProperty(subject, rows)).toMatchObject({ hasComparison: false, marketAverage: null, adjustmentPercent: 0 })
    }
  })
  it('excludes different currencies, transactions, cities, zones and the subject itself', () => {
    const unrelated: WorkspaceProperty[] = [subject, { ...subject, id: 'a', price: 90000, currency: 'RON' }, { ...subject, id: 'b', price: 90000, transaction_type: 'RENT' }, { ...subject, id: 'c', price: 90000, city: 'Cluj' }, { ...subject, id: 'a2', price: 90000, zone: 'Nord' }]
    expect(analyzeOwnerProperty(subject, unrelated).comparableCount).toBe(0)
  })
  it('calculates from compatible listings and does not round low-value prices to zero', () => {
    expect(analyzeOwnerProperty(subject, comparables)).toMatchObject({ hasComparison: true, marketMedian: 1500, marketQ1: null, position: 'unknown', suggestedRange: null, adjustmentPercent: 15, recommendedPrice: 102000 })
    expect(analyzeOwnerProperty({ ...subject, transaction_type: 'RENT', price: 600 }, comparables.map(item => ({ ...item, transaction_type: 'RENT', price: 450 }))).recommendedPrice).toBe(510)
  })
  it('positions against median and quartiles once four comparables exist', () => {
    const spread = [60000, 90000, 120000, 180000].map((price, index) => ({ ...subject, id: `s${index}`, price }))
    // €/m²: 1000, 1500, 2000, 3000 -> median 1750, Q1 1375, Q3 2250; subject 2000 inside.
    expect(analyzeOwnerProperty(subject, spread)).toMatchObject({
      marketMedian: 1750, marketQ1: 1375, marketQ3: 2250,
      position: 'within-quartiles', suggestedRange: { min: 82500, max: 135000 },
    })
    expect(analyzeOwnerProperty({ ...subject, price: 240000 }, spread).position).toBe('above-quartiles')
    expect(analyzeOwnerProperty({ ...subject, price: 60000 }, spread).position).toBe('below-quartiles')
  })
  it('does not infer price positioning without a valid subject area', () => {
    expect(analyzeOwnerProperty({ ...subject, area_sqm: null }, comparables)).toMatchObject({ hasComparison: false, propertyPricePerSqm: null })
  })
})

it('distinguishes no decision from a declined viewing and preserves comments', () => {
  expect(ownerFeedbackText({ rating: 4, would_proceed: null })).toBe('Evaluare trimisă fără comentariu sau decizie.')
  expect(ownerFeedbackText({ would_proceed: false })).toContain('Nu dorește')
  expect(ownerFeedbackText({ would_proceed: true })).toContain('Interes confirmat')
  expect(ownerFeedbackText({ feedback: ' Bună lumină ', would_proceed: false })).toBe('Bună lumină')
})

it('translates known generated events without rewriting free text or unknown states', () => {
  expect(ownerEventSummary('Etapa a fost schimbată din OFFER în CONTRACT')).toBe('Etapă: Ofertă → Contract')
  expect(ownerEventSummary('Starea ofertei a fost actualizată în ACCEPTED')).toBe('Ofertă: Acceptată')
  expect(ownerEventSummary('Clientul a menționat OFFER')).toBe('Clientul a menționat OFFER')
  expect(ownerEventSummary('Starea ofertei a fost actualizată în FUTURE_STATUS')).toBe('Starea ofertei a fost actualizată în FUTURE_STATUS')
})
