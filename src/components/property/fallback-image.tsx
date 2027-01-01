'use client'

import { useState, type ImgHTMLAttributes } from 'react'
import { FALLBACK_IMAGE_SRC, fallbackSrcFor } from '@/lib/image-processing'
import { responsiveImageAttrs, type ImageVariantKind } from '@/lib/responsive-image'

/**
 * Listing <img> with a broken-image fallback (Phase 7 slice 4) and
 * responsive variants (Phase 118).
 *
 * Remote gallery URLs and storage objects can rot after publication;
 * before this, a dead URL rendered as a broken-image glyph over the
 * muted frame. Now it swaps once to the local placeholder (never
 * loops if the placeholder itself fails) and resets when src changes.
 *
 * With `variant`, srcSet/sizes come from responsive-image.ts (real
 * Supabase transformations only when the operator enabled them, demo
 * Unsplash widths otherwise; no invented CDN). If a transformed
 * variant fails to load, the ORIGINAL url is retried before the
 * placeholder, so a misconfigured transform flag degrades to today's
 * behaviour instead of broken photos.
 */
export function FallbackImage({
  src,
  alt,
  onError,
  blurSrc,
  style,
  variant,
  sizes,
  ...rest
}: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'sizes'> & {
  src: string | undefined
  alt: string
  /** Stored blur placeholder (slice 9), shown behind the loading img. */
  blurSrc?: string
  /** Responsive surface kind; omit for a plain original-url img. */
  variant?: ImageVariantKind
  /** Override the variant's default sizes when the layout differs. */
  sizes?: string
}) {
  const [failedStage, setFailedStage] = useState<{ src: string; stage: 'variant' | 'original' } | null>(null)
  const attrs = src && variant ? responsiveImageAttrs(src, variant, { sizes }) : null
  const stage = src && failedStage?.src === src ? failedStage.stage : null
  const effectiveSrc = !src || stage === 'original'
    ? FALLBACK_IMAGE_SRC
    : stage === 'variant'
      ? src
      : attrs?.src ?? src
  const effectiveSrcSet = stage === null ? attrs?.srcSet : undefined

  return (
    <img
      {...rest}
      style={
        blurSrc && effectiveSrc !== FALLBACK_IMAGE_SRC
          ? {
              backgroundImage: `url(${blurSrc})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              ...style,
            }
          : style
      }
      src={effectiveSrc}
      srcSet={effectiveSrcSet}
      sizes={effectiveSrcSet ? attrs?.sizes : undefined}
      alt={alt}
      onError={(event) => {
        if (src && stage === null && attrs?.transformed) {
          setFailedStage({ src, stage: 'variant' })
        } else if (src && fallbackSrcFor(effectiveSrc)) {
          setFailedStage({ src, stage: 'original' })
        }
        onError?.(event)
      }}
    />
  )
}
