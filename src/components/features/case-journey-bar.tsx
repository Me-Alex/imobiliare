'use client'

import {
  CalendarCheck,
  CheckCircle2,
  FileSignature,
  FolderOpen,
  Handshake,
  Sparkles,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  computeCaseJourney,
  type CaseJourneyInput,
  type CaseJourneyStageId,
} from '@/lib/case-journey'
import { cn } from '@/lib/utils'

const STAGE_ICONS: Record<CaseJourneyStageId, typeof CalendarCheck> = {
  viewing: CalendarCheck,
  offer: Handshake,
  documents: FolderOpen,
  signature: FileSignature,
}

export interface CaseJourneyBarProps extends CaseJourneyInput {
  propertyTitle?: string | null
  onSelectStage?: (stageId: CaseJourneyStageId) => void
  disabledStages?: Partial<Record<CaseJourneyStageId, boolean>>
  className?: string
}

export function CaseJourneyBar({
  propertyTitle,
  onSelectStage,
  disabledStages,
  className,
  ...journeyInput
}: CaseJourneyBarProps) {
  const journey = computeCaseJourney(journeyInput)

  return (
    <section
      aria-label="Firul dosarului: Vizionare, Ofertă, Documente și Semnătură"
      data-testid="case-journey-bar"
      className={cn(
        'rounded-2xl border border-border/80 bg-gradient-to-br from-card via-card to-primary/[0.04] p-4 shadow-2xs sm:p-5',
        className,
      )}
    >
      {/* Top Status Context */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Parcurs integrat al dosarului
            </span>
            {propertyTitle ? (
              <span className="truncate text-xs font-medium text-muted-foreground">
                {propertyTitle}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-sm font-semibold text-foreground">
            {journey.summaryHeadline}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            {journey.summaryDetail}
          </p>
        </div>
      </div>

      {/* 4 Connected Clickable Stages */}
      <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {journey.stages.map((stage) => {
          const Icon = STAGE_ICONS[stage.id]
          const isActivePage = stage.id === journeyInput.activeWorkspace
          const isRecommended = stage.id === journey.recommendedStageId && !journey.isClosed
          const isDisabled = Boolean(disabledStages?.[stage.id]) || !onSelectStage

          const cardTone =
            stage.state === 'complete'
              ? 'border-emerald-500/35 bg-emerald-500/[0.06] hover:border-emerald-500/60'
              : isActivePage || stage.state === 'current'
                ? 'border-primary/50 bg-primary/[0.08] ring-1 ring-primary/20'
                : stage.state === 'closed'
                  ? 'border-border/60 bg-muted/30 opacity-75'
                  : 'border-border/70 bg-background/75 hover:border-primary/35 hover:bg-accent/40'

          const iconTone =
            stage.state === 'complete'
              ? 'bg-emerald-600 text-white'
              : isActivePage || stage.state === 'current'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground'

          return (
            <li key={stage.id} className="flex">
              <button
                type="button"
                disabled={isDisabled}
                onClick={() => onSelectStage?.(stage.id)}
                aria-current={isActivePage ? 'step' : undefined}
                className={cn(
                  'group flex w-full flex-col justify-between rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default',
                  cardTone,
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-transform group-hover:scale-105',
                        iconTone,
                      )}
                    >
                      {stage.state === 'complete' ? (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </span>

                    {stage.badge ? (
                      <Badge
                        variant="outline"
                        className={cn(
                          'px-1.5 py-0 text-[10px] font-semibold',
                          stage.id === 'signature' && (journeyInput.pendingSignaturesCount ?? 0) > 0
                            ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                            : stage.state === 'complete'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-background/80',
                        )}
                      >
                        {stage.badge}
                      </Badge>
                    ) : isRecommended ? (
                      <Badge className="bg-primary px-1.5 py-0 text-[10px] text-primary-foreground">
                        Acum
                      </Badge>
                    ) : null}
                  </div>

                  <p className="mt-2.5 text-xs font-semibold text-foreground sm:text-[13px]">
                    {stage.title}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    {stage.subtitle}
                  </p>
                </div>

                {!isDisabled && !isActivePage && (
                  <span className="mt-2 inline-block text-[11px] font-semibold text-primary group-hover:underline">
                    Deschide etapa →
                  </span>
                )}
                {isActivePage && (
                  <span className="mt-2 inline-block text-[11px] font-semibold text-primary">
                    Te afli aici
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
