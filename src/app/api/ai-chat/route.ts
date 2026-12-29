import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { aiChat } from '@/lib/ai-edge'
import {
  buildCatalogueReply,
  buildChatSystemPrompt,
  buildGroundingContext,
  verifyReply,
} from '@/lib/ai-chat-grounding'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { checkGlobalRateLimit, rateLimitUnavailableResponse } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Grounded catalogue chat (Phase 7 slice 5).
 *
 * Previously the model answered from its own memory — prices, zones
 * and availability were invented. Now every answer is grounded in
 * retrieved published listings (demo excluded): the model may only
 * use the supplied context, must cite listing slugs, and its reply
 * is verified (slugs + euro amounts) before being shown. A reply
 * that invents facts, or a missing AI provider, falls back to a
 * deterministic catalogue summary labelled generatedBy: 'catalogue'.
 */

const CATALOGUE_LIMIT = 500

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
    return NextResponse.json({ error: 'Cererea nu conține JSON valid.' }, { status: 400 })
  }

  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Trimite un mesaj între 1 și 1.000 de caractere.' },
      { status: 400 },
    )
  }

  const catalogue = await getPublishedPropertiesServer(CATALOGUE_LIMIT)
  const context = buildGroundingContext(catalogue.properties, parsed.data.message)

  const catalogueAnswer = () =>
    NextResponse.json({
      reply: buildCatalogueReply(context),
      sources: context.sources,
      generatedBy: 'catalogue' as const,
      catalogueSize: context.catalogueSize,
    })

  try {
    const reply = await aiChat(
      buildChatSystemPrompt(context),
      parsed.data.message,
      parsed.data.history,
    )
    const verification = verifyReply(reply, context)
    if (!verification.ok) {
      console.warn(
        '[ai-chat] reply failed grounding verification, using catalogue answer:',
        verification.inventedSlugs,
        verification.inventedAmounts,
      )
      return catalogueAnswer()
    }
    return NextResponse.json({
      reply,
      sources: context.sources,
      generatedBy: 'ai' as const,
      catalogueSize: context.catalogueSize,
    })
  } catch (error) {
    // No provider configured / provider down: answer from the
    // catalogue deterministically instead of faking a model reply
    // or failing the surface outright.
    console.warn(
      '[ai-chat] AI provider unavailable, using catalogue answer:',
      error instanceof Error ? error.message : error,
    )
    return catalogueAnswer()
  }
}
