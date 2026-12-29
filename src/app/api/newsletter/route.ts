import { NextRequest, NextResponse } from 'next/server'
import { getSafeDb } from '@/lib/edge-db'
import { isValidEmail, normalizeEmail } from '@/lib/validators'
import { rateLimitResponse } from '@/lib/rate-limit'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'

export async function POST(request: NextRequest) {
  // One-shot subscription: tight global limit (3/minute/IP), memory
  // fallback if D1 is down so real subscribers are not turned away.
  const limit = await checkGlobalRateLimit(request, {
    route: 'newsletter', windowMs: 60_000, max: 3, onStoreFailure: 'memory',
  })
  if (limit.limited) {
    return rateLimitResponse(
      limit,
      'Prea multe încercări de abonare. Te rugăm să aștepți un minut.',
    )
  }

  // ── Parse & validate input ──────────────────────────────────
  let email: string | undefined

  try {
    const body = await request.json()
    ;({ email } = body as { email?: string })
  } catch {
    return NextResponse.json(
      { error: 'Corpul cererii nu este valid JSON.' },
      { status: 400 }
    )
  }

  if (typeof email !== 'string' || !isValidEmail(email.trim())) {
    return NextResponse.json(
      { error: 'Adresa de email nu este valida.' },
      { status: 400 }
    )
  }

  const normalizedEmail = normalizeEmail(email)

  // ── Persist to database ─────────────────────────────────────
  const db = await getSafeDb()
  if (!db) {
    return NextResponse.json(
      { error: 'Abonarea nu este disponibilă momentan. Încearcă din nou mai târziu.' },
      { status: 503 },
    )
  }

  try {
    await db.newsletterSubscription.create({
      data: { email: normalizedEmail },
    })
  } catch (error: unknown) {
    const prismaError = error as { code?: unknown }
    // Unique constraint violation — user is already subscribed
    if (prismaError.code === 'P2002') {
      return NextResponse.json({ success: true, message: 'Esti deja abonat!' })
    }

    console.error('Eroare la abonare newsletter:', error)
    return NextResponse.json(
      { error: 'A aparut o eroare. Va rugam incercati din nou.' },
      { status: 500 }
    )
  }

  return NextResponse.json({ success: true, message: 'Multumim pentru abonare!' })
}
