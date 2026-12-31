/**
 * Duplicate detection depth (Phase 62): honest photo fingerprints and
 * admin merge *suggestions* on top of the Phase 17 data-quality queues.
 *
 * What the fingerprint is — and is not:
 * - Photo bytes are NOT accessible to this code: the admin scan carries
 *   URLs (`cover_image_url`, `gallery_urls`) and, where the uploader
 *   processed the photo, a 16px blur placeholder generated from the
 *   actual pixels at upload (`gallery_blur_urls`, Phase 7 slice 9).
 *   The dashboard route hashes those blur data URLs server-side and
 *   sends only the fingerprints, never the raw placeholders.
 * - So the fingerprint is a real hash of real available data:
 *   (a) the canonical photo-identity set (URL origin+path, query
 *       stripped, Supabase Storage public/render/signed variants of
 *       the same object unified), and
 *   (b) exact hashes of stored blur placeholders where present.
 * - It is NOT a perceptual hash. The same photo re-uploaded under a
 *   different URL, or re-encoded so its blur placeholder differs,
 *   will not match. The UI says so; nothing here claims otherwise.
 *
 * Merge suggestions are advisory only: a suggested keeper, the exact
 * reasons, and a field-by-field plan (keep / fill from the other /
 * conflict for a human). Nothing is merged, moved, unpublished, or
 * deleted automatically; the only actions remain the existing manual
 * edit and reversible unpublish-to-draft flows.
 */

import { isBlurDataUrl } from './gallery-blur'
import type { DataQualityProperty, DuplicatePair } from './data-quality'

/* ------------------------------------------------------------------ */
/* Hashing                                                             */
/* ------------------------------------------------------------------ */

/**
 * FNV-1a 64-bit over UTF-8 bytes, hex-encoded (16 chars). Deterministic
 * and dependency-free; used as an equality fingerprint, not for
 * security. Collision risk at admin-scan scale (≤200 listings) is
 * negligible, and matches are always shown with their n= counts.
 */
export function fnv1a64Hex(input: string): string {
  // BigInt() constructor form: tsconfig target is ES2017, literals
  // would be a type error even though runtimes support them.
  const prime = BigInt('0x100000001b3')
  const mask = BigInt('0xffffffffffffffff')
  let hash = BigInt('0xcbf29ce484222325')
  for (const byte of new TextEncoder().encode(input)) {
    hash ^= BigInt(byte)
    hash = (hash * prime) & mask
  }
  return hash.toString(16).padStart(16, '0')
}

/** Short display form; full value stays available for equality checks. */
export function shortFingerprint(fingerprint: string | null): string {
  return fingerprint ? fingerprint.slice(0, 8) : '—'
}

/* ------------------------------------------------------------------ */
/* Canonical photo identity                                            */
/* ------------------------------------------------------------------ */

const STORAGE_PATH_PATTERN =
  /^\/storage\/v1\/(?:object\/(?:public|sign)|render\/image\/public)\/([^/]+)\/(.+)$/

/**
 * Canonical identity of one photo reference:
 * - query/fragment stripped (resize params, signed-url tokens);
 * - Supabase Storage public / render / signed URLs of the same object
 *   unify to `storage://<bucket>/<path>` — previously these did not
 *   match each other at all;
 * - path case is preserved (storage paths are case-sensitive; the
 *   Phase 17 lowercasing could conflate distinct objects);
 * - `data:` URLs and the local placeholder are not identities.
 */
