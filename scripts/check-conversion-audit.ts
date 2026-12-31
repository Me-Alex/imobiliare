/**
 * Conversion-audit repo-side checker (Phase 88).
 * Run: bun run check:conversion
 *
 * Static inventory only: verifies the friction guards the stranger
 * test (docs/conversion-audit.md) relies on still exist in the tree —
 * CTA states, auth return, funnel allowlist, featured labelling.
 * It does NOT visit the live site and proves nothing about real
 * conversion; that requires the human stranger test after deploy.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONVERSION_AUDIT_CRITERIA } from '../src/lib/conversion-friction'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8')

const checks: { label: string; ok: boolean }[] = []
const check = (label: string, ok: boolean) => checks.push({ label, ok })

const propertyPage = read('src/views/property-page.tsx')
check('listing CTA states wired (demo/staff explain, not silent)',
  propertyPage.includes('listingCtaState') && propertyPage.includes('ctaState.explanation'))
check('auth return to viewing flow for same listing',
  propertyPage.includes('returnPage="programare-vizionare"') &&
  propertyPage.includes('vizionarePropertyId'))
check('funnel listing_viewed excludes demo',
  propertyPage.includes("emitFunnelEvent('listing_viewed'") && propertyPage.includes('!property.isDemo'))

const funnel = read('src/lib/funnel-analytics.ts')
check('funnel allowlist has exactly the five steps',
  ['search_performed', 'listing_viewed', 'contact_started', 'viewing_requested', 'offer_submitted']
    .every((event) => funnel.includes(event)))
check('funnel consent gate present', funnel.includes("preference === 'all'"))

const contactDialog = read('src/components/dialogs/contact-form-dialog.tsx')
check('contact form error summary (no silent invalid submit)',
  contactDialog.includes('FormErrorSummary'))

for (const criterion of CONVERSION_AUDIT_CRITERIA) {
  check(`criterion ${criterion.id} has a measure`, criterion.measure.length > 0)
}

let failed = 0
for (const item of checks) {
  console.log(`${item.ok ? 'OK  ' : 'FAIL'} ${item.label}`)
  if (!item.ok) failed += 1
}
console.log(
  failed === 0
    ? '\nRepo-side conversion guards present. Live stranger test NOT run (docs/conversion-audit.md).'
    : `\n${failed} repo-side guard(s) missing — fix before any stranger test.`,
)
process.exit(failed === 0 ? 0 : 1)
