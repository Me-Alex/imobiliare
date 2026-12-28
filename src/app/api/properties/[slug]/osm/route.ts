import { NextRequest, NextResponse } from 'next/server'
import { getPropertyBySlugServer } from '@/lib/property-server'
import { LISTING_OSM_RADIUS_M } from '@/lib/osm-nearby'
import { fetchOsmNearby } from '@/lib/osm-server'

export const dynamic = 'force-dynamic'

/**
 * Listing surroundings from OpenStreetMap (Phase 5 slice 7), replacing
 * the old external Google-search links with named points and
 * straight-line distances from the listing's published position.
 * Demo listings and listings without coordinates get an explicit
 * absence state — coordinates are never guessed, and the client
 * cannot supply its own (no Overpass proxy abuse).
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params
  const property = await getPropertyBySlugServer(slug)
  if (!property) {
    return NextResponse.json({ status: 'not_found' }, { status: 404 })
  }
  if (property.isDemo) {
    return NextResponse.json({ status: 'demo' })
  }
  if (property.lat === null || property.lng === null) {
    return NextResponse.json({ status: 'no_coordinates' })
  }

  const outcome = await fetchOsmNearby(
    { lat: property.lat, lng: property.lng },
    LISTING_OSM_RADIUS_M,
  )
  if (outcome.status !== 'ok') {
    return NextResponse.json({ status: 'unavailable' })
  }

  return NextResponse.json(
    {
      status: 'ok',
      basis: 'listing_position',
      fetchedAt: outcome.fetchedAt,
      result: outcome.result,
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
      },
    },
  )
}
