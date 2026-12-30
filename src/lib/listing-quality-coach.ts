import { suspectedDemoReasons } from '@/lib/demo-detection'
import {
  PHOTO_MAX_COUNT,
  PHOTO_RECOMMENDED_MIN_HEIGHT,
  PHOTO_RECOMMENDED_MIN_WIDTH,
  PHOTO_WARN_MIN_WIDTH,
} from '@/lib/photo-standards'
import {
  getPublishedPropertyQuality,
  type PublishedPropertyQuality,
  type PublishedPropertyQualityInput,
} from '@/lib/property-publication-readiness'

/**
 * Listing quality coach (Phase 43).
 *
 * Turns the existing equal-weight quality rubric
 * (`getPublishedPropertyQuality`, 11 criteria) into an owner fix-it
 * flow: grouped progress, ordered repair steps with the real current
 * value as evidence, a pointer to the exact edit-dialog section/field
 * where the fix happens, and a photo checklist derived from the photo
 * standards (docs/listing-photo-standards.md).
 *
 * Honesty rules:
 * - Progress counts only criteria/checks computed from stored fields.
 *   Photo dimensions and room coverage are not stored, so they are
 *   `unknown` guidance items, excluded from the photo progress
 *   denominator — never assumed passed.
 * - A field that was not loaded (e.g. amenities absent from the row)
 *   is stated as not loaded, not as empty.
 * - Criteria with no editor in the edit dialog (map pin, virtual
 *   tour) say so instead of pointing at a field that does not exist.
 * - Suspected demo rows are labelled with their reasons and excluded
 *   from portfolio coach aggregates.
 */

export interface CoachPropertyRow extends PublishedPropertyQualityInput {
  id: string
  slug?: string | null
  status?: string | null
  created_at?: string | null
}

export type CoachGroupId = 'text' | 'details' | 'location' | 'photos' | 'extras'

export interface CoachGroupProgress {
  id: CoachGroupId
  label: string
  passed: number
  total: number
}

export interface CoachEditTarget {
  /** Edit-dialog section id to scroll to; null when not editable there. */
  sectionId: string | null
  /** Edit-dialog field id to focus, when one exists. */
  fieldId: string | null
  editableInDialog: boolean
  /** Why not, / where it is actually fixed, when not editable here. */
  note: string | null
}

export interface CoachFixStep {
  criterionId: string
  label: string
  fixTitle: string
  fixDescription: string
  priority: 'high' | 'medium'
  group: CoachGroupId
  /** The real current value behind the failure, e.g. "3 din 5 fotografii". */
  evidence: string
  target: CoachEditTarget
}

export type PhotoCheckStatus = 'pass' | 'fail' | 'unknown'

export interface PhotoCheckItem {
  id: string
  label: string
  status: PhotoCheckStatus
  detail: string
}

export interface PhotoChecklist {
  items: PhotoCheckItem[]
  /** Progress over verifiable items only; unknowns are excluded. */
  verifiablePassed: number
  verifiableTotal: number
  unknownCount: number
  galleryCount: number
}

export interface ListingQualityCoach {
  quality: PublishedPropertyQuality
  passed: number
  total: number
  groups: CoachGroupProgress[]
  /** Failed criteria, ordered: editable first, high priority first. */
  fixSteps: CoachFixStep[]
  nextStep: CoachFixStep | null
  photoChecklist: PhotoChecklist
  demoReasons: string[]
  isDemoSuspect: boolean
}

const GROUP_LABELS: Record<CoachGroupId, string> = {
  text: 'Text',
  details: 'Detalii',
  location: 'Localizare',
  photos: 'Fotografii',
  extras: 'Extra',
}

const CRITERION_GROUP: Record<string, CoachGroupId> = {
  'title-depth': 'text',
  'description-depth': 'text',
  'price-area': 'details',
  rooms: 'details',
  'year-built': 'details',
  location: 'location',
  'map-pin': 'location',
  'cover-photo': 'photos',
  'gallery-depth': 'photos',
  amenities: 'extras',
  'virtual-tour': 'extras',
}

