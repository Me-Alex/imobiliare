import { NextRequest, NextResponse } from 'next/server'
import { getSafeDb } from '@/lib/edge-db'
import { isValidEmail, normalizeEmail } from '@/lib/validators'
import { createIpRateLimiter, getClientIp, rateLimitResponse } from '@/lib/rate-limit'
import { verifySameOrigin } from '@/lib/csrf'

// Newsletter is a one-shot subscription. Keep the limit tight so a script
// can't burn through the address space.
const newsletterRateLimiter = createIpRateLimiter({ windowMs: 60_000, max: 3 })

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request)
  if (csrfError) return csrfError

  const ip = getClientIp(request)
  const limit = newsletterRateLimiter.check(ip)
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
