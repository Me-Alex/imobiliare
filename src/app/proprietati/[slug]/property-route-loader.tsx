'use client'

import { MotionConfig } from 'framer-motion'
import { ThemeProvider } from 'next-themes'
import { PropertyRouteClient } from './property-route-client'
import type { Property } from '@/lib/types'

export function PropertyRouteLoader({ property }: { property: Property }) {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <PropertyRouteClient property={property} />
      </ThemeProvider>
    </MotionConfig>
  )
}