const CRITERION_TARGET: Record<string, CoachEditTarget> = {
  'title-depth': { sectionId: 'edit-section-basic', fieldId: 'edit-title', editableInDialog: true, note: null },
  'description-depth': { sectionId: 'edit-section-basic', fieldId: 'edit-description', editableInDialog: true, note: null },
  'price-area': { sectionId: 'edit-section-price', fieldId: 'edit-price', editableInDialog: true, note: null },
  rooms: { sectionId: 'edit-section-details', fieldId: 'edit-rooms', editableInDialog: true, note: null },
  'year-built': { sectionId: 'edit-section-details', fieldId: 'edit-yearBuilt', editableInDialog: true, note: null },
  location: { sectionId: 'edit-section-location', fieldId: 'edit-address', editableInDialog: true, note: null },
  'map-pin': {
    sectionId: null,
    fieldId: null,
    editableInDialog: false,
    note: 'Pinul se setează la crearea anunțului; dialogul de editare nu are editor de hartă. Cere agentului sau platformei repoziționarea.',
  },
  'cover-photo': { sectionId: 'edit-section-images', fieldId: null, editableInDialog: true, note: null },
  'gallery-depth': { sectionId: 'edit-section-images', fieldId: null, editableInDialog: true, note: null },
  amenities: { sectionId: 'edit-section-amenities', fieldId: 'edit-amenities', editableInDialog: true, note: null },
  'virtual-tour': {
    sectionId: null,
    fieldId: null,
    editableInDialog: false,
    note: 'Turul virtual se configurează din fluxul de publicare, nu din dialogul de editare.',
  },
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function positive(value: unknown): boolean {
  const parsed = typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isFinite(parsed) && parsed > 0
}

/** Stored gallery URLs; null when the row did not load the gallery. */
export function coachGalleryUrls(row: CoachPropertyRow): string[] | null {
  const raw: unknown = row.galleryUrls ?? row.gallery_urls
  if (raw === undefined || raw === null) return null
  if (Array.isArray(raw)) return raw.map((item) => text(item)).filter(Boolean)
  if (typeof raw !== 'string') return []
  const trimmed = raw.trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed) as unknown
    return Array.isArray(parsed)
      ? parsed.map((item) => text(item)).filter(Boolean)
      : []
  } catch {
    return trimmed.split(',').map((item) => item.trim()).filter(Boolean)
  }
}

/** Stored amenities; null when the row did not load them. */
export function coachAmenities(row: CoachPropertyRow): string[] | null {
  const raw: unknown = row.amenities
  if (raw === undefined || raw === null) return null
  if (Array.isArray(raw)) return raw.map((item) => text(item)).filter(Boolean)
  if (typeof raw !== 'string') return []
  const trimmed = raw.trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed) as unknown
    return Array.isArray(parsed)
      ? parsed.map((item) => text(item)).filter(Boolean)
      : []
  } catch {
    return trimmed.split(',').map((item) => item.trim()).filter(Boolean)
  }
}

/**
 * Parses the edit dialog's comma-separated amenities input: trimmed,
 * de-duplicated case-insensitively, each entry capped, list capped.
 * Only what the owner typed is kept — nothing is suggested into it.
 */
export function parseAmenitiesInput(value: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const part of value.split(',')) {
    const item = part.trim().slice(0, 60)
    const key = item.toLocaleLowerCase('ro-RO')
    if (!item || seen.has(key)) continue
    seen.add(key)
    result.push(item)
    if (result.length >= 30) break
  }
  return result
}

function isLand(row: CoachPropertyRow): boolean {
  const type = text(row.type).toLocaleLowerCase('ro-RO')
  return type === 'land' || type.includes('teren')
}

function evidenceFor(criterionId: string, row: CoachPropertyRow): string {
  switch (criterionId) {
    case 'title-depth':
      return `Titlul are acum ${text(row.title).length} din minimum 20 de caractere.`
    case 'description-depth':
      return `Descrierea are acum ${text(row.description).length} din minimum 180 de caractere.`
    case 'price-area': {
      const missing = [
        positive(row.price) ? null : 'prețul',
        positive(row.areaSqm ?? row.area_sqm) ? null : 'suprafața',
      ].filter(Boolean)
      return `Lipsește: ${missing.join(' și ')}.`
    }
    case 'rooms':
      return isLand(row)
        ? 'Teren — numărul de camere nu se aplică.'
        : 'Numărul de camere nu este completat.'
    case 'location': {
      const missing = [
        text(row.address) ? null : 'adresa',
        text(row.zone) || text(row.city) ? null : 'zona',
      ].filter(Boolean)
      return `Lipsește: ${missing.join(' și ')}.`
    }
    case 'map-pin':
      return 'Nu există coordonate valide salvate pentru anunț.'
    case 'cover-photo':
      return 'Nu există fotografie de copertă salvată.'
    case 'gallery-depth': {
      const gallery = coachGalleryUrls(row)
      return gallery === null
        ? 'Galeria nu a fost încărcată în această vedere.'
        : `Sunt salvate ${gallery.length} din minimum 5 fotografii.`
    }
    case 'amenities': {
      const amenities = coachAmenities(row)
      return amenities === null
        ? 'Facilitățile nu au fost încărcate în această vedere, deci criteriul nu poate fi confirmat.'
        : `Sunt salvate ${amenities.length} din minimum 4 facilități.`
    }
    case 'year-built':
      return isLand(row)
        ? 'Teren — anul construcției nu se aplică.'
        : 'Anul construcției nu este completat.'
    case 'virtual-tour':
      return 'Nu există un tur virtual activ asociat.'
    default:
      return ''
  }
}

