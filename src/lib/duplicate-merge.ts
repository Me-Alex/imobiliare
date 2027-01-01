import { canonicalPhotoIdentity, galleryUrlList } from './duplicate-depth'

/**
 * Duplicate merge execution (Phase 117) — the human-triggered counterpart
 * of Phase 62's advisory merge suggestions.
 *
 * Safety contract (enforced in the RPC, mirrored here for the UI):
 * - Admin only, explicit canonical + duplicate choice, reason required
 *   to execute. Dry-run preview first; nothing auto-merges.
 * - The duplicate is ARCHIVED with merged_into_id/merged_at/merged_by
 *   stamps, never hard-deleted. Its slug/history stay resolvable.
 * - Moved to the canonical: favorites (deduped per user), leads,
 *   viewings (appointments + appointments_v2), offers where the table
 *   exists, and gallery photos not already present (canonical photo
 *   identity, Phase 62). Cover fills only if the canonical has none.
 * - Deliberately NOT moved: deal rooms (legal dosar stays attached to
 *   the listing it was opened for), price history, daily metrics,
 *   listing reports, virtual tour (unique per listing). The preview
 *   counts them so the admin sees what stays behind.
 * - Idempotent: re-running the same merge returns alreadyMerged and
 *   writes nothing (no second audit row). Merging into a listing that
 *   was itself merged away, or re-merging into a different canonical,
 *   is refused.
 * - Every execution writes one admin_audit_log row (DUPLICATE_MERGED,
 *   counts only — the free-text reason stays out of the audit viewer).
 * - Pre-migration grace: the route answers 503 migration_pending and
 *   the UI says the merge is not yet activated; nothing is pretended.
 */

export const DUPLICATE_MERGE_MIGRATION = '20270101090000_duplicate_merge.sql'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export interface DuplicateMergeRequest {
  canonicalId: string
  duplicateId: string
  reason: string
  dryRun: boolean
}

export type DuplicateMergeValidation =
  | { ok: true; request: DuplicateMergeRequest }
  | { ok: false; error: string }

export function validateDuplicateMergeRequest(body: unknown): DuplicateMergeValidation {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Cererea nu conține un obiect JSON valid.' }
  }
  const raw = body as Record<string, unknown>
  const canonicalId = typeof raw.canonicalId === 'string' ? raw.canonicalId.trim() : ''
  const duplicateId = typeof raw.duplicateId === 'string' ? raw.duplicateId.trim() : ''
  if (!UUID_RE.test(canonicalId) || !UUID_RE.test(duplicateId)) {
    return { ok: false, error: 'ID-urile anunțurilor trebuie să fie UUID-uri valide.' }
  }
  if (canonicalId.toLowerCase() === duplicateId.toLowerCase()) {
    return { ok: false, error: 'Anunțul principal și duplicatul trebuie să fie anunțuri diferite.' }
  }
  const dryRun = raw.dryRun !== false
  const reason = typeof raw.reason === 'string' ? raw.reason.trim() : ''
  if (!dryRun && (reason.length < 10 || reason.length > 1000)) {
    return { ok: false, error: 'Motivul fuziunii este obligatoriu la executare (10–1000 de caractere).' }
  }
  if (reason.length > 1000) {
    return { ok: false, error: 'Motivul fuziunii poate avea cel mult 1000 de caractere.' }
  }
  return { ok: true, request: { canonicalId, duplicateId, reason, dryRun } }
}

export interface DuplicateMergeCounts {
  favoritesMoved: number
  favoritesDeduped: number
  leadsMoved: number
  viewingsMoved: number
  offersMoved: number
  photosAdded: number
  coverFilled: boolean
  /** Counted but intentionally left on the archived duplicate. */
  dealRoomsLeft: number
  reportsLeft: number
}

export interface DuplicateMergeResult {
  dryRun: boolean
  alreadyMerged: boolean
  canonicalId: string
  duplicateId: string
  duplicatePreviousStatus: string | null
  counts: DuplicateMergeCounts
}

function asCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0
}

/** Parse the RPC jsonb defensively; unknown shapes become zero counts. */
export function parseDuplicateMergeResult(raw: unknown): DuplicateMergeResult | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  if (typeof row.canonicalId !== 'string' || typeof row.duplicateId !== 'string') return null
  const counts = (row.counts && typeof row.counts === 'object'
    ? row.counts
    : {}) as Record<string, unknown>
  return {
    dryRun: row.dryRun === true,
    alreadyMerged: row.alreadyMerged === true,
    canonicalId: row.canonicalId,
    duplicateId: row.duplicateId,
    duplicatePreviousStatus:
      typeof row.duplicatePreviousStatus === 'string' ? row.duplicatePreviousStatus : null,
    counts: {
      favoritesMoved: asCount(counts.favoritesMoved),
      favoritesDeduped: asCount(counts.favoritesDeduped),
      leadsMoved: asCount(counts.leadsMoved),
      viewingsMoved: asCount(counts.viewingsMoved),
      offersMoved: asCount(counts.offersMoved),
      photosAdded: asCount(counts.photosAdded),
      coverFilled: counts.coverFilled === true,
      dealRoomsLeft: asCount(counts.dealRoomsLeft),
      reportsLeft: asCount(counts.reportsLeft),
    },
  }
}

