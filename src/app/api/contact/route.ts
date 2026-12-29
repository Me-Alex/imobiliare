import { NextRequest, NextResponse } from 'next/server'
import { getSafeDb } from '@/lib/edge-db'
import { isValidEmail } from '@/lib/validators'
import { rateLimitResponse } from '@/lib/rate-limit'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'

export async function POST(request: NextRequest) {
  // ── Rate limit ──────────────────────────────────────────────
  // 5 submissions/minute/IP, counted globally in D1. Cheap write route:
  // a D1 outage falls back to the per-isolate cap rather than losing mail.
  const limit = await checkGlobalRateLimit(request, {
    route: 'contact', windowMs: 60_000, max: 5, onStoreFailure: 'memory',
  })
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
  let agentName: string | undefined
  let agentId: string | undefined
  let privacyAccepted: boolean | undefined

  try {
    const body = await request.json()
    ;({ name, email, phone, message, propertyTitle, propertyId, agentName, agentId, privacyAccepted } = body as {
      name?: string
      email?: string
      phone?: string
      message?: string
      propertyTitle?: string
      propertyId?: string
      agentName?: string
      agentId?: string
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

  // Requested public agent (Phase 10 slice 1): recorded on the
  // submission so staff can route it; it does not assign a lead by
  // itself. Only a well-formed id + short plain name are kept.
  const cleanAgentName =
    typeof agentName === 'string'
      ? agentName.replace(/[\[\]\r\n;]/g, ' ').trim().slice(0, 80)
      : ''
  const cleanAgentId =
    typeof agentId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(agentId)
      ? agentId
      : ''
  const requestedAgent =
    cleanAgentName && cleanAgentId ? `${cleanAgentName} (${cleanAgentId})` : ''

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
        message: `${message.trim()}\n\n[Consimțământ contact: ${new Date().toISOString()}${propertyId ? `; proprietate: ${propertyId}` : ''}${requestedAgent ? `; agent solicitat: ${requestedAgent}` : ''}]`,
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
      { error: 'A apărut o eroare la trimiterea mesajului. Vă rugăm încercați din nou.' },
      { status: 500 }
    )
  }

  return NextResponse.json({ success: true, message: 'Mesajul a fost trimis cu succes!' })
}
