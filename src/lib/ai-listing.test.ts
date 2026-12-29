import { describe, expect, it } from 'vitest'
import { findUnprovidedClaims } from '@/lib/ai-listing'
import type { ListingInput } from '@/lib/ai-listing-types'

const input: ListingInput = {
  propertyType: 'Apartament',
  transaction: 'VANZARE',
  zone: 'Militari',
  city: 'București',
  rooms: 2,
  bathrooms: 1,
  surface: 50,
  price: 95_000,
  currency: 'EUR',
  features: ['Balcon'],
  tone: 'professional',
  language: 'ro',
  length: 'medium',
}

describe('findUnprovidedClaims', () => {
  it('allows features the owner provided', () => {
    expect(findUnprovidedClaims('Apartament cu balcon spațios în Militari.', input)).toEqual([])
  })

  it('flags invented features', () => {
    const text = 'Apartament renovat, cu parcare subterană, lift și vedere spre parc, la 5 minute de metrou.'
    expect(findUnprovidedClaims(text, input)).toEqual(
      expect.arrayContaining(['parcare', 'lift', 'vedere', 'metrou', 'renovat']),
    )
  })

  it('accepts claims present in owner highlights', () => {
    const withHighlights = { ...input, highlights: 'renovat în 2024, orientare sud' }
    expect(findUnprovidedClaims('Renovat recent, orientare sud.', withHighlights)).toEqual([])
  })
})
