import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  responsiveImageAttrs,
  supabaseImageTransformsEnabled,
  transformedImageUrl,
} from './responsive-image'

const SUPABASE = 'https://abc.supabase.co/storage/v1/object/public/listing-photos/u1/a.jpg'

describe('responsive image variants (Phase 118)', () => {
  it('Supabase variants only when the operator enabled transformations', () => {
    expect(transformedImageUrl(SUPABASE, 384, { transformsEnabled: false })).toBeNull()
    expect(responsiveImageAttrs(SUPABASE, 'card', { transformsEnabled: false }))
      .toEqual({ src: SUPABASE, transformed: false, original: SUPABASE })
    const attrs = responsiveImageAttrs(SUPABASE, 'card', { transformsEnabled: true })
    expect(attrs.transformed).toBe(true)
    expect(attrs.srcSet).toContain('/storage/v1/render/image/public/listing-photos/u1/a.jpg?width=384')
    expect(attrs.srcSet).toContain('1080w')
    expect(attrs.sizes).toContain('33vw')
    expect(attrs.original).toBe(SUPABASE)
  })

  it('render URLs re-width, signed/other hosts and previews get nothing invented', () => {
    const render = 'https://abc.supabase.co/storage/v1/render/image/public/listing-photos/a.jpg?width=2000&token=x'
    expect(transformedImageUrl(render, 640, { transformsEnabled: true }))
      .toContain('width=640')
    expect(transformedImageUrl('https://example.com/a.jpg', 640, { transformsEnabled: true })).toBeNull()
    expect(transformedImageUrl('data:image/jpeg;base64,AAA', 640, { transformsEnabled: true })).toBeNull()
    expect(responsiveImageAttrs('/property-placeholder.svg', 'hero').srcSet).toBeUndefined()
  })

  it('demo Unsplash widths need no flag; flag parsing is strict', () => {
    const attrs = responsiveImageAttrs('https://images.unsplash.com/photo-1?auto=format', 'thumb')
    expect(attrs.srcSet).toContain('w=160')
    expect(attrs.srcSet).toContain('320w')
    expect(supabaseImageTransformsEnabled({ NEXT_PUBLIC_SUPABASE_IMAGE_TRANSFORMS: '1' })).toBe(true)
    expect(supabaseImageTransformsEnabled({ NEXT_PUBLIC_SUPABASE_IMAGE_TRANSFORMS: 'yes' })).toBe(false)
    expect(supabaseImageTransformsEnabled({})).toBe(false)
  })

  it('surfaces use variants and failed variants retry the original', () => {
    const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), 'utf8')
    expect(read('src/components/property/property-card.tsx')).toContain('variant="card"')
    expect(read('src/components/property/property-card.tsx')).not.toContain("from 'next/image'")
    expect(read('src/views/property-page.tsx')).toContain('variant="hero"')
    expect(read('src/components/dialogs/gallery-lightbox.tsx')).toContain('variant="lightbox"')
    const fallback = read('src/components/property/fallback-image.tsx')
    expect(fallback).toContain("stage: 'variant'")
    expect(fallback).toContain('srcSet={effectiveSrcSet}')
  })
})
