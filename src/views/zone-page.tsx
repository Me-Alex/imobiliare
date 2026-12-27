'use client'

import { MapPin } from 'lucide-react'
import { ZoneEvidenceTable } from '@/components/zone/zone-evidence-table'
import { PageHero } from '@/components/layout/page-hero'

export function ZonePage() {
  return (
    <>
      <PageHero
        icon={MapPin}
        title="Zone din București"
        description="Fiecare zonă cu dovezile ei: mediană calculată din anunțuri, cu eșantion și dată, separat de referințele orientative"
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Zone' }]}
      />
      <ZoneEvidenceTable />
    </>
  )
}
