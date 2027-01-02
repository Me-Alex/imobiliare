import { NextRequest, NextResponse } from 'next/server'
import { getSafeDb } from '@/lib/edge-db'
import { isValidEmail } from '@/lib/validators'
import { createIpRateLimiter, getClientIp, rateLimitResponse } from '@/lib/rate-limit'
import { verifySameOrigin } from '@/lib/csrf'

// 5 submissions per minute per IP — generous for a real visitor, cheap to defeat
// for an attacker but enough to block casual spam and scripted floods.
const contactRateLimiter = createIpRateLimiter({ windowMs: 60_000, max: 5 })

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request)
  if (csrfError) return csrfError

  // ── Rate limit ──────────────────────────────────────────────
  const ip = getClientIp(request)
  const limit = contactRateLimiter.check(ip)
  if (limit.limited) {
    return rateLimitResponse(
      limit,
      'Ai trimis prea multe mesaje recent. Te rugăm să aștepți un minut.',
    )
  }

  // ── Parse & validate input ──────────────────────────────────
  let name: string | undefined
  let email: string | undefined
  let phone: string | undefined
  let message: string | undefined
  let propertyTitle: string | undefined
  let propertyId: string | undefined
  let privacyAccepted: boolean | undefined

  try {
    const body = await request.json()
    ;({ name, email, phone, message, propertyTitle, propertyId, privacyAccepted } = body as {
      name?: string
      email?: string
      phone?: string
      message?: string
      propertyTitle?: string
      propertyId?: string
      privacyAccepted?: boolean
    })
  } catch {
    return NextResponse.json(
      { error: 'Corpul cererii nu este valid JSON.' },
      { status: 400 }
    )
  }

  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return NextResponse.json(
      { error: 'Numele este obligatoriu si trebuie sa aiba cel putin 2 caractere.' },
      { status: 400 }
    )
  }

  if (!email || !isValidEmail(email)) {
    return NextResponse.json(
      { error: 'Adresa de email nu este valida.' },
      { status: 400 }
    )
  }

  if (!phone || typeof phone !== 'string' || phone.trim().length < 10) {
    return NextResponse.json(
      { error: 'Numarul de telefon este obligatoriu (minim 10 caractere).' },
      { status: 400 }
    )
  }

  if (!message || typeof message !== 'string' || message.trim().length < 10) {
    return NextResponse.json(
      { error: 'Mesajul este obligatoriu si trebuie sa aiba cel putin 10 caractere.' },
      { status: 400 }
    )
  }

  if (privacyAccepted !== true) {
    return NextResponse.json(
      { error: 'Confirmarea informării privind protecția datelor este obligatorie.' },
      { status: 400 }
    )
  }

  // ── Persist to database ─────────────────────────────────────
  const db = await getSafeDb()
  if (!db) {
    // No database on edge — accept submission silently (demo mode)
    return NextResponse.json({ success: true, message: 'Mesajul a fost trimis cu succes!' })
  }

  try {
    await db.contactSubmission.create({
      data: {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        message: `${message.trim()}\n\n[Consimțământ contact: ${new Date().toISOString()}${propertyId ? `; proprietate: ${propertyId}` : ''}]`,
        propertyTitle: propertyTitle?.trim() || null,
      },
    })
  } catch (error: unknown) {
    const prismaError = error as { code?: unknown; message?: unknown }
    if (prismaError.code === 'P2002') {
      console.error('Prisma error saving contact:', prismaError.code, prismaError.message)
    } else {
      console.error('Eroare la trimiterea formularului de contact:', error)
    }
    return NextResponse.json(
      { error: 'A aparut o eroare la trimiterea mesajului. Va rugam incercati din nou.' },
      { status: 500 }
    )
  }

  return NextResponse.json({ success: true, message: 'Mesajul a fost trimis cu succes!' })
}
