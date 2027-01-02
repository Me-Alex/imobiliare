import { NextResponse, type NextRequest } from 'next/server'
import { authenticateRequestToken } from '@/lib/sb-d1/auth'
import { resolveSbStore } from '@/lib/sb-d1/store'
import {
  getInteractiveTemplate,
  renderCanonicalDocumentText,
  type InteractiveDocumentKind,
} from '@/lib/documents/interactive-templates'
import {
  generateDocumentNumber,
  resolveSignedDocumentsStore,
  type RequiredSignerEntry,
  type SignedDocumentRecord,
} from '@/lib/documents/signed-documents-store'
import { computeDocumentProgress } from '@/lib/documents/validation'

export async function GET(request: NextRequest) {
  const sbStore = await resolveSbStore()
  const actor = await authenticateRequestToken(sbStore, request)
  if (!actor || !actor.isActive) {
    return NextResponse.json({ error: 'Authentication required' }, { status: actor ? 403 : 401 })
  }

  const docStore = await resolveSignedDocumentsStore()
  const docs = await docStore.listDocumentsForActor(actor)
  const withSigs = await Promise.all(
    docs.map(async (doc) => ({
      ...doc,
      signatures: await docStore.listSignatures(doc.id),
    })),
  )

  return NextResponse.json({ documents: withSigs }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: NextRequest) {
  const sbStore = await resolveSbStore()
  const actor = await authenticateRequestToken(sbStore, request)
  if (!actor || !actor.isActive) {
    return NextResponse.json({ error: 'Authentication required' }, { status: actor ? 403 : 401 })
  }

  const body = (await request.json().catch(() => ({}))) as {
    kind?: string
    viewingId?: string | null
    propertyId?: string | null
    fieldValues?: Record<string, string>
    status?: 'DRAFT' | 'AWAITING_SIGNATURE'
    recipientEmail?: string | null
    recipientName?: string | null
    recipientRole?: 'CLIENT' | 'OWNER' | null
  }

  const template = getInteractiveTemplate(body.kind || '')
  if (!template) {
    return NextResponse.json({ error: 'Tip de document invalid.' }, { status: 400 })
  }

  const fieldValues: Record<string, string> = {}
  if (body.fieldValues && typeof body.fieldValues === 'object') {
    for (const [k, v] of Object.entries(body.fieldValues)) {
      if (typeof v === 'string') fieldValues[k] = v
    }
  }

  const progress = computeDocumentProgress(template.fields, fieldValues)
  const isStaffSend = (actor.role === 'AGENT' || actor.role === 'ADMIN') && Boolean(body.recipientEmail?.trim())
  const requestedStatus =
    body.status === 'AWAITING_SIGNATURE' && (progress.isValid || isStaffSend)
      ? 'AWAITING_SIGNATURE'
      : 'DRAFT'
  const nowIso = new Date().toISOString()
  const docNumber = generateDocumentNumber()

  const requiredSigners: RequiredSignerEntry[] = template.parties.map((p) => {
    const isCreatorRole =
      (p.role === 'CLIENT' && actor.role === 'CLIENT') ||
      (p.role === 'OWNER' && actor.role === 'OWNER') ||
      (p.role === 'AGENT' && (actor.role === 'AGENT' || actor.role === 'ADMIN'))
    return {
      role: p.role,
      label: p.label,
      userId: isCreatorRole ? actor.user.id : null,
      email:
        p.role === 'CLIENT'
          ? ((body.recipientRole !== 'OWNER' && body.recipientEmail?.trim()) || fieldValues.client_email || (isCreatorRole ? actor.user.email : null))
          : p.role === 'OWNER'
            ? ((body.recipientRole === 'OWNER' && body.recipientEmail?.trim()) || fieldValues.owner_email || (isCreatorRole ? actor.user.email : null))
            : isCreatorRole
              ? actor.user.email
              : null,
      name:
        p.role === 'CLIENT'
          ? ((body.recipientRole !== 'OWNER' && body.recipientName?.trim()) || fieldValues.client_name || null)
          : p.role === 'OWNER'
            ? ((body.recipientRole === 'OWNER' && body.recipientName?.trim()) || fieldValues.owner_name || null)
            : (fieldValues.agent_name || null),
    }
  })

  const doc: SignedDocumentRecord = {
    id: crypto.randomUUID(),
    kind: template.kind as InteractiveDocumentKind,
    title: template.title,
    documentNumber: docNumber,
    status: requestedStatus,
    createdBy: actor.user.id,
    viewingId: body.viewingId ? String(body.viewingId) : null,
    propertyId: body.propertyId ? String(body.propertyId) : null,
    fieldValues,
    renderedText: renderCanonicalDocumentText(template, docNumber, fieldValues),
    contentSha256: null,
    pdfStoragePath: null,
    requiredSigners,
    createdAt: nowIso,
    updatedAt: nowIso,
    lockedAt: null,
  }

  const docStore = await resolveSignedDocumentsStore()
  await docStore.saveDocument(doc)

  return NextResponse.json({ document: { ...doc, signatures: [] }, progress }, { status: 201 })
}
