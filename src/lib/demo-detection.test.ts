import { describe, expect, it } from 'vitest'
import { isSuspectedDemo, suspectedDemoReasons } from './demo-detection'

describe('suspectedDemoReasons', () => {
  it('flags demo catalogue slugs, demo text, stock photos and old rows', () => {
    expect(suspectedDemoReasons({ slug: 'studio-unirii' })).toContain('slug din catalogul demo')
    expect(suspectedDemoReasons({ description: 'Apartament demonstrativ' })).toContain(
      'text marcat demonstrativ',
    )
    expect(
      suspectedDemoReasons({ cover_image_url: 'https://images.unsplash.com/photo-1' }),
    ).toContain('fotografii Unsplash (stoc)')
    expect(suspectedDemoReasons({ gallery_urls: ['https://images.unsplash.com/photo-2'] })).toContain(
      'fotografii Unsplash (stoc)',
    )
    expect(suspectedDemoReasons({ created_at: '2024-11-20T10:00:00Z' })).toContain(
      'creat înainte de 2025',
    )
  })

  it('does not flag an ordinary recent listing', () => {
    expect(
      isSuspectedDemo({
        slug: 'apartament-2-camere-dorobanti-123',
        title: 'Apartament 2 camere Dorobanți',
        description: 'Luminos, etaj 3.',
        cover_image_url: 'https://example.supabase.co/storage/v1/object/public/x.jpg',
        gallery_urls: [],
        created_at: '2026-12-01T10:00:00Z',
      }),
    ).toBe(false)
    expect(suspectedDemoReasons({})).toEqual([])
  })
})