/** Romanian preview/result lines — exactly what moves, what stays. */
export function duplicateMergeSummaryLines(result: DuplicateMergeResult): string[] {
  const c = result.counts
  if (result.alreadyMerged) {
    return ['Acest duplicat a fost deja fuzionat în anunțul principal ales; nu s-a schimbat nimic (operație idempotentă).']
  }
  const verb = result.dryRun ? 'S-ar muta' : 'Mutate'
  const lines = [
    `${verb} pe anunțul principal: ${c.favoritesMoved} favorite` +
      (c.favoritesDeduped > 0
        ? ` (${c.favoritesDeduped} favorite duplicate ale acelorași utilizatori ar fi eliminate, fără a pierde favoritul)`
        : ''),
    `${verb}: ${c.leadsMoved} lead-uri, ${c.viewingsMoved} vizionări, ${c.offersMoved} oferte.`,
    `${verb}: ${c.photosAdded} fotografii noi în galerie` +
      (c.coverFilled ? '; coperta lipsește pe principal și ar fi completată din duplicat.' : '; coperta principalului rămâne neschimbată.'),
    `Duplicatul ${result.dryRun ? 'ar fi arhivat' : 'a fost arhivat'} (status ARCHIVED, cu marcaj de fuziune), nu șters definitiv.`,
  ]
  if (c.dealRoomsLeft > 0 || c.reportsLeft > 0) {
    lines.push(
      `Rămân atașate duplicatului arhivat, intenționat: ${c.dealRoomsLeft} dosare de tranzacție și ${c.reportsLeft} raportări (istoricul legal/de moderare nu se mută).`,
    )
  }
  return lines
}

/**
 * Photo union plan (pure mirror of the RPC rule): canonical gallery
 * order preserved, duplicate photos appended only when their canonical
 * identity is new. Blur placeholders follow only when both arrays are
 * parallel to their galleries; otherwise blur is dropped to nulls
 * rather than risking misalignment.
 */
export function planGalleryUnion(
  canonical: { cover_image_url: string | null; gallery_urls: string[] | string | null; gallery_blur_urls?: unknown },
  duplicate: { cover_image_url: string | null; gallery_urls: string[] | string | null; gallery_blur_urls?: unknown },
): { galleryUrls: string[]; galleryBlurUrls: (string | null)[] | null; photosAdded: number; coverFilled: boolean } {
  const canonicalUrls = galleryUrlList(canonical)
  const duplicateUrls = galleryUrlList(duplicate)
  const blurOf = (value: unknown, length: number): (string | null)[] | null =>
    Array.isArray(value) && value.length === length
      ? value.map((entry) => (typeof entry === 'string' ? entry : null))
      : null
  const canonicalBlur = blurOf(canonical.gallery_blur_urls, canonicalUrls.length)
  const duplicateBlur = blurOf(duplicate.gallery_blur_urls, duplicateUrls.length)

  const seen = new Set<string>()
  for (const url of canonicalUrls) {
    const identity = canonicalPhotoIdentity(url)
    if (identity) seen.add(identity)
  }
  const galleryUrls = [...canonicalUrls]
  const galleryBlurUrls: (string | null)[] = canonicalBlur
    ? [...canonicalBlur]
    : canonicalUrls.map(() => null)
  let photosAdded = 0
  duplicateUrls.forEach((url, index) => {
    const identity = canonicalPhotoIdentity(url)
    if (!identity || seen.has(identity)) return
    seen.add(identity)
    galleryUrls.push(url)
    galleryBlurUrls.push(duplicateBlur ? duplicateBlur[index] ?? null : null)
    photosAdded += 1
  })
  return {
    galleryUrls,
    galleryBlurUrls: galleryBlurUrls.some((entry) => entry !== null) ? galleryBlurUrls : null,
    photosAdded,
    coverFilled: !canonical.cover_image_url && Boolean(duplicate.cover_image_url),
  }
}

export function isDuplicateMergeSchemaMissingError(error: unknown): boolean {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : String(error ?? '')
  return /merge_duplicate_property|merged_into_id|merged_at|merged_by/i.test(message)
    && /does not exist|not found|schema cache|undefined/i.test(message)
}

/** RPC refusal codes -> admin-facing Romanian + HTTP status. */
export function duplicateMergeErrorMapping(message: string): { status: number; error: string } | null {
  if (message.includes('not_admin')) return { status: 403, error: 'Doar administratorii pot fuziona duplicate.' }
  if (message.includes('same_property')) return { status: 400, error: 'Anunțul principal și duplicatul trebuie să fie anunțuri diferite.' }
  if (message.includes('invalid_reason')) return { status: 400, error: 'Motivul fuziunii este obligatoriu la executare (10–1000 de caractere).' }
  if (message.includes('property_not_found')) return { status: 404, error: 'Unul dintre anunțuri nu a fost găsit.' }
  if (message.includes('canonical_already_merged')) {
    return { status: 409, error: 'Anunțul principal ales a fost el însuși fuzionat în alt anunț; alege anunțul final ca principal.' }
  }
  if (message.includes('duplicate_already_merged_elsewhere')) {
    return { status: 409, error: 'Duplicatul a fost deja fuzionat în alt anunț principal; fuziunea nu se poate redirecționa.' }
  }
  if (message.includes('canonical_archived')) {
    return { status: 409, error: 'Anunțul principal este arhivat; reactivează-l sau alege alt principal înainte de fuziune.' }
  }
  return null
}
