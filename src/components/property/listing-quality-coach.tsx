'use client'

import { Camera, CheckCircle2, CircleAlert, CircleHelp, Wrench } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  buildListingQualityCoach,
  type CoachEditTarget,
  type CoachPropertyRow,
} from '@/lib/listing-quality-coach'
import { cn } from '@/lib/utils'

interface ListingQualityCoachProps {
  property: CoachPropertyRow
  /** Opens the edit dialog scrolled/focused to the fix target. */
  onFix: (target: CoachEditTarget) => void
}

/**
 * Owner fix-it coach (Phase 43): grouped rubric progress, the next
 * repair with its real evidence, the full ordered fix list, and the
 * photo checklist. Unknown photo checks are shown as unverifiable,
 * never counted as passed.
 */
export function ListingQualityCoach({ property, onFix }: ListingQualityCoachProps) {
  const coach = buildListingQualityCoach(property)
  const { quality, photoChecklist } = coach

  return (
    <div className="mt-4 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          Calitate {quality.score}/100 · {coach.passed}/{coach.total} criterii
          <span className="ml-2 font-normal text-muted-foreground">{quality.label}</span>
        </p>
        {coach.isDemoSuspect && (
          <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700">
            Suspect demo: {coach.demoReasons.join(', ')}
          </span>
        )}
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={coach.passed}
        aria-valuemin={0}
        aria-valuemax={coach.total}
        aria-label={`Criterii de calitate îndeplinite: ${coach.passed} din ${coach.total}`}
      >
        <div
          className={cn('h-full rounded-full', quality.score >= 80 ? 'bg-emerald-500' : 'bg-primary')}
          style={{ width: `${quality.score}%` }}
        />
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
        {coach.groups.map((group) => (
          <li key={group.id}>
            {group.label}:{' '}
            <span className={group.passed === group.total ? 'font-medium text-emerald-700' : 'font-medium text-foreground'}>
              {group.passed}/{group.total}
            </span>
          </li>
        ))}
      </ul>

      {coach.nextStep ? (
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3 rounded-xl bg-muted/40 p-3">
          <div className="min-w-0 text-sm">
            <p className="font-medium">Următorul pas: {coach.nextStep.fixTitle}</p>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
              {coach.nextStep.evidence} {coach.nextStep.fixDescription}
            </p>
            {coach.nextStep.target.note && (
              <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{coach.nextStep.target.note}</p>
            )}
          </div>
          {coach.nextStep.target.editableInDialog && (
            <Button size="sm" className="shrink-0 gap-1.5" onClick={() => onFix(coach.nextStep!.target)}>
              <Wrench className="h-3.5 w-3.5" /> Repară acum
            </Button>
          )}
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" /> Toate criteriile rubricii sunt îndeplinite.
        </p>
      )}

      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium text-primary underline-offset-4 hover:underline">
          Toate verificările ({coach.fixSteps.length} de reparat · fotografii{' '}
          {photoChecklist.verifiablePassed}/{photoChecklist.verifiableTotal} verificabile)
        </summary>
        <div className="mt-3 grid gap-5 md:grid-cols-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              De reparat, în ordine
            </h3>
            {coach.fixSteps.length ? (
              <ol className="mt-2 space-y-3">
                {coach.fixSteps.map((step) => (
                  <li key={step.criterionId} className="text-sm">
                    <p className="font-medium">
                      {step.fixTitle}
                      <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                        {step.priority === 'high' ? 'prioritate mare' : 'prioritate medie'}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                      {step.evidence} {step.fixDescription}
                    </p>
                    {step.target.editableInDialog ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-1.5 h-7 gap-1 px-2 text-xs"
                        onClick={() => onFix(step.target)}
                      >
                        <Wrench className="h-3 w-3" /> Deschide câmpul
                      </Button>
                    ) : (
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">{step.target.note}</p>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">Nimic de reparat în rubrică.</p>
            )}
          </div>
          <div>
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Camera className="h-3.5 w-3.5" /> Listă de verificare foto
            </h3>
            <ul className="mt-2 space-y-2">
              {photoChecklist.items.map((item) => (
                <li key={item.id} className="flex items-start gap-2 text-sm">
                  {item.status === 'pass' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : item.status === 'fail' ? (
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  ) : (
                    <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <p className={item.status === 'pass' ? 'text-muted-foreground' : 'font-medium'}>
                      {item.label}
                      {item.status === 'unknown' && (
                        <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                          neverificabil automat
                        </span>
                      )}
                    </p>
                    <p className="text-xs leading-5 text-muted-foreground">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              Progresul foto numără doar verificările posibile din datele salvate; cele
              neverificabile automat nu sunt trecute ca îndeplinite.
            </p>
          </div>
        </div>
      </details>
    </div>
  )
}
