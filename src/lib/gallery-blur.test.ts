import { describe, expect, it } from 'vitest'
import {
  alignBlurUrls,
  blurForImageUrl,
  hasAnyBlur,
  isBlurDataUrl,
  isBlurSchemaMissingError,
  sanitizeBlurUrls,
} from './gallery-blur'

const BLUR = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='

describe('isBlurDataUrl', () => {
  it('accepts small jpeg/webp data urls only', () => {
    expect(isBlurDataUrl(BLUR)).toBe(true)
    expect(isBlurDataUrl('data:image/png;base64,AAAA')).toBe(false)
    expect(isBlurDataUrl('https://example.com/x.jpg')).toBe(false)
    expect(isBlurDataUrl(null)).toBe(false)
    expect(isBlurDataUrl(`data:image/jpeg;base64,${'A'.repeat(9000)}`)).toBe(false)
  })
})

describe('sanitizeBlurUrls', () => {
  it('pads/truncates to gallery length and nulls junk', () => {
    expect(sanitizeBlurUrls([BLUR, 'junk'], 3)).toEqual([BLUR, null, null])
    expect(sanitizeBlurUrls(null, 2)).toEqual([null, null])
    expect(sanitizeBlurUrls([BLUR, BLUR, BLUR], 1)).toEqual([BLUR])
  })
})

describe('alignBlurUrls / hasAnyBlur', () => {
  it('aligns by url, remote photos stay null', () => {
    const aligned = alignBlurUrls(['a', 'https://x/y.jpg'], { a: BLUR })
    expect(aligned).toEqual([BLUR, null])
    expect(hasAnyBlur(aligned)).toBe(true)
    expect(hasAnyBlur([null, null])).toBe(false)
  })
})

describe('blurForImageUrl', () => {
  it('looks up by gallery index, absent stays undefined', () => {
    const gallery = ['cover.jpg', 'b.jpg']
    const blurs = [BLUR, null]
    expect(blurForImageUrl(gallery, blurs, 'cover.jpg')).toBe(BLUR)
    expect(blurForImageUrl(gallery, blurs, 'b.jpg')).toBeUndefined()
    expect(blurForImageUrl(gallery, blurs, 'other.jpg')).toBeUndefined()
    expect(blurForImageUrl(gallery, undefined, 'cover.jpg')).toBeUndefined()
  })
})

describe('isBlurSchemaMissingError', () => {
  it('matches only the blur column', () => {
    expect(
      isBlurSchemaMissingError({ message: 'column properties.gallery_blur_urls does not exist' }),
    ).toBe(true)
    expect(isBlurSchemaMissingError({ message: 'permission denied' })).toBe(false)
  })
})
