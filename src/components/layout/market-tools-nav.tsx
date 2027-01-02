'use client'

import { ArrowRight, Compass } from 'lucide-react'
import { PageContainer } from '@/components/layout/page-shell'
import { MARKET_TOOLS_NAVIGATION } from '@/lib/navigation-config'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/use-app-store'

export function MarketToolsNav() {
  const currentPage = useAppStore((state) => state.currentPage)
  const navigateTo = useAppStore((state) => state.navigateTo)

  return (
    <div className="border-b border-border/70 bg-card/75 backdrop-blur-sm">
      <PageContainer className="flex flex-wrap items-center justify-between gap-2.5 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="hidden shrink-0 items-center gap-1.5 text-xs font-semibold text-muted-foreground lg:inline-flex">
            <Compass className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Instrumente de piață:</span>
          </span>

          <nav
            aria-label="Instrumente de piață și calculatoare"
            className="scroll-horizontal flex min-w-0 items-center gap-1 overflow-x-auto rounded-xl border border-border/70 bg-muted/45 p-1"
          >
            {MARKET_TOOLS_NAVIGATION.map((tool) => {
              const Icon = tool.icon
              const active = currentPage === tool.page
              return (
                <button
                  key={tool.page}
                  type="button"
                  onClick={() => navigateTo(tool.page)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-all sm:px-3 sm:text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active
                      ? 'border border-primary/25 bg-card font-semibold text-foreground shadow-2xs'
                      : 'border border-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground',
                  )}
                >
                  <Icon
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      active ? 'text-primary' : 'text-muted-foreground',
                    )}
                    aria-hidden="true"
                  />
                  <span className="whitespace-nowrap">{tool.shortLabel}</span>
                  {tool.badge ? (
                    <span className="rounded bg-primary/12 px-1.5 py-0.2 text-[10px] font-bold text-primary">
                      {tool.badge}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => navigateTo('proprietati')}
          className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-primary/25 bg-primary/[0.08] px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 sm:inline-flex"
        >
          <span>Vezi proprietățile</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </PageContainer>
    </div>
  )
}
