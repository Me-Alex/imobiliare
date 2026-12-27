'use client'

import { useEffect, useState } from 'react'
import { Heart } from 'lucide-react'
import { PageContainer, PageHero } from '@/components/layout'
import { PropertyCard } from '@/components/property/property-card'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/ui/page-state'
import { getPropertiesByIds } from '@/lib/api'
import type { Property } from '@/lib/types'
import { useAppStore } from '@/store/use-app-store'

export function FavoritePage() {
  const favorites = useAppStore((state) => state.favorites)
  const navigateTo = useAppStore((state) => state.navigateTo)
  const [properties, setProperties] = useState<Property[] | null>(null)

  useEffect(() => {
    let cancelled = false
    if (favorites.length === 0) return
    getPropertiesByIds(favorites)
      .then((props) => { if (!cancelled) setProperties(props) })
      .catch(() => { if (!cancelled) setProperties([]) })
    return () => { cancelled = true }
  }, [favorites])

  return (
    <>
      <PageHero
        icon={Heart}
        title="Favorite"
        description="Proprietățile salvate pentru comparație și vizionări."
        breadcrumb={[{ label: 'Cont', page: 'dashboard' }, { label: 'Favorite' }]}
      />
      <PageContainer as="section" className="py-6 sm:py-8">
        {favorites.length > 0 && properties === null ? (
          <PageState compact tone="loading" title="Se încarcă favoritele" description="Pregătim proprietățile salvate." />
        ) : !properties || properties.length === 0 ? (
          <PageState
            title="Nu ai proprietăți favorite"
            description="Salvează o proprietate din catalog ca să o regăsești aici."
            action={<Button onClick={() => navigateTo('proprietati')}>Vezi proprietățile</Button>}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {properties.map((property) => (
              <PropertyCard key={property.id} property={property} viewMode="grid" />
            ))}
          </div>
        )}
      </PageContainer>
    </>
  )
}
