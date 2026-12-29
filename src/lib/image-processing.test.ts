import { describe, expect, it } from 'vitest'
import {
  aspectVerdict,
  chooseEncodeFormat,
  dataUrlByteSize,
  decideProcessing,
  fallbackSrcFor,
  hasExifMetadata,
  planBlurDimensions,
  planResize,
} from './image-processing'

function jpegWithExif(): Uint8Array {
  // SOI, APP1 (Exif), SOS
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, 0x00, 0x10,
    ...new TextEncoder().encode('Exif\0\0'),
    0, 0, 0, 0, 0, 0, 0, 0,
    0xff, 0xda,
  ])
}

function jpegWithoutExif(): Uint8Array {
  // SOI, APP0 (JFIF), SOS
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10,
    ...new TextEncoder().encode('JFIF\0'),
    0, 0, 0, 0, 0, 0, 0, 0, 0,
    0xff, 0xda,
  ])
}

function pngWithExif(): Uint8Array {
  const chunk = (type: string, payload: number[]) => [
    0, 0, 0, payload.length,
    ...new TextEncoder().encode(type),
    ...payload,
    0, 0, 0, 0,
  ]
  return new Uint8Array([
    0x89, ...new TextEncoder().encode('PNG'), 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk('IHDR', new Array(13).fill(0)),
    ...chunk('eXIf', [1, 2, 3, 4]),
    ...chunk('IEND', []),
  ])
}

function webpWithExif(): Uint8Array {
  const chunk = (fourcc: string, payload: number[]) => [
    ...new TextEncoder().encode(fourcc),
    payload.length, 0, 0, 0,
    ...payload,
    ...(payload.length % 2 ? [0] : []),
  ]
  const body = [
    ...new TextEncoder().encode('WEBP'),
    ...chunk('VP8 ', [1, 2, 3]),
    ...chunk('EXIF', [4, 5, 6, 7]),
  ]
  return new Uint8Array([
    ...new TextEncoder().encode('RIFF'),
    body.length, 0, 0, 0,
    ...body,
  ])
}

describe('hasExifMetadata', () => {
  it('detects JPEG APP1 Exif', () => {
    expect(hasExifMetadata(jpegWithExif())).toBe(true)
    expect(hasExifMetadata(jpegWithoutExif())).toBe(false)
  })
  it('detects PNG eXIf chunk', () => {
    expect(hasExifMetadata(pngWithExif())).toBe(true)
  })
  it('detects WebP EXIF chunk', () => {
    expect(hasExifMetadata(webpWithExif())).toBe(true)
  })
  it('returns false for truncated/unknown input', () => {
    expect(hasExifMetadata(new Uint8Array([1, 2, 3]))).toBe(false)
    expect(hasExifMetadata(new Uint8Array(32))).toBe(false)
  })
})

describe('planResize', () => {
  it('downscales the longest edge, preserving aspect', () => {
    expect(planResize(4000, 3000)).toEqual({ width: 1280, height: 960, resized: true })
    expect(planResize(1000, 2000)).toEqual({ width: 640, height: 1280, resized: true })
  })
  it('leaves in-budget images untouched and never upscales', () => {
    expect(planResize(1280, 960)).toEqual({ width: 1280, height: 960, resized: false })
    expect(planResize(640, 480)).toEqual({ width: 640, height: 480, resized: false })
  })
  it('plans tiny blur dimensions', () => {
    expect(planBlurDimensions(1280, 960)).toEqual({ width: 16, height: 12, resized: true })
  })
})

describe('aspectVerdict', () => {
  it('classifies landscape, portrait and extreme ratios', () => {
    expect(aspectVerdict(1280, 960)).toBe('ok')
    expect(aspectVerdict(960, 1280)).toBe('portrait')
    expect(aspectVerdict(4000, 500)).toBe('extreme')
    expect(aspectVerdict(500, 4000)).toBe('extreme')
    expect(aspectVerdict(0, 0)).toBe('unknown')
    expect(aspectVerdict(null, 960)).toBe('unknown')
  })
})

describe('decideProcessing', () => {
  const base = {
    mimeType: 'image/jpeg',
    byteSize: 200 * 1024,
    width: 1280,
    height: 960,
    hasExif: false,
  }
  it('keeps an in-budget EXIF-free original', () => {
    expect(decideProcessing(base).action).toBe('keep-original')
  })
  it('re-encodes to strip EXIF even when small', () => {
    const decision = decideProcessing({ ...base, hasExif: true })
    expect(decision.action).toBe('re-encode')
    expect(decision.reasons.join(' ')).toContain('EXIF')
  })
  it('re-encodes oversize dimensions, heavy files and odd formats', () => {
    expect(decideProcessing({ ...base, width: 4000 }).action).toBe('re-encode')
    expect(decideProcessing({ ...base, byteSize: 5 * 1024 * 1024 }).action).toBe('re-encode')
    expect(decideProcessing({ ...base, mimeType: 'image/gif' }).action).toBe('re-encode')
  })
})

describe('encode format + sizes + fallback', () => {
  it('chooses WebP only when the canvas really produced it', () => {
    expect(chooseEncodeFormat('data:image/webp;base64,AAA')).toBe('image/webp')
    expect(chooseEncodeFormat('data:image/png;base64,AAA')).toBe('image/jpeg')
  })
  it('estimates data URL byte size', () => {
    // "hello" base64 = aGVsbG8= (5 bytes)
    expect(dataUrlByteSize('data:image/jpeg;base64,aGVsbG8=')).toBe(5)
    expect(dataUrlByteSize('https://example.ro/x.jpg')).toBe(0)
  })
  it('falls back to the placeholder once, never loops', () => {
    expect(fallbackSrcFor('https://example.ro/broken.jpg')).toBe('/property-placeholder.svg')
    expect(fallbackSrcFor('/property-placeholder.svg')).toBeNull()
    expect(fallbackSrcFor('')).toBeNull()
  })
})
