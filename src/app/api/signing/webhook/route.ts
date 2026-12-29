import { NextRequest, NextResponse } from 'next/server'
import {
  resolveSigningConfig,
  verifySigningWebhook,
} from '@/lib/documents/e-signature'

export const dynamic = 'force-dynamic'

/**
 * Signing-provider webhook (Phase 6 slice 3).
 *
 * Fail-closed at every step:
 * - external provider not configured  -> 503, nothing processed;
 * - missing/invalid HMAC signature   -> 401 (secret unset also rejects);
 * - valid signature but no vendor adapter yet -> 501, nothing mutated.
 *
 * When a vendor is chosen, the adapter verifies with the vendor's exact
 * scheme, then applies envelope status transitions (canTransitionEnvelope)
 * to document_signers and writes document_events audit entries. Until
 * then this endpoint exists so the URL/contract is stable and testable,
 * not to simulate signing events.
 */
export async function POST(request: NextRequest) {
  const config = resolveSigningConfig(process.env)
  if (config.state !== 'external') {
    return NextResponse.json(
      { error: 'signing_not_configured' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const body = await request.text()
  const verification = await verifySigningWebhook({
    secret: process.env.SIGNING_WEBHOOK_SECRET,
    body,
    signatureHeader: request.headers.get('x-signing-signature'),
    timestampHeader: request.headers.get('x-signing-timestamp'),
  })
  if (!verification.ok) {
    return NextResponse.json(
      { error: 'invalid_signature' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  return NextResponse.json(
    { error: 'signing_adapter_not_implemented' },
    { status: 501, headers: { 'Cache-Control': 'no-store' } },
  )
}
