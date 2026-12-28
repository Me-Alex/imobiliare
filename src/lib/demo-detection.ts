/**
 * Suspected demo/seed listing detection for launch cleanup.
 *
 * Supabase `properties` has no is_demo column, so rows seeded into the
 * real database cannot be flagged from the schema. This heuristic only
 * *suspects* — it never deletes or hides anything. The manual SQL in
 * supabase/manual/demo-cleanup.sql uses the same markers; a human
 * confirms each row before removal.
 */

/** Slugs of the built-in demo catalogue (src/lib/mock-data.ts). */
export const DEMO_CATALOGUE_SLUGS = [
  'apartament-luxury-dorobanti',
  'apartament-modern-primaverii',
  'casa-militari-gradina',
  'studio-unirii',
  'vila-premium-baneasa',
  'apartament-4-camere-floreasca',
  'teren-drumul-taberei',
  'apartament-3-camere-pipera',
  'spatiu-comercial-centru',
] as const

export interface DemoSuspectInput {
  slug?: string | null
  title?: string | null
  description?: string | null
  cover_image_url?: string | null
  gallery_urls?: string[] | string | null
  created_at?: string | null
}

function galleryText(gallery: DemoSuspectInput['gallery_urls']): string {
  if (Array.isArray(gallery)) return gallery.join(' ')
  return gallery ?? ''
}

/** Reasons a row looks like demo/seed data; empty = no suspicion. */
export function suspectedDemoReasons(row: DemoSuspectInput): string[] {
  const reasons: string[] = []
  if (row.slug && (DEMO_CATALOGUE_SLUGS as readonly string[]).includes(row.slug)) {
    reasons.push('slug din catalogul demo')
  }
  const text = `${row.title ?? ''} ${row.description ?? ''}`.toLowerCase()
  if (text.includes('demonstrativ') || text.includes('demo —') || text.includes('(demo)')) {
    reasons.push('text marcat demonstrativ')
  }
  const images = `${row.cover_image_url ?? ''} ${galleryText(row.gallery_urls)}`
  if (images.includes('images.unsplash.com')) {
    reasons.push('fotografii Unsplash (stoc)')
  }
  if (row.created_at && row.created_at < '2025-01-01') {
    reasons.push('creat înainte de 2025')
  }
  return reasons
}

export function isSuspectedDemo(row: DemoSuspectInput): boolean {
  return suspectedDemoReasons(row).length > 0
}
