/**
 * Responsive listing-image variants (Phase 118).
 *
 * Audit finding: `next/image` runs with `images.unoptimized: true`
 * (Cloudflare Worker has no Next image optimizer), so the `sizes`
 * prop on the property card generated NO srcset — every visitor
 * downloaded the original upload. Detail/lightbox/thumbnail <img>
 * surfaces had no srcset at all.
 *
 * Honest mechanism, no fake CDN:
 * - Supabase Storage image transformations
 *   (/storage/v1/render/image/public/<bucket>/<path>?width=…) are a
 *   real Supabase feature, but availability depends on the project's
 *   plan/settings, which this code cannot observe. Variants are
 *   therefore emitted ONLY when the operator explicitly sets
 *   NEXT_PUBLIC_SUPABASE_IMAGE_TRANSFORMS=1 after verifying
 *   transformations work on their project (docs/performance.md).
 *   Default off = original URLs, exactly as before.
 * - Safety net either way: FallbackImage retries the ORIGINAL url if
 *   a transformed variant fails to load, before the placeholder.
 * - Unsplash (demo catalogue only) supports ?w= natively; variants
 *   there need no flag and claim nothing about real listings.
 * - Any other host, data:/blob: previews and local assets: no srcset
 *   is invented; the original is served.
 */

export type ImageVariantKind = 'thumb' | 'card' | 'hero' | 'lightbox'

export interface ResponsiveImageAttrs {
  src: string
  srcSet?: string
  sizes?: string
  /** True when src/srcSet point at transformed variants of `original`. */
  transformed: boolean
  original: string
}

export const IMAGE_VARIANT_WIDTHS: Record<ImageVariantKind, readonly number[]> = {
  thumb: [160, 320],
  card: [384, 640, 828, 1080],
  hero: [640, 828, 1080, 1440, 1920],
  lightbox: [828, 1080, 1440, 1920],
}

export const IMAGE_VARIANT_SIZES: Record<ImageVariantKind, string> = {
  thumb: '160px',
  card: '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw',
  hero: '(min-width: 1024px) 66vw, 100vw',
  lightbox: '100vw',
}

export function supabaseImageTransformsEnabled(
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>,
): boolean {
  const value = env.NEXT_PUBLIC_SUPABASE_IMAGE_TRANSFORMS?.trim().toLowerCase()
  return value === '1' || value === 'true'
}

const SUPABASE_PUBLIC_OBJECT =
  /^(\/storage\/v1\/)object\/public\/(.+)$/
const SUPABASE_RENDER =
  /^(\/storage\/v1\/)render\/image\/public\/(.+)$/

function isSupabaseHost(hostname: string): boolean {
  return hostname === 'supabase.co' || hostname.endsWith('.supabase.co')
}

/** One transformed URL, or null when this host cannot transform. */
export function transformedImageUrl(
  src: string,
  width: number,
  options: { transformsEnabled?: boolean } = {},
): string | null {
  let url: URL
  try {
    url = new URL(src)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (url.hostname === 'images.unsplash.com') {
    url.searchParams.set('w', String(width))
    url.searchParams.set('q', '80')
    url.searchParams.set('auto', 'format')
    return url.toString()
  }
  if (!isSupabaseHost(url.hostname)) return null
  if (!(options.transformsEnabled ?? supabaseImageTransformsEnabled())) return null
  const match = SUPABASE_PUBLIC_OBJECT.exec(url.pathname) ?? SUPABASE_RENDER.exec(url.pathname)
  if (!match) return null
  url.pathname = `${match[1]}render/image/public/${match[2]}`
  url.search = ''
  url.searchParams.set('width', String(width))
  url.searchParams.set('quality', '80')
  url.searchParams.set('resize', 'contain')
  return url.toString()
}

/**
 * src/srcSet/sizes for one surface. When no variant can be produced
 * honestly, returns the original with no srcSet (never a srcset that
 * repeats the same URL at fake widths).
 */
export function responsiveImageAttrs(
  src: string,
  kind: ImageVariantKind,
  options: { transformsEnabled?: boolean; sizes?: string } = {},
): ResponsiveImageAttrs {
  const widths = IMAGE_VARIANT_WIDTHS[kind]
  const variants = widths
    .map((width) => ({ width, url: transformedImageUrl(src, width, options) }))
    .filter((variant): variant is { width: number; url: string } => variant.url !== null)
  if (variants.length === 0) {
    return { src, transformed: false, original: src }
  }
  const fallbackWidth = widths[Math.min(1, widths.length - 1)] ?? widths[0]
  const fallback = variants.find((variant) => variant.width === fallbackWidth) ?? variants[0]
  return {
    src: fallback?.url ?? src,
    srcSet: variants.map((variant) => `${variant.url} ${variant.width}w`).join(', '),
    sizes: options.sizes ?? IMAGE_VARIANT_SIZES[kind],
    transformed: true,
    original: src,
  }
}
