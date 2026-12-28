import { NextRequest, NextResponse } from 'next/server'
import { getSafeDb } from '@/lib/edge-db'
import { MOCK_PROPERTIES } from '@/lib/mock-data'
import { getPublishedSupabaseProperties } from '@/lib/supabase-properties'
import { canServeDemoData, dataUnavailableBody } from '@/lib/data-source'
import type { Property } from '@/lib/types'

/**
 * Properties by id, for compare (2-3 selected in the UI) and the favorites
 * shortlist (any count). Supabase is canonical and wins on conflict, same
 * merge as the catalog — this is also how the recorded price-change
 * summary (Phase 5 slice 2) reaches compare/favorites. D1 rows are
 * legacy inventory filling the gaps; demo only when allowed.
 */
export async function POST(request: NextRequest) {
  const body = await request.json()
  const { ids } = body as { ids?: string[] }

  if (
    !ids ||
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > 50 ||
    ids.some((id) => typeof id !== 'string' || !id)
  ) {
    return NextResponse.json(
      { error: 'Trebuie să trimiți între 1 și 50 de ID-uri valide.' },
      { status: 400 }
    )
  }
  const wanted = [...new Set(ids)]

  const byId = new Map<string, Property>()
  const db = await getSafeDb()
  let dbFailed = false
  if (db) {
    try {
      const properties = (await db.property.findMany({
        where: { id: { in: wanted } },
      })) as unknown as Property[]
      for (const property of properties) byId.set(property.id, property)
    } catch (error) {
      console.error('DB query error:', error)
      dbFailed = true
    }
  }

  const supabaseProperties = await getPublishedSupabaseProperties()
  for (const property of supabaseProperties) {
    if (wanted.includes(property.id)) byId.set(property.id, property)
  }

  const properties = wanted
    .map((id) => byId.get(id))
    .filter((property): property is Property => Boolean(property))
  if (properties.length > 0) {
    return NextResponse.json({ properties })
  }

  if (dbFailed && !canServeDemoData(process.env)) {
    return NextResponse.json(dataUnavailableBody(), { status: 503 })
  }
  if (!canServeDemoData(process.env)) {
    return NextResponse.json(
      { error: 'Nu s-au găsit suficiente proprietăți valide.' },
      { status: 404 }
    )
  }
  // Demo data
  const demoProperties = MOCK_PROPERTIES.filter((p) => wanted.includes(p.id))
  if (demoProperties.length === 0) {
    return NextResponse.json(
      { error: 'Nu s-au găsit suficiente proprietăți valide.' },
      { status: 404 }
    )
  }
  return NextResponse.json({ properties: demoProperties, demo: true })
}
