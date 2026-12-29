import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  AIServiceConfigurationError,
  AIServiceUnavailableError,
  aiChat,
} from '@/lib/ai-edge'
import { checkGlobalRateLimit, rateLimitUnavailableResponse } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const requestSchema = z.object({
  message: z.string().trim().min(1).max(1_000),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().trim().min(1).max(1_000),
  })).max(12).default([]),
})

export async function POST(request: NextRequest) {
  // Cost-bearing (AI generation): global D1 count, fail closed if the
  // store is down rather than opening an unbounded window.
  const limit = await checkGlobalRateLimit(request, {
    route: 'ai-chat', windowMs: 60_000, max: 10, onStoreFailure: 'closed',
  })
  if (limit.store === 'unavailable') return rateLimitUnavailableResponse()
  if (limit.limited) {
    return rateLimitResponse(limit, 'Prea multe solicitări. Încearcă din nou peste un minut.')
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Cererea nu contine JSON valid.' }, { status: 400 })
  }

  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Trimite un mesaj intre 1 si 1.000 de caractere.' },
      { status: 400 },
    )
  }

  const systemPrompt = 'Esti un asistent virtual pentru HQS Imobiliare, o platforma de analiza imobiliara din Bucuresti. Raspunde scurt si util in limba romana despre proprietati, zone, preturi, piete imobiliare, sfaturi de cumparare sau vanzare. Daca esti intrebat despre alte subiecte, redirectioneaza politicos spre imobiliare. Maximum 3 propozitii.'

  try {
    const reply = await aiChat(systemPrompt, parsed.data.message, parsed.data.history)
    return NextResponse.json({ reply })
  } catch (error) {
    console.error('AI chat request failed:', error)
    const status = error instanceof AIServiceConfigurationError || error instanceof AIServiceUnavailableError
      ? 503
      : 500
    return NextResponse.json(
      { error: 'Asistentul nu este disponibil momentan. Incearca din nou mai tarziu.' },
      { status },
    )
  }
}