export function canonicalPhotoIdentity(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed || trimmed.startsWith('data:')) return null
  try {
    const url = new URL(trimmed)
    const storageMatch = STORAGE_PATH_PATTERN.exec(url.pathname)
    if (storageMatch) {
      const bucket = storageMatch[1] ?? ''
      const objectPath = storageMatch[2] ?? ''
      if (bucket && objectPath) return `storage://${bucket}/${objectPath}`
    }
    if (url.pathname.endsWith('/property-placeholder.svg')) return null
    return `${url.origin}${url.pathname}`
  } catch {
    const withoutQuery = trimmed.split(/[?#]/)[0]?.trim() ?? ''
    if (!withoutQuery || withoutQuery.endsWith('property-placeholder.svg')) return null
    return withoutQuery
  }
}

/** Raw gallery URL list from a row (array, JSON string, or CSV string). */
export function galleryUrlList(row: {
  gallery_urls: string[] | string | null
}): string[] {
  if (Array.isArray(row.gallery_urls)) {
    return row.gallery_urls.filter((url): url is string => typeof url === 'string')
  }
  if (typeof row.gallery_urls === 'string' && row.gallery_urls.trim()) {
    try {
      const parsed = JSON.parse(row.gallery_urls) as unknown
      if (Array.isArray(parsed)) {
        return parsed.filter((url): url is string => typeof url === 'string')
      }
    } catch {
      return row.gallery_urls.split(',')
    }
  }
  return []
}

/* ------------------------------------------------------------------ */
/* Per-listing photo fingerprint                                       */
/* ------------------------------------------------------------------ */

export interface DuplicateDepthProperty extends DataQualityProperty {
  /**
   * Exact hashes of stored blur placeholders, parallel to gallery_urls,
   * computed server-side by the admin dashboard route (raw placeholders
   * are never sent to the browser for this). Absent pre-migration or
   * when no photo was processed by the uploader.
   */
  gallery_blur_fingerprints?: (string | null)[] | null
}

export interface PhotoFingerprint {
  /** Distinct canonical photo identities (cover + gallery). */
  photoCount: number
  identities: string[]
  /** Hash of the sorted identity set; null when there are no photos. */
  galleryFingerprint: string | null
  coverIdentity: string | null
  /** Distinct exact blur-placeholder hashes available for this listing. */
  blurCount: number
  blurFingerprints: string[]
  blurGalleryFingerprint: string | null
  /** True when neither identity nor blur data exists to compare. */
  insufficient: boolean
}

export function photoFingerprint(row: DuplicateDepthProperty): PhotoFingerprint {
  const identities = new Set<string>()
  let coverIdentity: string | null = null
  if (row.cover_image_url) {
    coverIdentity = canonicalPhotoIdentity(row.cover_image_url)
    if (coverIdentity) identities.add(coverIdentity)
  }
  for (const url of galleryUrlList(row)) {
    const identity = canonicalPhotoIdentity(url)
    if (identity) identities.add(identity)
  }
  const sortedIdentities = [...identities].sort()

  const blurFingerprints = new Set<string>()
  if (Array.isArray(row.gallery_blur_fingerprints)) {
    for (const entry of row.gallery_blur_fingerprints) {
      if (typeof entry === 'string' && /^[0-9a-f]{16}$/.test(entry)) {
        blurFingerprints.add(entry)
      }
    }
  }
  const sortedBlur = [...blurFingerprints].sort()

  return {
    photoCount: sortedIdentities.length,
    identities: sortedIdentities,
    galleryFingerprint: sortedIdentities.length
      ? fnv1a64Hex(sortedIdentities.join('\n'))
      : null,
    coverIdentity,
    blurCount: sortedBlur.length,
    blurFingerprints: sortedBlur,
    blurGalleryFingerprint: sortedBlur.length
      ? fnv1a64Hex(sortedBlur.join('\n'))
      : null,
    insufficient: sortedIdentities.length === 0 && sortedBlur.length === 0,
  }
}

/**
 * Server-side helper for the dashboard route: hash raw stored blur
 * placeholders into fingerprints, dropping anything that is not a
 * valid stored blur data URL. Returns null when nothing usable exists
 * so the payload stays honest about absence.
 */
export function blurFingerprintsFromStored(
  value: unknown,
): (string | null)[] | null {
  if (!Array.isArray(value)) return null
  const result = value.map((entry) =>
    isBlurDataUrl(entry) ? fnv1a64Hex(entry) : null,
  )
  return result.some((entry) => entry !== null) ? result : null
}

/* ------------------------------------------------------------------ */
/* Pair comparison                                                     */
/* ------------------------------------------------------------------ */

export type PhotoComparisonBasis =
  | 'identical-gallery'
  | 'identical-blur-set'
  | 'overlap'
  | 'no-overlap'
  | 'insufficient'

export interface PhotoComparison {
  a: PhotoFingerprint
  b: PhotoFingerprint
  sharedIdentities: number
  /** Jaccard over identity sets; null when either side has no photos. */
  identityJaccard: number | null
  /** Share of the smaller gallery that is shared; null if either empty. */
  containmentOfSmaller: number | null
  identicalGallerySet: boolean
  sameCover: boolean
  sharedBlurFingerprints: number
  identicalBlurSet: boolean
  basis: PhotoComparisonBasis
  /** Romanian, honest one-liner with n= counts. */
  summary: string
}

export function comparePhotoFingerprints(
  aRow: DuplicateDepthProperty,
  bRow: DuplicateDepthProperty,
): PhotoComparison {
  const a = photoFingerprint(aRow)
  const b = photoFingerprint(bRow)
  const bIdentities = new Set(b.identities)
  const sharedIdentities = a.identities.filter((id) => bIdentities.has(id)).length
  const bBlur = new Set(b.blurFingerprints)
  const sharedBlurFingerprints = a.blurFingerprints.filter((fp) => bBlur.has(fp)).length

  const identicalGallerySet =
    a.galleryFingerprint !== null && a.galleryFingerprint === b.galleryFingerprint
  const identicalBlurSet =
    a.blurGalleryFingerprint !== null &&
    a.blurGalleryFingerprint === b.blurGalleryFingerprint
  const sameCover = a.coverIdentity !== null && a.coverIdentity === b.coverIdentity

  const union = a.photoCount + b.photoCount - sharedIdentities
  const identityJaccard =
    a.photoCount > 0 && b.photoCount > 0 && union > 0 ? sharedIdentities / union : null
  const smaller = Math.min(a.photoCount, b.photoCount)
  const containmentOfSmaller =
    a.photoCount > 0 && b.photoCount > 0 && smaller > 0
      ? sharedIdentities / smaller
      : null

  let basis: PhotoComparisonBasis
  let summary: string
  if (a.insufficient || b.insufficient) {
    basis = 'insufficient'
    summary =
      `Date foto insuficiente pentru amprentă (n=${a.photoCount} vs n=${b.photoCount} ` +
      'identități foto, fără miniaturi blur stocate pe cel puțin o parte).'
  } else if (identicalGallerySet) {
    basis = 'identical-gallery'
    summary =
      `Galerie identică după URL canonic (n=${a.photoCount} fotografii, ` +
      `amprentă ${shortFingerprint(a.galleryFingerprint)}).`
  } else if (identicalBlurSet) {
    basis = 'identical-blur-set'
    summary =
      `Miniaturi blur identice exact (n=${a.blurCount}), deși URL-urile diferă ` +
      `(n=${a.photoCount} vs n=${b.photoCount} identități foto).`
  } else if (sharedIdentities > 0 || sharedBlurFingerprints > 0) {
    basis = 'overlap'
    summary =
      `${sharedIdentities} identități foto comune din n=${a.photoCount} vs n=${b.photoCount}` +
      (sharedBlurFingerprints > 0
        ? `; ${sharedBlurFingerprints} miniaturi blur identice exact.`
        : '; nicio miniatură blur comună exact.')
  } else {
    basis = 'no-overlap'
    summary =
      `Nicio identitate foto comună (n=${a.photoCount} vs n=${b.photoCount}) și nicio ` +
      'miniatură blur identică — reîncărcarea aceleiași fotografii cu alt URL nu ar fi detectată.'
  }

  return {
    a,
    b,
    sharedIdentities,
    identityJaccard,
    containmentOfSmaller,
    identicalGallerySet,
    sameCover,
    sharedBlurFingerprints,
    identicalBlurSet,
    basis,
    summary,
  }
}

/* ------------------------------------------------------------------ */
/* Coverage over the scan                                              */
/* ------------------------------------------------------------------ */

export interface PhotoFingerprintCoverage {
  /** Operational rows considered (demo-suspected excluded by caller split). */
  scanned: number
  withPhotoIdentity: number
  withBlurFingerprint: number
  /** No photo identity and no blur — fingerprint comparison impossible. */
  insufficient: number
}

export function photoFingerprintCoverage(
  rows: readonly DuplicateDepthProperty[],
): PhotoFingerprintCoverage {
  let withPhotoIdentity = 0
  let withBlurFingerprint = 0
  let insufficient = 0
  for (const row of rows) {
    const fingerprint = photoFingerprint(row)
    if (fingerprint.photoCount > 0) withPhotoIdentity += 1
    if (fingerprint.blurCount > 0) withBlurFingerprint += 1
    if (fingerprint.insufficient) insufficient += 1
  }
  return { scanned: rows.length, withPhotoIdentity, withBlurFingerprint, insufficient }
}

/* ------------------------------------------------------------------ */
/* Clusters (3+ copies are one problem, not N pairs)                   */
/* ------------------------------------------------------------------ */

export interface DuplicateCluster {
  memberIds: string[]
  pairKeys: string[]
  maxScore: number
}

/** Connected components over queued pairs; only clusters of 3+ returned. */
export function duplicateClusters(
  pairs: readonly DuplicatePair[],
): DuplicateCluster[] {
  const parent = new Map<string, string>()
  const find = (id: string): string => {
    let root = id
    while (parent.get(root) !== root) root = parent.get(root) ?? root
    let current = id
    while (parent.get(current) !== root) {
      const next = parent.get(current) ?? root
      parent.set(current, root)
      current = next
    }
    return root
  }
  const union = (x: string, y: string) => {
    if (!parent.has(x)) parent.set(x, x)
    if (!parent.has(y)) parent.set(y, y)
    const rootX = find(x)
    const rootY = find(y)
    if (rootX !== rootY) parent.set(rootX, rootY)
  }
  for (const pair of pairs) union(pair.aId, pair.bId)

  const byRoot = new Map<string, DuplicateCluster>()
  for (const pair of pairs) {
    const root = find(pair.aId)
    const cluster = byRoot.get(root) ?? { memberIds: [], pairKeys: [], maxScore: 0 }
    for (const id of [pair.aId, pair.bId]) {
      if (!cluster.memberIds.includes(id)) cluster.memberIds.push(id)
    }
    cluster.pairKeys.push(pair.key)
    cluster.maxScore = Math.max(cluster.maxScore, pair.score)
    byRoot.set(root, cluster)
  }
  return [...byRoot.values()]
    .filter((cluster) => cluster.memberIds.length >= 3)
    .sort((x, y) => y.memberIds.length - x.memberIds.length || y.maxScore - x.maxScore)
}

/* ------------------------------------------------------------------ */
/* Merge suggestion (advisory only, no auto-merge)                     */
/* ------------------------------------------------------------------ */

export interface MergeFieldPlan {
  field: string
  label: string
  action: 'keep' | 'fill-from-other' | 'conflict' | 'both-missing'
  detail: string
}

export interface MergeSuggestion {
  /** Null when the keeper score ties — a human must choose. */
  suggestedKeeperId: string | null
  otherId: string | null
  keeperScoreA: number
  keeperScoreB: number
  reasons: string[]
  fieldPlan: MergeFieldPlan[]
  steps: string[]
  /** Always false; present so callers/tests pin the guarantee. */
  autoMerge: false
}

function asNumber(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim().replace(',', '.'))
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function presentText(value: string | null | undefined): string {
  return (value ?? '').trim()
}

interface KeeperSide {
  row: DuplicateDepthProperty
  score: number
  reasons: string[]
}

function keeperSide(
  row: DuplicateDepthProperty,
  trustPercent: number | null,
  other: DuplicateDepthProperty,
): KeeperSide {
  let score = 0
  const reasons: string[] = []
  if (row.status === 'PUBLISHED' && other.status !== 'PUBLISHED') {
    score += 3
    reasons.push('este publicat, celălalt nu (+3)')
  }
  if (trustPercent !== null) {
    const points = Math.round(trustPercent / 25)
    if (points > 0) {
      score += points
      reasons.push(`transparență declarată ${trustPercent}% (+${points})`)
    }
  }
  const photos = photoFingerprint(row).photoCount
  const otherPhotos = photoFingerprint(other).photoCount
  if (photos > otherPhotos) {
    score += 2
    reasons.push(`mai multe fotografii (n=${photos} vs n=${otherPhotos}) (+2)`)
  } else if (photos > 0 && photos === otherPhotos) {
    score += 1
    reasons.push(`același număr de fotografii (n=${photos}) (+1)`)
  }
  const descriptionLength = presentText(row.description).length
  const otherDescriptionLength = presentText(other.description).length
  if (descriptionLength >= 200 && descriptionLength > otherDescriptionLength) {
    score += 1
    reasons.push('descriere mai completă (+1)')
  }
  if (presentText(row.cadastral_number) && !presentText(other.cadastral_number)) {
    score += 2
    reasons.push('are număr cadastral declarat, celălalt nu (+2)')
  }
  if (row.agent_id && !other.agent_id) {
    score += 1
    reasons.push('are agent repartizat, celălalt nu (+1)')
  }
  const created = Date.parse(row.created_at)
  const otherCreated = Date.parse(other.created_at)
  if (Number.isFinite(created) && Number.isFinite(otherCreated) && created < otherCreated) {
    score += 1
    reasons.push('este anunțul mai vechi (istoric mai lung) (+1)')
  }
  return { row, score, reasons }
}

function fieldPlanFor(
  keeper: DuplicateDepthProperty,
  other: DuplicateDepthProperty,
): MergeFieldPlan[] {
  const plan: MergeFieldPlan[] = []
  const textField = (
    field: string,
    label: string,
    keeperValue: string,
    otherValue: string,
  ) => {
    if (keeperValue && otherValue) {
      plan.push({
        field,
        label,
        action: keeperValue === otherValue ? 'keep' : 'conflict',
        detail:
          keeperValue === otherValue
            ? 'Valori identice; rămâne cea din anunțul principal.'
            : 'Valori diferite — alege manual, nu se suprascrie automat.',
      })
    } else if (keeperValue) {
      plan.push({ field, label, action: 'keep', detail: 'Doar anunțul principal are valoare.' })
    } else if (otherValue) {
      plan.push({
        field,
        label,
        action: 'fill-from-other',
        detail: 'Lipsește din principal; copiază manual din celălalt înainte de retragere.',
      })
    } else {
      plan.push({ field, label, action: 'both-missing', detail: 'Lipsește din ambele anunțuri.' })
    }
  }
  const numberField = (
    field: string,
    label: string,
    keeperValue: number | null,
    otherValue: number | null,
    unit: string,
  ) => {
    if (keeperValue !== null && otherValue !== null) {
      plan.push({
        field,
        label,
        action: keeperValue === otherValue ? 'keep' : 'conflict',
        detail:
          keeperValue === otherValue
            ? `Valori identice (${keeperValue}${unit}).`
            : `Valori diferite (${keeperValue}${unit} vs ${otherValue}${unit}) — alege manual.`,
      })
    } else if (keeperValue !== null) {
      plan.push({ field, label, action: 'keep', detail: `Doar principalul are valoare (${keeperValue}${unit}).` })
    } else if (otherValue !== null) {
      plan.push({
        field,
        label,
        action: 'fill-from-other',
        detail: `Lipsește din principal; celălalt are ${otherValue}${unit} — copiază manual.`,
      })
    } else {
      plan.push({ field, label, action: 'both-missing', detail: 'Lipsește din ambele anunțuri.' })
    }
  }

  textField('title', 'Titlu', presentText(keeper.title), presentText(other.title))
  textField('description', 'Descriere', presentText(keeper.description), presentText(other.description))
  numberField('price', 'Preț', asNumber(keeper.price), asNumber(other.price),
    keeper.currency ? ` ${keeper.currency}` : '')
  numberField('area', 'Suprafață', asNumber(keeper.area_sqm), asNumber(other.area_sqm), ' m²')
  numberField('rooms', 'Camere', asNumber(keeper.rooms), asNumber(other.rooms), '')
  numberField('floor', 'Etaj', asNumber(keeper.floor), asNumber(other.floor), '')
  textField('address', 'Adresă', presentText(keeper.address), presentText(other.address))
  textField('cadastral', 'Număr cadastral', presentText(keeper.cadastral_number), presentText(other.cadastral_number))

  const keeperPhotos = photoFingerprint(keeper)
  const otherPhotos = photoFingerprint(other)
  const otherOnly = otherPhotos.identities.filter(
    (id) => !keeperPhotos.identities.includes(id),
  ).length
  if (otherOnly > 0) {
    plan.push({
      field: 'photos',
      label: 'Fotografii',
      action: 'fill-from-other',
      detail:
        `Celălalt anunț are ${otherOnly} fotografii (după URL canonic) care lipsesc din principal ` +
        `(n=${keeperPhotos.photoCount} vs n=${otherPhotos.photoCount}) — adaugă-le manual dacă sunt ale aceleiași unități.`,
    })
  } else {
    plan.push({
      field: 'photos',
      label: 'Fotografii',
      action: keeperPhotos.photoCount > 0 ? 'keep' : 'both-missing',
      detail:
        keeperPhotos.photoCount > 0
          ? `Nicio fotografie în plus în celălalt anunț (n=${keeperPhotos.photoCount} vs n=${otherPhotos.photoCount}).`
          : 'Niciun anunț nu are fotografii identificabile.',
    })
  }
  return plan
}

/**
 * Advisory merge suggestion for one queued pair. Keeper scoring is
 * transparent (every point is listed); a tie yields no recommendation.
 * The plan never executes anything: steps are manual, the unpublish
 * step reuses the existing reversible draft flow, and demand attached
 * to the other listing (leads/viewings/favorites) is explicitly NOT
 * moved by any existing tool — that gap is stated, not hidden.
 */
export function buildMergeSuggestion(
  a: DuplicateDepthProperty,
  b: DuplicateDepthProperty,
  options: { trustPercentA?: number | null; trustPercentB?: number | null } = {},
): MergeSuggestion {
  const sideA = keeperSide(a, options.trustPercentA ?? null, b)
  const sideB = keeperSide(b, options.trustPercentB ?? null, a)

  if (sideA.score === sideB.score) {
    return {
      suggestedKeeperId: null,
      otherId: null,
      keeperScoreA: sideA.score,
      keeperScoreB: sideB.score,
      reasons: [
        `Scor de păstrare egal (${sideA.score} vs ${sideB.score}) — date insuficiente pentru o recomandare; alege manual anunțul principal.`,
      ],
      fieldPlan: [],
      steps: [
        'Verifică manual că este aceeași unitate, nu apartamente diferite din același bloc.',
        'Alege anunțul principal, copiază manual câmpurile lipsă din celălalt, apoi retrage-l pe celălalt în ciornă (reversibil). Nu șterge nimic.',
      ],
      autoMerge: false,
    }
  }

  const keeperSideWon = sideA.score > sideB.score ? sideA : sideB
  const otherSide = sideA.score > sideB.score ? sideB : sideA
  const keeper = keeperSideWon.row
  const other = otherSide.row
  return {
    suggestedKeeperId: keeper.id,
    otherId: other.id,
    keeperScoreA: sideA.score,
    keeperScoreB: sideB.score,
    reasons: keeperSideWon.reasons.length
      ? keeperSideWon.reasons
      : ['scor de păstrare mai mare din semnalele de mai sus'],
    fieldPlan: fieldPlanFor(keeper, other),
    steps: [
      'Verifică manual că este aceeași unitate, nu apartamente diferite din același bloc.',
      'Completează manual în anunțul principal câmpurile marcate „completează din celălalt”; conflictele se aleg manual, nimic nu se suprascrie automat.',
      'Verifică cererea atașată celuilalt anunț (solicitări, vizionări, favorite): niciun instrument existent nu o mută automat pe anunțul principal.',
      'Retrage celălalt anunț în ciornă prin fluxul existent de moderare (cu confirmare, reversibil prin republicare). Nu șterge anunțul.',
    ],
    autoMerge: false,
  }
}
