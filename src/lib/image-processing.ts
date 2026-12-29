import {
  PHOTO_MAX_DIMENSION,
  PHOTO_WARN_MIN_WIDTH,
} from '@/lib/photo-standards'

/**
 * Client-side image processing decisions (Phase 7 slice 4).
 *
 * Pure logic only — canvas work lives in the uploader. The point is
 * that every upload gets an explicit, testable decision:
 *
 * - Re-encode (canvas) strips EXIF/GPS metadata, applies orientation,
 *   downscales to the photo standard and compresses. That is the safe
 *   default and what the uploader did before, unconditionally.
 * - Keeping the original bytes is allowed only when the image is
 *   already within dimension/byte budgets AND carries no EXIF — then
 *   re-encoding would only lose quality. EXIF presence is detected
 *   from the file bytes, never assumed.
 * - Blur placeholders are generated from the actual image at upload
 *   (tiny canvas). There is currently no column to store them in
 *   (gallery_urls is a string array), so they are used for the
 *   uploader preview only; the storage design is documented in
 *   docs/listing-photo-standards.md instead of being faked.
 */

/** Above this, re-encode even if dimensions fit (upload/storage cost). */
export const PHOTO_REENCODE_BYTE_THRESHOLD = 600 * 1024
/** Longest edge of the generated blur placeholder. */
export const BLUR_PLACEHOLDER_MAX_DIMENSION = 16
export const IMAGE_ENCODE_QUALITY = 0.8

export interface ResizePlan {
  width: number
  height: number
  resized: boolean
}

export function planResize(
  width: number,
  height: number,
  maxDimension: number = PHOTO_MAX_DIMENSION,
): ResizePlan {
  if (width <= 0 || height <= 0) return { width, height, resized: false }
  const longest = Math.max(width, height)
  if (longest <= maxDimension) return { width, height, resized: false }
  const scale = maxDimension / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    resized: true,
  }
}

export function planBlurDimensions(width: number, height: number): ResizePlan {
  return planResize(width, height, BLUR_PLACEHOLDER_MAX_DIMENSION)
}

export type AspectVerdict = 'ok' | 'portrait' | 'extreme' | 'unknown'

/**
 * Cards/detail crop to landscape (4:3-ish). Portrait photos lose most
 * of the frame; extreme panoramas/banners crop to a sliver. Guidance,
 * not a gate — same policy as photoDimensionVerdict.
 */
export function aspectVerdict(
  width: number | null | undefined,
  height: number | null | undefined,
): AspectVerdict {
  if (!width || !height || width <= 0 || height <= 0) return 'unknown'
  const ratio = width / height
  if (ratio > 3 || ratio < 1 / 3) return 'extreme'
  if (ratio < 1) return 'portrait'
  return 'ok'
}

export function isSmallPhoto(width: number | null | undefined): boolean {
  return Boolean(width && width > 0 && width < PHOTO_WARN_MIN_WIDTH)
}

function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > bytes.length) return false
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false
  }
  return true
}

/**
 * Detect EXIF metadata from raw file bytes:
 * - JPEG: APP1 segment starting with "Exif\0\0"
 * - PNG: eXIf chunk
 * - WebP: EXIF chunk in the RIFF container
 * Returns false for unrecognized/truncated input — callers treat
 * "unknown" formats as re-encode anyway via decideProcessing.
 */
