import { NextResponse, type NextRequest } from 'next/server'
import { authenticateRequestToken } from '@/lib/sb-d1/auth'
import { resolveSbStore } from '@/lib/sb-d1/store'
import {
  resolveSignedDocumentsStore,
  signInteractiveDocument,
} from '@/lib/documents/signed-documents-store'
import type { SignerPartyRole } from '@/lib/documents/interactive-templates'

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const sbStore = await resolveSbStore()
  const actor = await authenticateRequestToken(sbStore, request)
  if (!actor || !actor.isActive) {
    return NextResponse.json({ error: 'Authentication required' }, { status: actor ? 403 : 401 })
  }

  const { id } = await context.params
  const body = (await request.json().catch(() => ({}))) as {
    signerRole?: SignerPartyRole
    signerName?: string
    signerPlace?: string
    signatureMethod?: 'DRAWN' | 'TYPED'
    signatureDataUrl?: string | null
    signatureTypedText?: string | null
    consentAccepted?: boolean
  }

  const ipAddress =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  const userAgent = request.headers.get('user-agent') || 'unknown'
  const origin = new URL(request.url).origin

  const docStore = await resolveSignedDocumentsStore()
  const result = await signInteractiveDocument({
    docStore,
    sbStore,
    actor,
    documentId: id,
    signerRole: body.signerRole || (actor.role === 'OWNER' ? 'OWNER' : actor.role === 'AGENT' || actor.role === 'ADMIN' ? 'AGENT' : 'CLIENT'),
    signerName: String(body.signerName || ''),
    signerPlace: String(body.signerPlace || 'București'),
    signatureMethod: body.signatureMethod === 'DRAWN' ? 'DRAWN' : 'TYPED',
    signatureDataUrl: body.signatureDataUrl ?? null,
    signatureTypedText: body.signatureTypedText ?? null,
    consentAccepted: Boolean(body.consentAccepted),
    ipAddress,
    userAgent,
    origin,
  })

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }

  return NextResponse.json(
    {
      document: { ...result.document, signatures: result.signatures },
      signature: result.signature,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  )
}
