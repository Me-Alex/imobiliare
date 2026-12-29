import { NextResponse } from 'next/server'
import { getSafeDb } from '@/lib/edge-db'
import { MOCK_PROPERTIES, MOCK_ZONES } from '@/lib/mock-data'
import { canServeDemoData, dataUnavailableBody } from '@/lib/data-source'

export async function GET() {
  const db = await getSafeDb()
  if (db) {
    try {
      const [zones, weeklyData, totalProperties] = await Promise.all([
        db.zone.findMany({
          orderBy: { sortOrder: 'asc' },
        }),
        db.marketData.findMany({
          orderBy: [{ week: 'asc' }, { zone: 'asc' }],
        }),
        db.property.count({ where: { status: 'PUBLISHED' } }),
      ])

      const avgResult = await db.property.aggregate({
        _avg: { pricePerSqm: true },
        where: { status: 'PUBLISHED', pricePerSqm: { not: null } },
      })
      const avgPriceSqm = avgResult._avg.pricePerSqm
        ? Math.round(avgResult._avg.pricePerSqm)
        : 0

      // No initial value: zones[0] is Zone | undefined under
      // noUncheckedIndexedAccess once Prisma types are generated (CI),
      // which made the accumulator possibly undefined. Length is checked.
      const topZone = zones.length > 0 ? zones.reduce((top, z) => {
        return (z.avgPriceSqm ?? 0) > (top.avgPriceSqm ?? 0) ? z : top
      }) : null

      return NextResponse.json({
        zones,
        weeklyData,
        summary: {
          totalProperties,
          avgPriceSqm,
          totalZones: zones.length,
          topZone: topZone ? { name: topZone.name, avgPriceSqm: topZone.avgPriceSqm } : null,
        },
      })
    } catch (error) {
      console.error('DB query error:', error)
      if (!canServeDemoData(process.env)) {
        return NextResponse.json(dataUnavailableBody(), { status: 503 })
      }
    }
  }

  if (!canServeDemoData(process.env)) {
    return NextResponse.json(dataUnavailableBody(), { status: 503 })
  }
  // Demo summary is computed from the demo catalogue itself and
  // labelled demo:true — no hardcoded market figures.
  const demoPerSqm = MOCK_PROPERTIES
    .filter((property) => property.areaSqm > 0)
    .map((property) => property.price / property.areaSqm)
  const demoTopZone = MOCK_ZONES.length > 0
    ? MOCK_ZONES.reduce((top, zone) => ((zone.avgPriceSqm ?? 0) > (top.avgPriceSqm ?? 0) ? zone : top))
    : null
  return NextResponse.json({
    demo: true,
    zones: MOCK_ZONES,
    weeklyData: [],
    summary: {
      totalProperties: MOCK_PROPERTIES.length,
      avgPriceSqm: demoPerSqm.length
        ? Math.round(demoPerSqm.reduce((sum, value) => sum + value, 0) / demoPerSqm.length)
        : 0,
      totalZones: MOCK_ZONES.length,
      topZone: demoTopZone ? { name: demoTopZone.name, avgPriceSqm: demoTopZone.avgPriceSqm } : null,
    },
  })
}