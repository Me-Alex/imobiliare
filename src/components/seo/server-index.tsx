import Link from 'next/link'
import type { Property, Zone } from '@/lib/types'
import { formatPrice } from '@/lib/utils'

/**
 * Server-rendered index of listings/zones. The interactive catalogue is
 * client-fetched, so without this the raw HTML of public routes carries
 * no listing content for crawlers or no-JS visitors. Rendered visibly
 * (not hidden) as an editorial index; demo data is labelled Demo.
 */
export function ServerListingIndex({ properties, isDemo, heading }: {
  properties: Property[]
  isDemo: boolean
  heading: string
}) {
  if (properties.length === 0) return null
  return (
    <section aria-label={heading} className="border-t bg-background">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <h2 className="font-serif text-2xl tracking-tight">{heading}</h2>
        {isDemo && (
          <p className="mt-2 text-sm text-muted-foreground">
            Anunțuri demonstrative (Demo) — catalogul real nu este încă publicat.
          </p>
        )}
        <ul className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {properties.map((property) => (
            <li key={property.slug} className="border-b border-border/60 pb-3">
              <Link href={`/proprietati/${property.slug}`} className="font-medium hover:underline">
                {property.title}
              </Link>
              <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                {property.zone}, {property.city} · {property.areaSqm} m²
                {property.rooms ? ` · ${property.rooms} camere` : ''} ·{' '}
                {formatPrice(property.price, property.currency)}
                {property.isDemo ? ' · Demo' : ''}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function ServerZoneIndex({ zones, isDemo }: { zones: Zone[]; isDemo: boolean }) {
  if (zones.length === 0) return null
  return (
    <section aria-label="Zone din București" className="border-t bg-background">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <h2 className="font-serif text-2xl tracking-tight">Zone din București</h2>
        {isDemo && (
          <p className="mt-2 text-sm text-muted-foreground">
            Zone demonstrative (Demo) — datele reale nu sunt încă publicate.
          </p>
        )}
        <ul className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {zones.map((zone) => (
            <li key={zone.slug} className="border-b border-border/60 pb-3">
              <Link href={`/zone/${zone.slug}`} className="font-medium hover:underline">
                {zone.name}
              </Link>
              <p className="mt-1 text-sm text-muted-foreground">
                {zone.sector ?? 'București'}
                {zone._count ? ` · ${zone._count.properties} anunțuri publicate` : ''}
                {zone.isDemo ? ' · Demo' : ''}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