export function hasExifMetadata(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false

  // JPEG: FF D8, then segments FF <marker> <len:2> <payload>
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) return false
      const marker = bytes[offset + 1] ?? 0
      // Standalone markers without length; SOS starts image data.
      if (marker === 0xda || marker === 0xd9) return false
      const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0)
      if (length < 2) return false
      if (marker === 0xe1 && asciiAt(bytes, offset + 4, 'Exif\0\0')) return true
      offset += 2 + length
    }
    return false
  }

  // PNG: 8-byte signature, then <len:4> <type:4> chunks
  if (
    bytes[0] === 0x89 && asciiAt(bytes, 1, 'PNG') &&
    bytes[4] === 0x0d && bytes[5] === 0x0a
  ) {
    let offset = 8
    while (offset + 8 <= bytes.length) {
      const length =
        ((bytes[offset] ?? 0) << 24) |
        ((bytes[offset + 1] ?? 0) << 16) |
        ((bytes[offset + 2] ?? 0) << 8) |
        (bytes[offset + 3] ?? 0)
      if (asciiAt(bytes, offset + 4, 'eXIf')) return true
      if (asciiAt(bytes, offset + 4, 'IEND')) return false
      if (length < 0) return false
      offset += 12 + length
    }
    return false
  }

  // WebP: RIFF....WEBP then chunks <fourcc:4> <len:4 LE>
  if (asciiAt(bytes, 0, 'RIFF') && asciiAt(bytes, 8, 'WEBP')) {
    let offset = 12
    while (offset + 8 <= bytes.length) {
      const length =
        (bytes[offset + 4] ?? 0) |
        ((bytes[offset + 5] ?? 0) << 8) |
        ((bytes[offset + 6] ?? 0) << 16) |
        ((bytes[offset + 7] ?? 0) << 24)
      if (asciiAt(bytes, offset, 'EXIF')) return true
      if (length < 0) return false
      offset += 8 + length + (length % 2)
    }
    return false
  }

  return false
}

export type ProcessingDecision =
  | { action: 'keep-original'; reasons: string[] }
  | { action: 're-encode'; reasons: string[] }

const KEEPABLE_MIME_TYPES = new Set(['image/jpeg', 'image/webp', 'image/png'])

/**
 * Decide whether an upload may keep its original bytes. Re-encoding is
 * required when metadata must be stripped, dimensions exceed the
 * standard, the file is heavy, or the format is not one we store.
 */
export function decideProcessing(input: {
  mimeType: string
  byteSize: number
  width: number
  height: number
  hasExif: boolean
}): ProcessingDecision {
  const reasons: string[] = []
  if (input.hasExif) reasons.push('metadate EXIF de eliminat')
  if (Math.max(input.width, input.height) > PHOTO_MAX_DIMENSION) {
    reasons.push(`dimensiuni peste ${PHOTO_MAX_DIMENSION} px`)
  }
  if (input.byteSize > PHOTO_REENCODE_BYTE_THRESHOLD) {
    reasons.push('fișier mare, compresie necesară')
  }
  if (!KEEPABLE_MIME_TYPES.has(input.mimeType)) {
    reasons.push('format de convertit')
  }
  if (reasons.length > 0) return { action: 're-encode', reasons }
  return {
    action: 'keep-original',
    reasons: ['în limite, fără EXIF — păstrăm calitatea originală'],
  }
}

/**
 * Pick the encode format: WebP when the canvas actually produces it
 * (some browsers silently fall back to PNG for toDataURL('image/webp')),
 * otherwise JPEG. PNG output is never chosen for photos — it is huge.
 */
export function chooseEncodeFormat(webpDataUrlPrefix: string): 'image/webp' | 'image/jpeg' {
  return webpDataUrlPrefix.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg'
}

/** Approximate decoded byte size of a base64 data URL. */
export function dataUrlByteSize(dataUrl: string): number {
  const comma = dataUrl.indexOf(',')
  if (comma === -1) return 0
  const base64 = dataUrl.slice(comma + 1)
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding)
}

/** Local placeholder served when a listing image fails to load. */
export const FALLBACK_IMAGE_SRC = '/property-placeholder.svg'

/**
 * Broken-image fallback decision: swap to the local placeholder once,
 * never loop if the placeholder itself fails.
 */
export function fallbackSrcFor(currentSrc: string): string | null {
  if (!currentSrc || currentSrc.endsWith(FALLBACK_IMAGE_SRC)) return null
  return FALLBACK_IMAGE_SRC
}
