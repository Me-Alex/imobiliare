import { describe, expect, it } from 'vitest'
import {
  INTERACTIVE_DOCUMENT_TEMPLATES,
  renderCanonicalDocumentText,
} from './interactive-templates'
import {
  computeCanonicalDocumentHash,
  computeDocumentProgress,
  validateRomanianCnp,
} from './validation'
import {
  canAccessSignedDocument,
  canActorSignRole,
  MemorySignedDocumentsStore,
  signInteractiveDocument,
  type SignedDocumentRecord,
} from './signed-documents-store'
import { generateSignedDocumentPdf } from './signed-pdf'
import type { AuthenticatedActor } from '@/lib/sb-d1/auth'
import { MemorySbStore } from '@/lib/sb-d1/store'

function makeActor(id: string, email: string, role: 'CLIENT' | 'OWNER' | 'AGENT' | 'ADMIN', isActive = true): AuthenticatedActor {
  const now = new Date().toISOString()
  return {
    user: {
      id,
      email,
      password_hash: 'hash',
      user_metadata: {},
      app_metadata: {},
      email_confirmed_at: now,
      created_at: now,
      updated_at: now,
    },
    role,
    isActive,
  }
}

const VALID_VIEWING_VALUES: Record<string, string> = {
  viewing_date: '2027-01-15',
  signing_place: 'București',
  client_name: 'Ion Popescu',
  client_address: 'Str. Aviatorilor nr. 10, Sector 1, București',
  client_id_series: 'CI seria RK nr. 123456',
  client_cnp: '1900101400012',
  client_phone: '0722123456',
  client_email: 'ion.popescu@exemplu.ro',
  agent_name: 'Andrei Ionescu',
  property_address: 'Bd. Primăverii nr. 24, Sector 1, București',
  property_description: 'Apartament 3 camere, et. 4',
  viewing_time: '14:30',
  client_notes: 'Fără observații.',
}

