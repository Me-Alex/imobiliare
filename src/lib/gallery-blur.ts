/**
 * Blur placeholder persistence (Phase 7 slice 9).
 *
 * The uploader has generated a real 16px blur data URL per upload since
 * slice 4, but it lived only in session state. It now persists in
 * `properties.gallery_blur_urls` (jsonb, parallel to `gallery_urls`,
 * nullable entries) — migration 20261229040000, 9th in the manual
 * queue. Alignment is by index, so the data:-URL → storage-URL rewrite
 * at publish cannot detach a blur from its photo.
 *
 * Grace: pre-migration the column is absent; reads retry without it
 * and writes retry without it. Absence renders exactly as before —
 * no placeholder is ever invented for a photo we did not process
 * (remote-URL photos get null).
 */

/** A stored blur entry must be a small inline JPEG/WebP data URL. */
export function isBlurDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) &&
    value.length <= 8192
  )
}

/** Normalize an unknown stored value to a parallel (string|null)[]. */
export function sanitizeBlurUrls(
  value: unknown,
  length: number,
): (string | null)[] {
  const entries = Array.isArray(value) ? value : []
  return Array.from({ length }, (_, index) =>
    isBlurDataUrl(entries[index]) ? (entries[index] as string) : null,
  )
}

/** Align a url→blur session map to a parallel array for `urls`. */
export function alignBlurUrls(
  urls: readonly string[],
  blurByUrl: Readonly<Record<string, string>>,
): (string | null)[] {
  return urls.map((url) =>
    isBlurDataUrl(blurByUrl[url]) ? blurByUrl[url] : null,
  )
}

/** True when every entry is null — nothing worth persisting. */
export function hasAnyBlur(blurUrls: readonly (string | null)[]): boolean {
  return blurUrls.some((entry) => entry !== null)
}

/**
 * Blur for a displayed image URL, looked up by its index in the stored
 * gallery (cover dedupe in getPropertyImages makes positional lookup
 * wrong; URL lookup is exact). Returns undefined when absent.
 */
export function blurForImageUrl(
  galleryUrls: readonly string[],
  galleryBlurUrls: readonly (string | null)[] | undefined,
  imageUrl: string | undefined,
): string | undefined {
  if (!imageUrl || !galleryBlurUrls) return undefined
  const index = galleryUrls.indexOf(imageUrl)
  if (index < 0) return undefined
  const blur = galleryBlurUrls[index]
  return isBlurDataUrl(blur) ? blur : undefined
}

/** Missing-column error for the pre-migration grace retries. */
export function isBlurSchemaMissingError(error: unknown): boolean {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error ?? '')
  return /gallery_blur_urls/.test(message)
}
