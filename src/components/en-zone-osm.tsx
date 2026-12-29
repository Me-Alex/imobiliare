'use client'

import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { OsmNearby } from '@/components/osm-nearby'

/** English OSM surroundings for /en/zones/[slug] (Phase 10 slice 2). */
export function EnZoneOsm({ slug }: { slug: string }) {
  const [queryClient] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={queryClient}>
      <OsmNearby
        endpoint={`/api/zones/${encodeURIComponent(slug)}/osm`}
        basisLabel="from the centre of the zone's listings"
        locale="en"
      />
    </QueryClientProvider>
  )
}
