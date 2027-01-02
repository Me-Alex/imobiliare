import { NextResponse, type NextRequest } from 'next/server'
import { authenticateRequestToken } from '@/lib/sb-d1/auth'
import { resolveSbStore } from '@/lib/sb-d1/store'
import { getInteractiveTemplate } from '@/lib/documents/interactive-templates'
import {
  canAccessSignedDocument,
  loadPdfFontsFromOrigin,
  resolveSignedDocumentsStore,
} from '@/lib/documents/signed-documents-store'
import { generateSignedDocumentPdf, type PdfSignatureRecord } from '@/lib/documents/signed-pdf'
import { computeCanonicalDocumentHash } from '@/lib/documents/validation'

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const sbStore = await resolveSbStore()
  const actor = await authenticateRequestToken(sbStore, request)
  if (!actor || !actor.isActive) {
    return NextResponse.json({ error: 'Authentication required' }, { status: actor ? 403 : 401 })
  }

  const { id } = await context.params
  const docStore = await resolveSignedDocumentsStore()
  const doc = await docStore.getDocumentById(id)
  if (!doc) return NextResponse.json({ error: 'Documentul nu a fost găsit.' }, { status: 404 })
  if (!canAccessSignedDocument(actor, doc)) {
    return NextResponse.json({ error: 'Acces interzis.' }, { status: 403 })
  }

  const template = getInteractiveTemplate(doc.kind)
  if (!template) return NextResponse.json({ error: 'Șablon invalid.' }, { status: 400 })

  // Serve cached PDF from private D1 storage if already generated for locked doc
  if (doc.pdfStoragePath && doc.lockedAt) {
    const stored = await sbStore.getStorageObject('client-documents', doc.pdfStoragePath)
    if (stored) {
      return new Response(base64ToBytes(stored.data_base64) as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${doc.documentNumber}.pdf"`,
          'Cache-Control': 'private, no-store',
        },
      })
    }
  }

  const signatures = await docStore.listSignatures(doc.id)
  const contentSha256 =
    doc.contentSha256 ||
    (await computeCanonicalDocumentHash({
      documentNumber: doc.documentNumber,
      kind: doc.kind,
      title: doc.title,
      renderedText: doc.renderedText,
      fieldValues: doc.fieldValues,
    }))
  const origin = new URL(request.url).origin
  const fonts = await loadPdfFontsFromOrigin(origin)

  const pdfBytes = await generateSignedDocumentPdf({
    documentNumber: doc.documentNumber,
    title: doc.title,
    status: doc.status,
    template,
    fieldValues: doc.fieldValues,
    contentSha256,
    lockedAt: doc.lockedAt,
    signatures: signatures.map((s): PdfSignatureRecord => ({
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
    fonts,
  })

  return new Response(pdfBytes as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${doc.documentNumber}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