export function buildPhotoChecklist(row: CoachPropertyRow): PhotoChecklist {
  const gallery = coachGalleryUrls(row)
  const cover = text(row.coverUrl) || text(row.cover_url) || text(row.cover_image_url)
    || (gallery && gallery.length > 0 ? gallery[0] : '')
  const items: PhotoCheckItem[] = []

  items.push({
    id: 'cover',
    label: 'Fotografie de copertă',
    status: cover ? 'pass' : 'fail',
    detail: cover
      ? 'Coperta este prima fotografie afișată în catalog.'
      : 'Adaugă o fotografie; prima din galerie devine copertă.',
  })

  if (gallery === null) {
    items.push({
      id: 'gallery-loaded',
      label: 'Galerie încărcată',
      status: 'unknown',
      detail: 'Galeria nu a fost încărcată în această vedere, deci restul verificărilor foto nu pot fi confirmate.',
    })
  } else {
    items.push({
      id: 'count-min',
      label: 'Minimum 5 fotografii',
      status: gallery.length >= 5 ? 'pass' : 'fail',
      detail: `${gallery.length} din minimum 5 fotografii salvate.`,
    })
    items.push({
      id: 'count-max',
      label: `Maximum ${PHOTO_MAX_COUNT} fotografii`,
      status: gallery.length <= PHOTO_MAX_COUNT ? 'pass' : 'fail',
      detail: gallery.length <= PHOTO_MAX_COUNT
        ? `${gallery.length} fotografii, în limita de ${PHOTO_MAX_COUNT}.`
        : `${gallery.length} fotografii salvate, peste limita de ${PHOTO_MAX_COUNT} a încărcătorului.`,
    })
    const duplicates = gallery.length - new Set(gallery).size
    items.push({
      id: 'no-duplicates',
      label: 'Fără fotografii duplicate',
      status: duplicates === 0 ? 'pass' : 'fail',
      detail: duplicates === 0
        ? 'Nicio adresă de fotografie nu se repetă.'
        : `${duplicates} ${duplicates === 1 ? 'duplicat' : 'duplicate'} după adresa fotografiei.`,
    })
    const dataUrls = gallery.filter((url) => url.startsWith('data:')).length
    const insecure = gallery.filter(
      (url) => !url.startsWith('https://') && !url.startsWith('data:'),
    ).length
    items.push({
      id: 'stored-https',
      label: 'Fotografii stocate, pe HTTPS',
      status: dataUrls === 0 && insecure === 0 ? 'pass' : 'fail',
      detail:
        dataUrls > 0
          ? `${dataUrls} fotografii sunt încă încorporate (data:), nu încărcate în stocare.`
          : insecure > 0
            ? `${insecure} fotografii nu sunt pe HTTPS.`
            : 'Toate fotografiile sunt adrese HTTPS stocate.',
    })
    if (cover && gallery.length > 0) {
      items.push({
        id: 'cover-first',
        label: 'Coperta este prima din galerie',
        status: gallery[0] === cover ? 'pass' : 'fail',
        detail: gallery[0] === cover
          ? 'Coperta coincide cu prima fotografie din galerie.'
          : 'Coperta salvată diferă de prima fotografie din galerie; la salvare, prima din galerie devine copertă.',
      })
    } else {
      items.push({
        id: 'cover-first',
        label: 'Coperta este prima din galerie',
        status: 'unknown',
        detail: 'Nu există galerie salvată cu care coperta să fie comparată.',
      })
    }
  }

  // Not stored per photo, so never scored — guidance only.
  items.push({
    id: 'dimensions',
    label: 'Dimensiuni și orientare',
    status: 'unknown',
    detail:
      `Dimensiunile fotografiilor salvate nu sunt înregistrate, deci nu pot fi verificate aici. ` +
      `Recomandat la încărcare: peisaj, cel puțin ${PHOTO_RECOMMENDED_MIN_WIDTH}×${PHOTO_RECOMMENDED_MIN_HEIGHT} px; ` +
      `sub ${PHOTO_WARN_MIN_WIDTH} px lățime imaginea pare neclară.`,
  })
  items.push({
    id: 'room-coverage',
    label: 'Acoperirea camerelor',
    status: 'unknown',
    detail:
      'Fotografiile nu au etichete de cameră, deci acoperirea nu poate fi verificată automat. ' +
      'Verifică manual: living, dormitoare, bucătărie, baie, exterior sau vedere, la lumină naturală, fără filigrane.',
  })

  const verifiable = items.filter((item) => item.status !== 'unknown')
  return {
    items,
    verifiablePassed: verifiable.filter((item) => item.status === 'pass').length,
    verifiableTotal: verifiable.length,
    unknownCount: items.length - verifiable.length,
    galleryCount: gallery?.length ?? 0,
  }
}

