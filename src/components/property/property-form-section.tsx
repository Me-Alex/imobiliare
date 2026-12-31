'use client'

import type { ElementType, ReactNode } from 'react'
import { CheckCircle2, Circle } from 'lucide-react'
import { PageSurface } from '@/components/layout/page-shell'
import { cn } from '@/lib/utils'

interface ListingSectionProps {
  id: string
  step: number
  icon: ElementType
  title: string
  description: string
  complete: boolean
  optional?: boolean
  children: ReactNode
}

export function ListingSection({
  id,
  step,
  icon,
  title,
  description,
  complete,
  optional = false,
  children,
}: ListingSectionProps) {
  const Icon = icon

  return (
    <div id={id} tabIndex={-1} className="scroll-mt-32 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <PageSurface as="section" className="overflow-hidden rounded-xl" tone="default">
        <div className="flex items-start justify-between gap-4 border-b px-5 py-4 sm:px-6">
          <div className="flex min-w-0 gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold sm:text-base">{step}. {title}</h2>
              <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{description}</p>
            </div>
          </div>
          <span className={cn(
            'inline-flex shrink-0 items-center gap-1.5 pt-1 text-xs',
            complete ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground',
          )}>
            {complete ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
            {complete ? 'Complet' : optional ? 'Opțional' : 'De completat'}
          </span>
        </div>
        <div className="p-5 sm:p-6">{children}</div>
      </PageSurface>
    </div>
  )
}

export function formatFormPrice(value: string, currency: string) {
  const price = Number(value)
  return price > 0 ? `${price.toLocaleString('ro-RO')} ${currency}` : 'Preț nesetat'
}
