/**
 * Listing photo standards (docs/listing-photo-standards.md).
 *
 * Hard limits are enforced in the uploader (type, 10 MB, max count).
 * Dimensions are guidance, not a gate: a small photo is accepted but
 * flagged, because rejecting an owner's only photo helps nobody —
 * the workbench quality rubric already scores photo coverage.
 */

export const PHOTO_MAX_COUNT = 15
export const PHOTO_MAX_FILE_BYTES = 10 * 1024 * 1024
/** Uploads are downscaled to this longest edge before storage. */
export const PHOTO_MAX_DIMENSION = 1280
/** Recommended minimum so cards/detail do not upscale. */
export const PHOTO_RECOMMENDED_MIN_WIDTH = 1280
export const PHOTO_RECOMMENDED_MIN_HEIGHT = 960
/** Below this a photo will look soft everywhere; warn, still accept. */
export const PHOTO_WARN_MIN_WIDTH = 800

export type PhotoDimensionVerdict = 'ok' | 'small' | 'unknown'

export function photoDimensionVerdict(
  width: number | null | undefined,
  height: number | null | undefined,
): PhotoDimensionVerdict {
  if (!width || !height || width <= 0 || height <= 0) return 'unknown'
  if (width < PHOTO_WARN_MIN_WIDTH) return 'small'
  return 'ok'
}

export function isLandscape(width: number, height: number): boolean {
  return width >= height
}

/** Guidance shown in the uploader; kept here so copy and limits agree. */
export const PHOTO_GUIDANCE =
  'Prima fotografie este coperta anunțului. Recomandat: peisaj (landscape), ' +
  `cel puțin ${PHOTO_RECOMMENDED_MIN_WIDTH}×${PHOTO_RECOMMENDED_MIN_HEIGHT} px, ` +
  `maximum ${PHOTO_MAX_COUNT} fotografii, fiecare până la 10 MB. ` +
  'Fotografiile mai mari sunt redimensionate automat.'
