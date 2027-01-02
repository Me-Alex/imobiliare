import { NextResponse, type NextRequest } from 'next/server'
import { authenticateRequestToken } from '@/lib/sb-d1/auth'
import { resolveSbStore } from '@/lib/sb-d1/store'
import { getInteractiveTemplate, renderCanonicalDocumentText } from '@/lib/documents/interactive-templates'
import { canAccessSignedDocument, resolveSignedDocumentsStore } from '@/lib/documents/signed-documents-store'
import { computeDocumentProgress } from '@/lib/documents/validation'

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

  const signatures = await docStore.listSignatures(doc.id)
  return NextResponse.json({ document: { ...doc, signatures } }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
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
  if (doc.lockedAt || doc.status === 'SIGNED' || doc.status === 'PARTIALLY_SIGNED') {
    return NextResponse.json(
      { error: 'Documentul este blocat după semnare și nu mai poate fi modificat.' },
      { status: 409 },
    )
  }

  const template = getInteractiveTemplate(doc.kind)
  if (!template) return NextResponse.json({ error: 'Șablon invalid.' }, { status: 400 })

  const body = (await request.json().catch(() => ({}))) as {
    fieldValues?: Record<string, string>
    status?: 'DRAFT' | 'AWAITING_SIGNATURE'
  }

  const nextValues: Record<string, string> = { ...doc.fieldValues }
  if (body.fieldValues && typeof body.fieldValues === 'object') {
    for (const [k, v] of Object.entries(body.fieldValues)) {
      if (typeof v === 'string') nextValues[k] = v
    }
  }

  const progress = computeDocumentProgress(template.fields, nextValues)
  const nextStatus: 'DRAFT' | 'AWAITING_SIGNATURE' =
    body.status === 'AWAITING_SIGNATURE' && progress.isValid ? 'AWAITING_SIGNATURE' : 'DRAFT'

  const updated = {
    ...doc,
    fieldValues: nextValues,
    renderedText: renderCanonicalDocumentText(template, doc.documentNumber, nextValues),
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  }
  await docStore.saveDocument(updated)

  return NextResponse.json({ document: { ...updated, signatures: [] }, progress })
}
