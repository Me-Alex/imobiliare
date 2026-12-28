import { NextRequest, NextResponse } from 'next/server'
import { getZoneBySlugServer } from '@/lib/zone-server'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { listingsInZone } from '@/lib/zone-evidence'
import { MIN_CENTROID_LISTINGS, ZONE_OSM_RADIUS_M, listingsCentroid } from '@/lib/osm-nearby'
import { fetchOsmNearby } from '@/lib/osm-server'

export const dynamic = 'force-dynamic'

/**
 * Zone surroundings from OpenStreetMap (Phase 5 slice 7).
 *
 * The reference point is computed here, server-side, as the median
 * position of the zone's real published listings with coordinates —
 * the client cannot ask for arbitrary coordinates, so this route
 * cannot be used as a general Overpass proxy. Demo listings never
 * contribute. Below MIN_CENTROID_LISTINGS coordinated real listings
 * the answer is an explicit insufficient state, not a guessed centre.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params
  const { zone } = await getZoneBySlugServer(slug)
  if (!zone) {
    return NextResponse.json({ status: 'zone_not_found' }, { status: 404 })
  }

  // Catalogue is capped server-side (200 from Supabase); the sample
  // size is reported so the basis is never overstated.
  const catalogue = await getPublishedPropertiesServer(200)
  const points = listingsInZone(catalogue.properties, zone.name)
    .filter((p) => !p.isDemo && p.lat !== null && p.lng !== null)
    .map((p) => ({ lat: p.lat as number, lng: p.lng as number }))

  const centroid = listingsCentroid(points)
  if (!centroid) {
    return NextResponse.json({
      status: 'insufficient_listings',
      coordinatedListings: points.length,
      minimumListings: MIN_CENTROID_LISTINGS,
    })
  }

  const outcome = await fetchOsmNearby(centroid.center, ZONE_OSM_RADIUS_M)
  if (outcome.status !== 'ok') {
    return NextResponse.json({ status: 'unavailable' })
  }

  return NextResponse.json(
    {
      status: 'ok',
      basis: 'listings_centroid',
      coordinatedListings: centroid.sample,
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