describe('Interactive Romanian Legal Documents — Validation, Hashing, Locking, Multi-Party Signing & Access Control', () => {
  it('validates Romanian CNP including length, date, county code, and official control digit', () => {
    expect(validateRomanianCnp('1900101400012').valid).toBe(true)
    expect(validateRomanianCnp('1900101400019').valid).toBe(false) // bad control digit
    expect(validateRomanianCnp('1900231400011').valid).toBe(false) // Feb 31
    expect(validateRomanianCnp('1900101990011').valid).toBe(false) // bad county 99
    expect(validateRomanianCnp('12345').valid).toBe(false)
  })

  it('tracks required field progress, validation errors, and jump-to-next-missing field', () => {
    const tpl = INTERACTIVE_DOCUMENT_TEMPLATES.viewing_report
    const partial = { ...VALID_VIEWING_VALUES, client_cnp: '1900101400019', client_email: 'bad-email', property_address: '' }
    const progress = computeDocumentProgress(tpl.fields, partial)
    expect(progress.isValid).toBe(false)
    expect(progress.errors.client_cnp).toBeTruthy()
    expect(progress.errors.client_email).toBeTruthy()
    expect(progress.errors.property_address).toBeTruthy()
    expect(progress.nextMissingKey).toBe('client_cnp')

    const validProgress = computeDocumentProgress(tpl.fields, VALID_VIEWING_VALUES)
    expect(validProgress.isValid).toBe(true)
    expect(validProgress.percent).toBe(100)
    expect(validProgress.nextMissingKey).toBeNull()
  })

  it('computes deterministic SHA-256 hashes that detect any tampering', async () => {
    const tpl = INTERACTIVE_DOCUMENT_TEMPLATES.viewing_report
    const text1 = renderCanonicalDocumentText(tpl, 'HQS-2027-001', VALID_VIEWING_VALUES)
    const h1 = await computeCanonicalDocumentHash({
      documentNumber: 'HQS-2027-001',
      kind: tpl.kind,
      title: tpl.title,
      renderedText: text1,
      fieldValues: VALID_VIEWING_VALUES,
    })
    const h2 = await computeCanonicalDocumentHash({
      documentNumber: 'HQS-2027-001',
      kind: tpl.kind,
      title: tpl.title,
      renderedText: text1,
      fieldValues: { ...VALID_VIEWING_VALUES },
    })
    expect(h1).toHaveLength(64)
    expect(h1).toBe(h2)

    const tamperedValues = { ...VALID_VIEWING_VALUES, client_name: 'Ion Popescu Modificat' }
    const textTampered = renderCanonicalDocumentText(tpl, 'HQS-2027-001', tamperedValues)
    const hTampered = await computeCanonicalDocumentHash({
      documentNumber: 'HQS-2027-001',
      kind: tpl.kind,
      title: tpl.title,
      renderedText: textTampered,
      fieldValues: tamperedValues,
    })
    expect(hTampered).not.toBe(h1)
  })

  it('enforces access control, locks document on signature, supports multi-party signing, and produces a signed PDF with audit page', async () => {
    const docStore = new MemorySignedDocumentsStore()
    const sbStore = new MemorySbStore()
    await sbStore.ensureInitialized()

    const client = makeActor('u-client', 'ion.popescu@exemplu.ro', 'CLIENT')
    const stranger = makeActor('u-other', 'stranger@exemplu.ro', 'CLIENT')
    const suspended = makeActor('u-client', 'ion.popescu@exemplu.ro', 'CLIENT', false)
    const agent = makeActor('u-agent', 'agent@hqsimobiliare.ro', 'AGENT')

    const tpl = INTERACTIVE_DOCUMENT_TEMPLATES.viewing_report
    const now = new Date().toISOString()
    const doc: SignedDocumentRecord = {
      id: 'doc-1',
      kind: 'viewing_report',
      title: tpl.title,
      documentNumber: 'HQS-2027-TEST01',
      status: 'AWAITING_SIGNATURE',
      createdBy: client.user.id,
      viewingId: null,
      propertyId: null,
      fieldValues: VALID_VIEWING_VALUES,
      renderedText: renderCanonicalDocumentText(tpl, 'HQS-2027-TEST01', VALID_VIEWING_VALUES),
      contentSha256: null,
      pdfStoragePath: null,
      requiredSigners: [
        { role: 'CLIENT', label: 'Client', userId: client.user.id, email: client.user.email },
        { role: 'AGENT', label: 'Agent HQS', userId: null, email: null },
      ],
      createdAt: now,
      updatedAt: now,
      lockedAt: null,
    }
    await docStore.saveDocument(doc)

    // Access control checks
    expect(canAccessSignedDocument(null, doc)).toBe(false)
    expect(canAccessSignedDocument(suspended, doc)).toBe(false)
    expect(canAccessSignedDocument(stranger, doc)).toBe(false)
    expect(canAccessSignedDocument(client, doc)).toBe(true)
    expect(canAccessSignedDocument(agent, doc)).toBe(true)
    expect(canActorSignRole(client, doc, 'AGENT')).toBe(false)
    expect(canActorSignRole(agent, doc, 'AGENT')).toBe(true)

    // Consent required
    const noConsent = await signInteractiveDocument({
      docStore,
      sbStore,
      actor: client,
      documentId: doc.id,
      signerRole: 'CLIENT',
      signerName: 'Ion Popescu',
      signerPlace: 'București',
      signatureMethod: 'TYPED',
      signatureTypedText: 'Ion Popescu',
      consentAccepted: false,
      ipAddress: '203.0.113.10',
      userAgent: 'Vitest/1.0',
    })
    expect(noConsent.ok).toBe(false)

    // Client signs -> PARTIALLY_SIGNED & locked with SHA-256
    const sig1 = await signInteractiveDocument({
      docStore,
      sbStore,
      actor: client,
      documentId: doc.id,
      signerRole: 'CLIENT',
      signerName: 'Ion Popescu',
      signerPlace: 'București',
      signatureMethod: 'TYPED',
      signatureTypedText: 'Ion Popescu',
      consentAccepted: true,
      ipAddress: '203.0.113.10',
      userAgent: 'Vitest/1.0',
    })
    expect(sig1.ok).toBe(true)
    if (!sig1.ok) return
    expect(sig1.document.status).toBe('PARTIALLY_SIGNED')
    expect(sig1.document.lockedAt).toBeTruthy()
    expect(sig1.document.contentSha256).toHaveLength(64)

    // Duplicate sign for same role rejected (409)
    const dup = await signInteractiveDocument({
      docStore,
      sbStore,
      actor: client,
      documentId: doc.id,
      signerRole: 'CLIENT',
      signerName: 'Ion Popescu',
      signerPlace: 'București',
      signatureMethod: 'TYPED',
      signatureTypedText: 'Ion Popescu',
      consentAccepted: true,
      ipAddress: '203.0.113.10',
      userAgent: 'Vitest/1.0',
    })
    expect(dup.ok).toBe(false)
    if (!dup.ok) expect(dup.status).toBe(409)

    // Agent countersigns -> SIGNED
    const sig2 = await signInteractiveDocument({
      docStore,
      sbStore,
      actor: agent,
      documentId: doc.id,
      signerRole: 'AGENT',
      signerName: 'Andrei Ionescu',
      signerPlace: 'București',
      signatureMethod: 'TYPED',
      signatureTypedText: 'Andrei Ionescu',
      consentAccepted: true,
      ipAddress: '198.51.100.5',
      userAgent: 'Vitest-Agent/1.0',
    })
    expect(sig2.ok).toBe(true)
    if (!sig2.ok) return
    expect(sig2.document.status).toBe('SIGNED')
    expect(sig2.signatures).toHaveLength(2)

    // Stored PDF in private client-documents bucket
    const storedPdf = await sbStore.getStorageObject('client-documents', sig2.document.pdfStoragePath!)
    expect(storedPdf).not.toBeNull()
    expect(storedPdf!.content_type).toBe('application/pdf')

    // Standalone PDF generator produces valid multi-page PDF (%PDF-)
    const pdfBytes = await generateSignedDocumentPdf({
      documentNumber: sig2.document.documentNumber,
      title: sig2.document.title,
      status: sig2.document.status,
      template: tpl,
      fieldValues: VALID_VIEWING_VALUES,
      contentSha256: sig2.document.contentSha256!,
      lockedAt: sig2.document.lockedAt,
      signatures: sig2.signatures.map((s) => ({
        signerRole: s.signerRole,
        signerName: s.signerName,
        signerEmail: s.signerEmail,
        signerPlace: s.signerPlace,
        signatureMethod: s.signatureMethod,
        signatureDataUrl: s.signatureDataUrl,
        signatureTypedText: s.signatureTypedText,
        signedAt: s.signedAt,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        documentSha256: s.documentSha256,
      })),
    })
    const header = new TextDecoder().decode(pdfBytes.slice(0, 5))
    expect(header).toBe('%PDF-')
    expect(pdfBytes.byteLength).toBeGreaterThan(2000)
  })

  it('uses the official company details and renders empty optional fields cleanly in every template', async () => {
    const { HQS_LETTERHEAD_DEFAULTS, INTERACTIVE_DOCUMENT_LIST } = await import('./interactive-templates')
    expect(HQS_LETTERHEAD_DEFAULTS).toMatchObject({
      companyName: 'HQS IMOBILIARE S.R.L.',
      cui: '52014343',
      tradeRegistry: 'J2025044682007',
      registeredOffice: 'București, Sector 6, Str. Sg. Constantin Moise nr. 5D',
      email: 'contact@hqsimobiliare.ro',
      website: 'https://hqsimobiliare.ro',
    })
    expect('phone' in HQS_LETTERHEAD_DEFAULTS).toBe(false)

    for (const template of INTERACTIVE_DOCUMENT_LIST) {
      const values = Object.fromEntries(
        template.fields.filter((f) => f.required).map((f) => [f.key, f.defaultValue || 'Valoare test']),
      )
      const rendered = renderCanonicalDocumentText(template, 'HQS-2027-HEADER', values)
      expect(rendered).toContain('CUI: 52014343 | Reg. Com.: J2025044682007')
      expect(rendered).toContain('București, Sector 6, Str. Sg. Constantin Moise nr. 5D')
      expect(rendered.toLowerCase()).not.toContain('de confirmat')
      expect(rendered).not.toContain('[____________]')
      expect(JSON.stringify(template).toLowerCase()).not.toContain('de confirmat')
    }

    const tpl = INTERACTIVE_DOCUMENT_TEMPLATES.viewing_report
    const withoutNotes = renderCanonicalDocumentText(tpl, 'HQS-2027-HEADER', { ...VALID_VIEWING_VALUES, client_notes: '' })
    expect(withoutNotes).not.toContain('Observații consemnate cu ocazia vizionării:')
    const withNotes = renderCanonicalDocumentText(tpl, 'HQS-2027-HEADER', VALID_VIEWING_VALUES)
    expect(withNotes).toContain('Observații consemnate cu ocazia vizionării: Fără observații.')

    const handover = INTERACTIVE_DOCUMENT_TEMPLATES.handover_protocol
    const handoverText = renderCanonicalDocumentText(handover, 'HQS-2027-HEADER', {
      keys_count: '2',
      meter_electric: '14250 kWh',
    })
    expect(handoverText).toContain('energie electrică 14250 kWh, gaz —, apă —.')

    const pdfBytes = await generateSignedDocumentPdf({
      documentNumber: 'HQS-2027-HEADER',
      title: tpl.title,
      status: 'SIGNED',
      template: tpl,
      fieldValues: { ...VALID_VIEWING_VALUES, client_notes: '' },
      contentSha256: 'a'.repeat(64),
      signatures: [],
    })
    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe('%PDF-')
  })
})
