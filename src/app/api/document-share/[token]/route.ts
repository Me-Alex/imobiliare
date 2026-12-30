import { NextRequest, NextResponse } from 'next/server'

import {
  hashDocumentShareToken,
  isDocumentShareTokenFormat,
  isDocumentVaultMissingError,
} from '@/lib/document-vault'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { createServiceRoleSupabaseClient } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

/** Explicit row shapes; no inferred types. */
interface ShareDownloadRow {
  expires_at?: unknown
  revoked_at?: unknown
  client_documents?: {
    storage_bucket?: unknown
    storage_path?: unknown
    file_name?: unknown
  } | null
}

/**
 * Shared document download (Phase 55). The bearer token in the path is
 * the only credential, so it is high-entropy, stored hash-only,
 * expiring and revocable; this route is rate-limited and read-only.
 * Expiry/revocation are re-checked here against the share row (the
 * metadata RPC is not trusted for file delivery), then a 120-second
 * signed URL is minted with the service-role client — the bucket
 * itself stays private and anon has no Storage access. Unknown,
 * malformed, expired and revoked tokens all answer the same 404.
 * Without SUPABASE_SERVICE_ROLE_KEY the route honestly answers 503
 * (the share page labels this state instead of offering the button).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const limit = await checkGlobalRateLimit(request, {
    route: 'document-share', windowMs: 3600_000, max: 60, onStoreFailure: 'memory',
  })
  if (limit.limited) {
    return rateLimitResponse(limit, 'Prea multe cereri. Încearcă mai târziu.')
  }

  const { token } = await params
  if (!isDocumentShareTokenFormat(token)) {
    return new NextResponse('Not found', { status: 404 })
  }

  const service = createServiceRoleSupabaseClient()
  if (!service) {
    return new NextResponse('Document sharing download is not activated yet.', { status: 503 })
  }

  const tokenHash = await hashDocumentShareToken(token)
  const { data, error } = await service
    .from('document_shares')
    .select('expires_at, revoked_at, client_documents(storage_bucket, storage_path, file_name)')
    .eq('token_hash', tokenHash)
    .maybeSingle()
  if (error) {
    return new NextResponse(
      isDocumentVaultMissingError(error)
        ? 'Document sharing is not activated yet.'
        : 'Document sharing unavailable.',
      { status: 503 },
    )
  }

  const row = data as ShareDownloadRow | null
  const document = row?.client_documents
  const expiresAt = typeof row?.expires_at === 'string' ? new Date(row.expires_at).getTime() : NaN
  if (
    !row
    || row.revoked_at
    || !Number.isFinite(expiresAt)
    || expiresAt <= Date.now()
    || typeof document?.storage_bucket !== 'string'
    || typeof document?.storage_path !== 'string'
  ) {
    return new NextResponse('Not found', { status: 404 })
  }

  const { data: signed, error: signError } = await service.storage
    .from(document.storage_bucket)
    .createSignedUrl(document.storage_path, 120, {
      download: typeof document.file_name === 'string' ? document.file_name : true,
    })
  if (signError || !signed?.signedUrl) {
    return new NextResponse('Document sharing unavailable.', { status: 503 })
  }

  const response = NextResponse.redirect(signed.signedUrl, 302)
  // Bearer-token content: never shared caches, never indexed.
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}
