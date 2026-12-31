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

/**
 * Photography preparation (Phase 84). Inventory: standards/uploader
 * already enforced type/size/count, warned on dimensions/aspect, and
 * Phase 79 readiness warned on photo count. Missing was shoot
 * guidance a person can follow before uploading, and one readiness
 * assessment over the gallery as a whole. This is guidance only: it
 * never blocks publishing, never edits photos, and never substitutes
 * stock imagery — a missing photo stays missing until a real one of
 * the actual property is uploaded.
 */
export interface PhotoShootStep {
  id: string
  title: string
  detail: string
}

export const PHOTO_SHOOT_CHECKLIST: readonly PhotoShootStep[] = [
  {
    id: 'drepturi',
    title: 'Fotografiază proprietatea reală',
    detail: 'Doar fotografii ale acestei proprietăți, făcute de tine sau cu drept de utilizare. Fără fotografii stock, randări prezentate ca fotografii sau imagini ale altor proprietăți.',
  },
  {
    id: 'lumina',
    title: 'Lumină de zi, perdele deschise',
    detail: 'Fotografiază ziua, cu perdelele/jaluzelele deschise și luminile aprinse doar dacă încăperea rămâne întunecată. Evită fotografierea direct spre fereastră.',
  },
  {
    id: 'ordine',
    title: 'Ordine și suprafețe libere',
    detail: 'Strânge obiectele personale, fă paturile, golește blaturile și chiuvetele. Scoate din cadru documente, fotografii de familie și ecrane cu date personale.',
  },
  {
    id: 'acoperire',
    title: 'Fiecare încăpere, în ordine',
    detail: 'Living, bucătărie, fiecare dormitor, fiecare baie, hol, balcon/terasă și exteriorul clădirii sau al casei. O fotografie pe încăpere, din colțul care arată cel mai mult spațiu.',
  },
  {
    id: 'coperta',
    title: 'Coperta: cea mai bună încăpere',
    detail: 'Prima fotografie este coperta în catalog. Alege livingul sau exteriorul, peisaj (landscape), fără persoane, animale sau mașini cu numere vizibile.',
  },
  {
    id: 'detalii',
    title: 'Detalii care contează',
    detail: 'Adaugă vederea de la fereastră/balcon, finisajele și dotările declarate în anunț (centrală, aer condiționat, parcare), ca fotografiile să susțină textul.',
  },
  {
    id: 'tehnic',
    title: 'Verificare tehnică înainte de încărcare',
    detail: `Peisaj, cel puțin ${PHOTO_RECOMMENDED_MIN_WIDTH}×${PHOTO_RECOMMENDED_MIN_HEIGHT} px, maximum ${PHOTO_MAX_COUNT} fotografii, fiecare până la 10 MB (JPEG/PNG/WebP). Șterge duplicatele și cadrele mișcate.`,
  },
] as const

/** Below this many photos a gallery reads as thin (Phase 79 threshold). */
export const PHOTO_READY_MIN_COUNT = 5

export interface PhotoReadinessInput {
  photoCount: number
  hasCover: boolean
  /** Known dimensions per photo; unknown entries are not judged. */
  dimensions?: readonly ({ width: number; height: number } | null)[]
  /** Stock/demo-suspect cover detected upstream; warned, never replaced. */
  coverSuspectedStock?: boolean
}

export interface PhotoReadiness {
  ready: boolean
  warnings: { id: string; message: string }[]
  /** Checks that could not be performed from the available data. */
  unknown: string[]
}

export function assessPhotoReadiness(input: PhotoReadinessInput): PhotoReadiness {
  const warnings: PhotoReadiness['warnings'] = []
  const unknown: string[] = []
  const warn = (id: string, message: string) => warnings.push({ id, message })

  if (input.photoCount === 0 || !input.hasCover) {
    warn('photos:none', 'Fără fotografii: anunțul se publică fără copertă. Fotografiază proprietatea reală — nu folosi imagini stock.')
  } else if (input.photoCount < PHOTO_READY_MIN_COUNT) {
    warn('photos:few', `Doar ${input.photoCount} fotografii (recomandat cel puțin ${PHOTO_READY_MIN_COUNT}: fiecare încăpere + exterior).`)
  }
  if (input.photoCount > PHOTO_MAX_COUNT) {
    warn('photos:many', `${input.photoCount} fotografii depășesc standardul de ${PHOTO_MAX_COUNT}; păstrează-le pe cele mai bune.`)
  }
  if (input.coverSuspectedStock) {
    warn('photos:stock-cover', 'Coperta pare o fotografie stock/demo. Înlocuiește-o cu o fotografie reală a proprietății înainte de publicare.')
  }
  const dimensions = input.dimensions ?? []
  const known = dimensions.filter((entry): entry is { width: number; height: number } => entry !== null)
  if (input.photoCount > 0 && known.length === 0) {
    unknown.push('Dimensiunile fotografiilor nu sunt cunoscute aici; calitatea se verifică la încărcare, în uploader.')
  } else {
    const small = known.filter((entry) => photoDimensionVerdict(entry.width, entry.height) === 'small').length
    if (small > 0) {
      warn('photos:small', `${small} ${small === 1 ? 'fotografie este mică' : 'fotografii sunt mici'} (sub ${PHOTO_WARN_MIN_WIDTH} px lățime) și pot părea neclare.`)
    }
    const portrait = known.filter((entry) => !isLandscape(entry.width, entry.height)).length
    if (portrait > 0) {
      warn('photos:portrait', `${portrait} ${portrait === 1 ? 'fotografie este portret' : 'fotografii sunt portret'}; în anunț vor fi decupate peisaj.`)
    }
    if (known.length < input.photoCount) {
      unknown.push(`Dimensiunile sunt cunoscute pentru ${known.length} din ${input.photoCount} fotografii; restul nu sunt judecate.`)
    }
  }
  unknown.push('Conținutul fotografiilor (încăperi, ordine, drepturi de utilizare) nu poate fi verificat automat; urmează lista de pregătire.')
  return { ready: warnings.length === 0, warnings, unknown }
}
