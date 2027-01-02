'use client'

import { useState } from 'react'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  LayoutDashboard,
  Network,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { PageContainer } from '@/components/layout/page-shell'
import {
  PLATFORM_FLOW_TRACKS,
  PLATFORM_TREE_BRANCHES,
  type FlowPersonaId,
  type PlatformNodeAction,
} from '@/lib/platform-flow-data'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/use-app-store'
import type { PageKey } from '@/store/slices/navigation'

interface PlatformFlowTreeProps {
  /** Compact mode when rendered inside a modal/drawer */
  compact?: boolean
  /** Default visibility of the 4-branch complete tree */
  defaultShowFullTree?: boolean
  /** Optional callback after selecting any destination (e.g. close modal) */
  onAfterSelect?: () => void
  /** Optional callback to open Favorites drawer */
  onOpenFavorites?: () => void
}

export function PlatformFlowTree({
  compact = false,
  defaultShowFullTree = true,
  onAfterSelect,
  onOpenFavorites,
}: PlatformFlowTreeProps) {
  const navigateTo = useAppStore((state) => state.navigateTo)
  const setChatOpen = useAppStore((state) => state.setChatOpen)
  const [activeTrackId, setActiveTrackId] = useState<FlowPersonaId>('buyer')
  const [showFullTree, setShowFullTree] = useState(defaultShowFullTree)

  const activeTrack =
    PLATFORM_FLOW_TRACKS.find((track) => track.id === activeTrackId) ??
    PLATFORM_FLOW_TRACKS[0]

  const goToPage = (page: PageKey) => {
    navigateTo(page)
    onAfterSelect?.()
  }

  const runLeafAction = (action: PlatformNodeAction) => {
    if (action.kind === 'page') {
      navigateTo(action.page)
    } else if (action.kind === 'chat') {
      setChatOpen(true)
    } else if (action.kind === 'favorites') {
      if (onOpenFavorites) {
        onOpenFavorites()
      } else {
        navigateTo('proprietati')
      }
    }
    onAfterSelect?.()
  }

  const content = (
    <div className="space-y-8">
      {/* Header + Persona Selector */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/[0.08] px-3 py-1 text-xs font-semibold text-primary">
            <Network className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ghid vizual interactiv · Înțeles de oricine</span>
          </div>
          <h2
            className={cn(
              'mt-3 font-bold tracking-tight text-foreground',
              compact ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl lg:text-4xl',
            )}
          >
            Cum funcționează platforma HQS, pas cu pas
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Alege ce vrei să faci și vezi traseul clar, fără termeni complicați. Fiecare pas are buton direct către funcționalitatea potrivită.
          </p>
        </div>

        {/* Persona Switcher Tabs */}
        <div
          role="tablist"
          aria-label="Alege obiectivul tău pe platformă"
          className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-border/80 bg-muted/60 p-1.5"
        >
          {PLATFORM_FLOW_TRACKS.map((track) => {
            const selected = track.id === activeTrack.id
            return (
              <button
                key={track.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTrackId(track.id)}
                className={cn(
                  'rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-card/80 hover:text-foreground',
                )}
              >
                {track.tabLabel}
              </button>
            )
          })}
        </div>
      </div>

      {/* Selected Persona Step-by-Step Visual Flow */}
      <div
        role="tabpanel"
        aria-label={activeTrack.tabLabel}
        className="rounded-3xl border border-border/80 bg-card/95 p-4 shadow-xs sm:p-6 lg:p-7"
      >
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
          <div>
            <Badge variant="secondary" className="mb-1.5 bg-primary/10 text-primary">
              {activeTrack.badge}
            </Badge>
            <h3 className="text-lg font-semibold tracking-tight sm:text-xl">
              {activeTrack.headline}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
              {activeTrack.summary}
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 rounded-xl"
            onClick={() => goToPage('dashboard')}
          >
            <LayoutDashboard className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Mergi la parcursul meu din cont</span>
          </Button>
        </div>

        {/* Connected 4-Step Flow Cards */}
        <ol className="relative grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {activeTrack.steps.map((step, index) => {
            const StepIcon = step.icon
            const isLast = index === activeTrack.steps.length - 1
            return (
              <li
                key={`${activeTrack.id}-step-${step.stepNumber}`}
                className="relative flex flex-col justify-between rounded-2xl border border-border/75 bg-background/70 p-4 transition-all hover:border-primary/40 hover:shadow-sm sm:p-5"
              >
                {/* Desktop directional connector pill between step cards */}
                {!isLast ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-3 top-9 z-10 hidden h-6 w-6 items-center justify-center rounded-full border border-primary/30 bg-card text-primary shadow-2xs xl:flex"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </div>
                ) : null}

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/12 px-2.5 py-0.5 text-xs font-bold text-primary">
                      Pasul {step.stepNumber}
                    </span>
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <StepIcon className="h-4.5 w-4.5" aria-hidden="true" />
                    </div>
                  </div>

                  <h4 className="mt-3 text-base font-semibold leading-snug text-foreground">
                    {step.title}
                  </h4>
                  <p className="mt-0.5 text-xs font-medium text-primary">
                    {step.subtitle}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                    {step.description}
                  </p>

                  <ul className="mt-3.5 space-y-1.5 border-t border-border/50 pt-3">
                    {step.features.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start gap-1.5 text-xs text-foreground/85"
                      >
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 flex flex-col gap-1.5 pt-2">
                  <Button
                    size="sm"
                    className="w-full justify-between rounded-xl"
                    onClick={() => goToPage(step.primaryAction.page)}
                  >
                    <span>{step.primaryAction.label}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </Button>
                  {step.secondaryAction ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-full justify-between rounded-lg px-2.5 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => goToPage(step.secondaryAction!.page)}
                    >
                      <span>{step.secondaryAction.label}</span>
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      </div>

      {/* Visual Functionality Tree (Root -> Trunk -> 4 Clear Branches -> Clickable Leaves) */}
      <div className="rounded-3xl border border-border/80 bg-muted/25 p-4 sm:p-6 lg:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
              <GitBranch className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight sm:text-lg">
                Arborele complet al platformei HQS Imobiliare
              </h3>
              <p className="text-xs text-muted-foreground sm:text-sm">
                Toate funcționalitățile grupate logic în 4 ramuri simple — apasă pe oricare pentru a o deschide.
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={showFullTree}
            onClick={() => setShowFullTree((prev) => !prev)}
            className="gap-1.5 rounded-xl"
          >
            <span>{showFullTree ? 'Restrânge arborele' : 'Deschide arborele complet'}</span>
            {showFullTree ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </div>

        {showFullTree ? (
          <div className="mt-6" data-testid="platform-visual-tree">
            {/* Tree Root Node */}
            <div className="flex flex-col items-center">
              <div className="inline-flex items-center gap-2.5 rounded-2xl border-2 border-primary/35 bg-card px-4 py-2.5 shadow-xs">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="text-left">
                  <span className="block text-xs font-bold uppercase tracking-wider text-primary">
                    Rădăcina platformei
                  </span>
                  <span className="block text-sm font-semibold text-foreground">
                    HQS Imobiliare · Caută, Verifică, Vizitează și Semnează
                  </span>
                </div>
              </div>
              {/* Visual Vertical Trunk + Horizontal Connector Line on Desktop */}
              <div className="h-5 w-0.5 bg-primary/35" aria-hidden="true" />
              <div
                className="hidden h-0.5 w-[78%] rounded-full bg-gradient-to-r from-emerald-500/40 via-primary/45 to-amber-500/40 xl:block"
                aria-hidden="true"
              />
            </div>

            {/* 4 Branches */}
            <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 xl:mt-0 xl:grid-cols-4">
              {PLATFORM_TREE_BRANCHES.map((branch) => {
                const BranchIcon = branch.icon
                return (
                  <div key={branch.id} className="flex flex-col items-center">
                    {/* Vertical branch stem on XL */}
                    <div className="hidden h-4 w-0.5 bg-primary/30 xl:block" aria-hidden="true" />

                    <section
                      aria-label={branch.title}
                      className={cn(
                        'flex h-full w-full flex-col rounded-2xl border p-4 transition-colors',
                        branch.accentClass,
                      )}
                    >
                      {/* Branch Header */}
                      <div className="mb-3.5 border-b border-border/60 pb-3">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                              branch.badgeClass,
                            )}
                          >
                            {branch.order}
                          </span>
                          <span
                            className={cn(
                              'flex h-8 w-8 items-center justify-center rounded-lg',
                              branch.iconBgClass,
                            )}
                          >
                            <BranchIcon className="h-4 w-4" aria-hidden="true" />
                          </span>
                        </div>
                        <h4 className="mt-2 text-base font-bold text-foreground">
                          {branch.title}
                        </h4>
                        <p className="mt-0.5 text-xs italic text-muted-foreground">
                          {branch.question}
                        </p>
                      </div>

                      {/* Branch Leaf Nodes with tree connector rail */}
                      <ul className="relative ml-2 space-y-2 border-l-2 border-border/80 pl-3">
                        {branch.items.map((leaf) => {
                          const LeafIcon = leaf.icon
                          return (
                            <li key={leaf.id} className="relative">
                              {/* Horizontal tree twig */}
                              <span
                                aria-hidden="true"
                                className="absolute -left-3 top-5 h-0.5 w-2.5 bg-border/80"
                              />
                              <button
                                type="button"
                                onClick={() => runLeafAction(leaf.action)}
                                className="group flex w-full items-start gap-2.5 rounded-xl border border-border/70 bg-card/95 p-2.5 text-left shadow-2xs transition-all hover:border-primary/45 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <span
                                  className={cn(
                                    'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105',
                                    branch.iconBgClass,
                                  )}
                                >
                                  <LeafIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-center justify-between gap-1.5">
                                    <span className="text-xs font-semibold text-foreground group-hover:text-primary sm:text-[13px]">
                                      {leaf.label}
                                    </span>
                                    {leaf.badge ? (
                                      <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                        {leaf.badge}
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                                    {leaf.plainHint}
                                  </span>
                                </span>
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )

  if (compact) {
    return content
  }

  return (
    <section
      id="harta-platformei"
      aria-label="Cum funcționează și arborele platformei"
      className="scroll-mt-20 border-b bg-gradient-to-b from-background via-muted/20 to-background py-12 sm:py-16"
    >
      <PageContainer>{content}</PageContainer>
    </section>
  )
}