export function buildListingQualityCoach(row: CoachPropertyRow): ListingQualityCoach {
  const quality = getPublishedPropertyQuality(row)
  const passed = quality.criteria.filter((criterion) => criterion.passed).length

  const groups = (Object.keys(GROUP_LABELS) as CoachGroupId[]).map((id) => {
    const criteria = quality.criteria.filter(
      (criterion) => CRITERION_GROUP[criterion.id] === id,
    )
    return {
      id,
      label: GROUP_LABELS[id],
      passed: criteria.filter((criterion) => criterion.passed).length,
      total: criteria.length,
    }
  })

  const priorityById = new Map(
    quality.recommendations.map((item) => [item.id, item.priority]),
  )
  const fixSteps = quality.criteria
    .filter((criterion) => !criterion.passed)
    .map((criterion, index) => ({
      step: {
        criterionId: criterion.id,
        label: criterion.label,
        fixTitle: criterion.fixTitle,
        fixDescription: criterion.fixDescription,
        priority: priorityById.get(criterion.id) ?? ('medium' as const),
        group: CRITERION_GROUP[criterion.id] ?? ('details' as const),
        evidence: evidenceFor(criterion.id, row),
        target: CRITERION_TARGET[criterion.id] ?? {
          sectionId: null,
          fieldId: null,
          editableInDialog: false,
          note: 'Acest criteriu nu are un câmp dedicat în dialogul de editare.',
        },
      } satisfies CoachFixStep,
      index,
    }))
    // Editable fixes first (the owner can act now), then high
    // priority, then rubric order. Non-editable criteria stay listed
    // with their honest note instead of blocking the flow.
    .sort((a, b) => {
      const editable = Number(b.step.target.editableInDialog) - Number(a.step.target.editableInDialog)
      if (editable !== 0) return editable
      const priority = Number(b.step.priority === 'high') - Number(a.step.priority === 'high')
      if (priority !== 0) return priority
      return a.index - b.index
    })
    .map(({ step }) => step)

  const demoReasons = suspectedDemoReasons({
    slug: row.slug,
    title: row.title,
    description: row.description,
    cover_image_url: text(row.coverUrl) || text(row.cover_url) || text(row.cover_image_url) || null,
    gallery_urls: coachGalleryUrls(row),
    created_at: row.created_at,
  })

  return {
    quality,
    passed,
    total: quality.criteria.length,
    groups,
    fixSteps,
    nextStep: fixSteps[0] ?? null,
    photoChecklist: buildPhotoChecklist(row),
    demoReasons,
    isDemoSuspect: demoReasons.length > 0,
  }
}

export interface CoachPortfolioSummary {
  total: number
  /** Suspected demo rows, excluded from every aggregate below. */
  demoSuspect: number
  assessed: number
  complete: number
  needingFix: number
  /** Mean rubric score over assessed listings; null when none. */
  averageScore: number | null
  /** Most common next fix across assessed listings, count desc. */
  topNextFixes: { criterionId: string; fixTitle: string; count: number }[]
}

export function summarizeCoachPortfolio(
  rows: readonly CoachPropertyRow[],
): CoachPortfolioSummary {
  const coaches = rows.map((row) => buildListingQualityCoach(row))
  const assessed = coaches.filter((coach) => !coach.isDemoSuspect)
  const nextFixCounts = new Map<string, { fixTitle: string; count: number }>()
  for (const coach of assessed) {
    if (!coach.nextStep) continue
    const entry = nextFixCounts.get(coach.nextStep.criterionId)
    if (entry) entry.count += 1
    else nextFixCounts.set(coach.nextStep.criterionId, { fixTitle: coach.nextStep.fixTitle, count: 1 })
  }
  return {
    total: rows.length,
    demoSuspect: coaches.length - assessed.length,
    assessed: assessed.length,
    complete: assessed.filter((coach) => coach.fixSteps.length === 0).length,
    needingFix: assessed.filter((coach) => coach.fixSteps.length > 0).length,
    averageScore: assessed.length
      ? Math.round(
          assessed.reduce((sum, coach) => sum + coach.quality.score, 0) / assessed.length,
        )
      : null,
    topNextFixes: [...nextFixCounts.entries()]
      .map(([criterionId, value]) => ({ criterionId, ...value }))
      .sort((a, b) => b.count - a.count || a.fixTitle.localeCompare(b.fixTitle, 'ro-RO'))
      .slice(0, 3),
  }
}
