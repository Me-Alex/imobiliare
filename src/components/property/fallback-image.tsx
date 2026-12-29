'use client'

import { useState, type ImgHTMLAttributes } from 'react'
import { FALLBACK_IMAGE_SRC, fallbackSrcFor } from '@/lib/image-processing'

/**
 * Listing <img> with a broken-image fallback (Phase 7 slice 4).
 *
 * Remote gallery URLs and storage objects can rot after publication;
 * before this, a dead URL rendered as a broken-image glyph over the
 * muted frame. Now it swaps once to the local placeholder (never
 * loops if the placeholder itself fails) and resets when src changes.
 */
export function FallbackImage({
  src,
  alt,
  onError,
  blurSrc,
  style,
  ...rest
}: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src: string | undefined
  alt: string
  /** Stored blur placeholder (slice 9), shown behind the loading img. */
  blurSrc?: string
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const effectiveSrc = !src || failedSrc === src ? FALLBACK_IMAGE_SRC : src

  return (
    <img
      {...rest}
      style={
        blurSrc && effectiveSrc === src
          ? {
              backgroundImage: `url(${blurSrc})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              ...style,
            }
          : style
      }
      src={effectiveSrc}
      alt={alt}
      onError={(event) => {
        if (src && fallbackSrcFor(effectiveSrc)) setFailedSrc(src)
        onError?.(event)
      }}
    />
  )
}
