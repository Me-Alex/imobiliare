import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  INTERNAL_SIGNING_LABEL,
  InternalSigningProvider,
  UnconfiguredExternalProvider,
} from './e-signature'
import {
  CLICK_TO_SIGN_ENOUGH_CRITERIA,
  SIGNING_DECISION_STATUS,
  VENDOR_EVALUATION_CRITERIA,
  VENDOR_REQUIRED_CRITERIA,
  inventorySigningTemplates,
  signingReadiness,
} from './signing-decision'

/**
 * Phase 91 guards: signing stays SIMPLE-only and labelled as such until
 * the owner contracts an eIDAS vendor and an adapter is built. No
 * surface may present click-to-sign as advanced/qualified, and no doc
 * may invent vendor pricing.
 */

const SRC = path.join(process.cwd(), 'src')
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(ts|tsx)$/.test(entry) && !entry.endsWith('.test.ts')
      ? [full]
      : []
  })
}
const UI_FILES = sourceFiles(SRC)
  .filter((file) => file.endsWith('.tsx'))
  .map((file) => ({
    file: path.relative(SRC, file),
    text: readFileSync(file, 'utf8'),
  }))

describe('signing inventory (Phase 91)', () => {
  it('only the viewing report is SIMPLE; contract templates stay blocked', () => {
    const inventory = inventorySigningTemplates()
    expect(inventory.simpleCount).toBe(1)
    expect(
      inventory.templates.filter((t) => t.signableInternally).map((t) => t.kind),
    ).toEqual(['viewing_report'])
    expect(inventory.blockedKinds).toEqual(
      expect.arrayContaining([
        'brokerage_agreement',
        'owner_mandate',
        'reservation_offer',
        'rental_contract',
        'handover_protocol',
      ]),
    )
    expect(inventory.templates).toHaveLength(6)
  })

  it('decision is explicitly awaiting the owner, with both criteria sets', () => {
    expect(SIGNING_DECISION_STATUS).toBe('awaiting-owner-vendor-choice')
    expect(CLICK_TO_SIGN_ENOUGH_CRITERIA.length).toBeGreaterThanOrEqual(3)
    expect(VENDOR_REQUIRED_CRITERIA.length).toBeGreaterThanOrEqual(3)
    expect(VENDOR_EVALUATION_CRITERIA).toContain('trusted-list-status')
    expect(VENDOR_EVALUATION_CRITERIA).toContain('commercials-verified-directly')
  })

  it('readiness: adapter blocked and vendor awaiting even when env is set', () => {
    const byKey = new Map(
      signingReadiness({
        SIGNING_PROVIDER: 'external',
        SIGNING_PROVIDER_NAME: 'vendor-x',
        SIGNING_API_KEY: 'x',
        SIGNING_WEBHOOK_SECRET: 'y',
      }).map((item) => [item.key, item.state]),
    )
    expect(byKey.get('vendor-adapter')).toBe('blocked')
    expect(byKey.get('vendor-choice')).toBe('awaiting-owner')
    expect(byKey.get('higher-templates-blocked')).toBe('blocked')
    expect(byKey.get('internal-simple-labelling')).toBe('ready')
    expect(byKey.get('webhook-fail-closed')).toBe('ready')
  })

  it('readiness under default internal config keeps SIMPLE signable', () => {
    const byKey = new Map(signingReadiness({}).map((item) => [item.key, item.state]))
    expect(byKey.get('simple-templates-signable')).toBe('ready')
    expect(byKey.get('external-config')).toBe('awaiting-owner')
  })
})

describe('SIMPLE-only labelling guards (Phase 91)', () => {
  it('internal label denies advanced/qualified explicitly', () => {
    expect(INTERNAL_SIGNING_LABEL).toContain('Semnătură simplă')
    expect(INTERNAL_SIGNING_LABEL).toContain('nu este semnătură avansată sau calificată')
    expect(new InternalSigningProvider().maxLevel).toBe('SIMPLE')
  })

  it('external placeholder advertises no qualified capability and refuses all ops', async () => {
    const provider = new UnconfiguredExternalProvider('vendor-x')
    expect(provider.maxLevel).toBe('SIMPLE')
    await expect(provider.createEnvelope({} as never)).rejects.toThrow()
    await expect(provider.getSignatureProof('env-1')).rejects.toThrow()
    await expect(provider.cancelEnvelope('env-1')).rejects.toThrow()
  })

  it('no UI surface presents platform signing as advanced/qualified', () => {
    const banned =
      /semnătură (electronică )?(avansată|calificată) (în|prin) platformă|click-to-sign[^.]{0,60}(calificată|avansată)(?![^.]{0,20}nu este)/i
    const offenders = UI_FILES.filter(({ text }) => banned.test(text)).map(
      ({ file }) => file,
    )
    expect(offenders).toEqual([])
  })

  it('documents page renders the shared SIMPLE label, not a local paraphrase', () => {
    const sections = UI_FILES.find(
      ({ file }) => file === 'views/documente/documente-sections.tsx',
    )
    expect(sections?.text).toContain('INTERNAL_SIGNING_LABEL')
    const transaction = UI_FILES.find(
      ({ file }) => file === 'components/features/transactions/transaction-detail.tsx',
    )
    expect(transaction?.text).toContain('nu este o semnătură electronică calificată')
  })

  it('decision doc exists, awaits the owner, and invents no vendor pricing', () => {
    const doc = readFileSync(
      path.join(process.cwd(), 'docs/signing-decision.md'),
      'utf8',
    )
    expect(doc).toContain('awaiting')
    expect(doc).toContain('click-to-sign')
    // No currency amounts: pricing is verified with vendors directly.
    expect(doc).not.toMatch(/\d+\s*(€|EUR|RON|lei)\b/)
    expect(doc).not.toMatch(/per[- ](envelope|signature) (price|cost) of/i)
  })
})
