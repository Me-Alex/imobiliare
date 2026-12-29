'use client'

import { ShareButtons } from '@/components/share-buttons'
import type { Property } from '@/lib/types'
import { formatPrice } from '@/lib/utils'

interface PropertyShareButtonsProps {
  property: Property
}

export function PropertyShareButtons({ property }: PropertyShareButtonsProps) {
  const price = formatPrice(property.price, property.currency || 'EUR')
  return (
    <ShareButtons
      path={`/proprietati/${encodeURIComponent(property.slug)}`}
      title={`${property.title} — ${price}`}
      text={`${property.title}\n${price}\n${property.zone}, București${property.isDemo ? '\nAnunț demonstrativ' : ''}`}
    />
  )
}
