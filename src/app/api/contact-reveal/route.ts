import { NextRequest, NextResponse } from 'next/server'
import { hasResponse, requireAccountRole, requireAuthenticatedAccount } from '@/lib/server-admin-auth'
import { quotaExceededMessage } from '@/lib/account-quotas'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import {
  isContactRevealSchemaMissingError,
  normalizeRevealedContact,
  revealUnavailableReason,
  REVEAL_UNAVAILABLE_LABELS,
} from '@/lib/contact-reveal'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MIGRATION_FILE = '20261231050000_contact_reveal.sql'

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

/**
 * Contact reveal (Phase 83). POST: signed-in, rate-limited per
 * account; the reveal_agent_contact RPC enforces opt-in/active/agent
 * and logs the disclosure in the same operation. Unavailable answers
 * carry the reason class and point at the contact form — never a
 * placeholder. PATCH: an AGENT/ADMIN toggles own opt-in (default off;
 * nobody is opted in by anyone else).
 */
export async function POST(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if (hasResponse(account)) return account.response

  const limit = await checkGlobalRateLimit(request, {
    route: 'contact-reveal',
    windowMs: 60 * 60_000,
    max: 20,
    onStoreFailure: 'memory',
    identity: account.userId,
  })
  if (limit.limited) {
    return rateLimitResponse(limit, `${quotaExceededMessage('contact-reveal')} Poți folosi și formularul de contact.`)
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Cererea nu conține JSON valid.' }, { status: 400, headers: NO_STORE })
  }
  if (!isUuid(body.agentId)) {
    return NextResponse.json({ error: 'ID de agent invalid.' }, { status: 400, headers: NO_STORE })
  }
  const propertyId = isUuid(body.propertyId) ? body.propertyId : null

  const { data, error } = await account.client.rpc('reveal_agent_contact', {
    p_agent_id: body.agentId,
    p_property_id: propertyId,
  })
  if (error) {
    if (isContactRevealSchemaMissingError(error)) {
      return NextResponse.json(
        {
          error: REVEAL_UNAVAILABLE_LABELS.migration_pending,
          code: 'migration_pending',
          migration: MIGRATION_FILE,
          available: false,
        },
        { status: 503, headers: NO_STORE },
      )
    }
    const reason = revealUnavailableReason(error.message)
    if (reason) {
      return NextResponse.json(
        { available: false, reason, error: REVEAL_UNAVAILABLE_LABELS[reason] },
        { status: 404, headers: NO_STORE },
      )
    }
    return NextResponse.json(
      { available: false, error: 'Datele de contact nu au putut fi afișate. Folosește formularul de contact.' },
      { status: 500, headers: NO_STORE },
    )
  }
  const contact = normalizeRevealedContact(Array.isArray(data) ? data[0] : data)
  if (!contact) {
    return NextResponse.json(
      { available: false, reason: 'no_contact', error: REVEAL_UNAVAILABLE_LABELS.no_contact },
      { status: 404, headers: NO_STORE },
    )
  }
  return NextResponse.json(
    {
      available: true,
      contact,
      notice: 'Afișarea a fost înregistrată în jurnalul de contact al agentului.',
    },
    { headers: NO_STORE },
  )
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAccountRole(request, ['AGENT', 'ADMIN'])
  if ('response' in auth) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Cererea nu conține JSON valid.' }, { status: 400, headers: NO_STORE })
  }
  if (typeof body.optIn !== 'boolean') {
    return NextResponse.json({ error: 'Valoarea optIn trebuie să fie booleană.' }, { status: 400, headers: NO_STORE })
  }
  const { data, error } = await auth.client
    .from('profiles')
    .update({ contact_reveal_opt_in: body.optIn })
    .eq('id', auth.userId)
    .select('id,contact_reveal_opt_in,phone,email')
    .maybeSingle()
  if (error) {
    if (isContactRevealSchemaMissingError(error)) {
      return NextResponse.json(
        {
          error: 'Opțiunea NU a fost salvată: funcția nu este încă activă în baza de date (migrare în așteptare).',
          code: 'migration_pending',
          migration: MIGRATION_FILE,
        },
        { status: 503, headers: NO_STORE },
      )
    }
    return NextResponse.json({ error: 'Opțiunea nu a putut fi salvată.' }, { status: 500, headers: NO_STORE })
  }
  const hasContact = Boolean(data?.phone?.trim() || data?.email?.trim())
  return NextResponse.json(
    {
      optIn: Boolean(data?.contact_reveal_opt_in),
      hasContact,
      notice: body.optIn && !hasContact
        ? 'Ai activat afișarea, dar nu ai telefon/email înregistrat în profil; vizitatorii vor vedea „indisponibil” până le completezi.'
        : body.optIn
          ? 'Utilizatorii autentificați îți pot afișa datele de contact; fiecare afișare este înregistrată.'
          : 'Datele tale de contact nu mai pot fi afișate direct.',
    },
    { headers: NO_STORE },
  )
}

export async function GET(request: NextRequest) {
  const auth = await requireAccountRole(request, ['AGENT', 'ADMIN'])
  if ('response' in auth) return auth.response
  const { data, error } = await auth.client
    .from('profiles')
    .select('contact_reveal_opt_in,phone,email')
    .eq('id', auth.userId)
    .maybeSingle()
  if (error) {
    if (isContactRevealSchemaMissingError(error)) {
      return NextResponse.json(
        { error: REVEAL_UNAVAILABLE_LABELS.migration_pending, code: 'migration_pending', migration: MIGRATION_FILE },
        { status: 503, headers: NO_STORE },
      )
    }
    return NextResponse.json({ error: 'Opțiunea nu a putut fi încărcată.' }, { status: 500, headers: NO_STORE })
  }
  const { count } = await auth.client
    .from('contact_reveal_log')
    .select('id', { count: 'exact', head: true })
    .eq('agent_id', auth.userId)
  return NextResponse.json(
    {
      optIn: Boolean(data?.contact_reveal_opt_in),
      hasContact: Boolean(data?.phone?.trim() || data?.email?.trim()),
      revealCount: count ?? null,
    },
    { headers: NO_STORE },
  )
}
