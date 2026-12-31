/**
 * Signing decision preparation (Phase 91) — inventory + readiness only.
 *
 * No vendor adapter exists and none is added here. The owner decision
 * (keep click-to-sign SIMPLE only, or contract an eIDAS vendor for
 * advanced/qualified) is still open; see docs/signing-decision.md.
 * Nothing here names vendor pricing or claims a vendor capability —
 * candidates must be verified directly by the owner.
 */
import {
  canSatisfyRequirement,
  resolveSigningConfig,
  type SigningConfig,
} from './e-signature'
import { TEMPLATES_IN_ORDER } from './templates'
import type { SignatureRequirement } from './types'

export const SIGNING_DECISION_STATUS = 'awaiting-owner-vendor-choice' as const

export interface SigningTemplateInventoryRow {
  kind: string
  title: string
  requirement: SignatureRequirement
  /** True when internal click-to-sign (SIMPLE) may sign it today. */
  signableInternally: boolean
}

export interface SigningInventory {
  templates: SigningTemplateInventoryRow[]
  simpleCount: number
  advancedOrQualifiedCount: number
  qualifiedCount: number
  /** Templates blocked until an external provider is contracted+built. */
  blockedKinds: string[]
}

export function inventorySigningTemplates(): SigningInventory {
  const templates = TEMPLATES_IN_ORDER.map((template) => ({
    kind: template.kind,
    title: template.title,
    requirement: template.signature,
    signableInternally: template.signature === 'SIMPLE',
  }))
  return {
    templates,
    simpleCount: templates.filter((t) => t.requirement === 'SIMPLE').length,
    advancedOrQualifiedCount: templates.filter(
      (t) => t.requirement === 'ADVANCED_OR_QUALIFIED',
    ).length,
    qualifiedCount: templates.filter((t) => t.requirement === 'QUALIFIED').length,
    blockedKinds: templates.filter((t) => !t.signableInternally).map((t) => t.kind),
  }
}

/** When click-to-sign (SIMPLE) is enough — decision criteria, not legal advice. */
export const CLICK_TO_SIGN_ENOUGH_CRITERIA: readonly string[] = [
  'Documentul confirmă un fapt (de exemplu vizionarea), fără să creeze singur o obligație financiară.',
  'Părțile acceptă o semnătură simplă și riscul probatoriu mai mic este asumat conștient.',
  'Niciun notar, bancă sau partener nu cere semnătură avansată sau calificată pentru acel document.',
  'Identitatea semnatarului este deja cunoscută din cont și din fluxul de vizionare.',
]

/** When an eIDAS vendor is required before the document can be signed in-platform. */
export const VENDOR_REQUIRED_CRITERIA: readonly string[] = [
  'Șablonul cere ADVANCED_OR_QUALIFIED sau QUALIFIED (contracte, mandat, rezervare, predare-primire).',
  'Documentul creează obligații financiare sau de comision pe care părțile vor să le poată proba puternic.',
  'Un notar, o bancă sau un partener cere semnătură avansată/calificată sau echivalență cu semnătura olografă.',
  'Semnatarul nu are cont verificat în platformă sau identitatea trebuie probată de un furnizor calificat.',
]

/** Vendor evaluation criteria keys; scoring/pricing happen outside the repo. */
export const VENDOR_EVALUATION_CRITERIA: readonly string[] = [
  'trusted-list-status',
  'levels-offered-qes-ades',
  'romanian-signer-experience',
  'api-envelope-and-redirect',
  'signed-webhooks-and-retries',
  'timestamps-ltv-evidence-export',
  'eu-data-residency-gdpr-dpa',
  'commercials-verified-directly',
  'support-and-exit-export',
]

export type SigningReadinessState = 'ready' | 'blocked' | 'awaiting-owner'

export interface SigningReadinessItem {
  key: string
  label: string
  state: SigningReadinessState
  detail: string
}

/**
 * Readiness checklist derived from the actual configuration. The
 * adapter item stays blocked until a vendor is chosen and an adapter
 * is implemented — configuring env alone never makes it ready.
 */
export function signingReadiness(
  env: Record<string, string | undefined> = {},
): SigningReadinessItem[] {
  const config: SigningConfig = resolveSigningConfig(env)
  const inventory = inventorySigningTemplates()
  const externalConfigured = config.state === 'external'
  return [
    {
      key: 'internal-simple-labelling',
      label: 'Semnătura internă este etichetată SIMPLE (click-to-sign)',
      state: 'ready',
      detail:
        'INTERNAL_SIGNING_LABEL spune explicit că nu este semnătură avansată sau calificată eIDAS.',
    },
    {
      key: 'simple-templates-signable',
      label: 'Șabloanele SIMPLE se pot semna în platformă',
      state: canSatisfyRequirement(config, 'SIMPLE') ? 'ready' : 'blocked',
      detail: `${inventory.simpleCount} șablon(uri) SIMPLE din ${inventory.templates.length}.`,
    },
    {
      key: 'higher-templates-blocked',
      label: 'Șabloanele avansate/calificate rămân blocate, fără downgrade',
      state: 'blocked',
      detail: `${inventory.blockedKinds.length} șabloane blocate: ${inventory.blockedKinds.join(', ')}.`,
    },
    {
      key: 'vendor-choice',
      label: 'Alegerea furnizorului eIDAS (sau decizia de a rămâne SIMPLE-only)',
      state: 'awaiting-owner',
      detail: 'Decizie a proprietarului; niciun furnizor nu este contractat sau recomandat aici.',
    },
    {
      key: 'external-config',
      label: 'Configurare externă completă (nume furnizor + chei în secretele Worker)',
      state: externalConfigured ? 'ready' : 'awaiting-owner',
      detail: externalConfigured
        ? 'Variabilele sunt setate; asta singur nu activează semnarea externă.'
        : 'SIGNING_PROVIDER=external cere SIGNING_PROVIDER_NAME, SIGNING_API_KEY și SIGNING_WEBHOOK_SECRET.',
    },
    {
      key: 'vendor-adapter',
      label: 'Adaptor de furnizor implementat și testat în sandbox',
      state: 'blocked',
      detail:
        'Nu există adaptor; placeholder-ul extern refuză fiecare operațiune în loc să simuleze semnături.',
    },
    {
      key: 'webhook-fail-closed',
      label: 'Webhook de semnare fail-closed (HMAC, secret obligatoriu)',
      state: 'ready',
      detail: 'Fără secret, semnătură sau timestamp valid, webhook-ul este respins.',
    },
    {
      key: 'envelope-migration',
      label: 'Migrarea envelope aplicată manual în Supabase',
      state: 'awaiting-owner',
      detail:
        '20261229010000_signing_envelope.sql este în coada manuală; starea aplicării nu este verificată din cod.',
    },
  ]
}
