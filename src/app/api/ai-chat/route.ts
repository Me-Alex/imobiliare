import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { aiChat } from '@/lib/ai-edge'
import {
  buildMarketContextSummary,
  generateGroundedRealEstateReply,
  loadMarketSnapshot,
} from '@/lib/ai-real-estate-advisor'
import { createIpRateLimiter, getClientIp, rateLimitResponse } from '@/lib/rate-limit'
import { verifySameOrigin } from '@/lib/csrf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const aiChatRateLimiter = createIpRateLimiter({ windowMs: 60_000, max: 15 })

const requestSchema = z.object({
  message: z.string().trim().min(1).max(1_000),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().trim().min(1).max(2_000),
  })).max(12).default([]),
})

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request)
  if (csrfError) return csrfError

  const limit = aiChatRateLimiter.check(getClientIp(request))
  if (limit.limited) {
    return rateLimitResponse(
      limit,
      'Prea multe solicitări. Încearcă din nou peste un minut.',
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Cererea nu conține JSON valid.' }, { status: 400 })
  }

  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Trimite un mesaj între 1 și 1.000 de caractere.' },
      { status: 400 },
    )
  }

  const snapshot = await loadMarketSnapshot()
  const fallback = generateGroundedRealEstateReply(
    parsed.data.message,
    parsed.data.history,
    snapshot,
  )

  if (!process.env.ZAI_API_KEY) {
    return NextResponse.json({
      reply: fallback.reply,
      suggestions: fallback.suggestions,
      source: 'advisor',
    })
  }

  const marketContext = buildMarketContextSummary(snapshot)
  const systemPrompt =
    'Ești consultantul virtual HQS Imobiliare pentru București. Răspunde clar, onest și concis în limba română (maximum 4 propoziții) folosind datele reale din platformă. ' +
    'Când recomanzi o proprietate, include calea ei (/proprietati/slug). Dacă ești întrebat despre alte subiecte, redirecționează politicos spre imobiliare.\n\n' +
    marketContext

  try {
    const reply = await aiChat(systemPrompt, parsed.data.message, parsed.data.history)
    return NextResponse.json({
      reply,
      suggestions: fallback.suggestions,
      source: 'llm',
    })
  } catch (error) {
    console.warn('[ai-chat] falling back to grounded advisor:', error instanceof Error ? error.message : error)
    return NextResponse.json({
      reply: fallback.reply,
      suggestions: fallback.suggestions,
      source: 'advisor',
    })
  }
}
