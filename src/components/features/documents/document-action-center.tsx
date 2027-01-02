'use client'

import { ArrowRight, CheckCircle2, CircleDot, Clock, FileSignature, FolderOpen, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import type { DocumentFlowSummary } from '@/lib/document-flow'
import { cn } from '@/lib/utils'

const PRIMARY_ACTION_LABELS: Record<DocumentFlowSummary['action']['type'], string> = {
  SIGN: 'Citește PDF și semnează electronic',
  EXTERNAL_SIGNATURE: 'Vezi pașii de semnare avansată',
  EDIT_REQUEST: 'Completează informațiile cerute',
  CREATE_REQUEST: 'Completează datele pentru agent',
  GENERATE_DOCUMENT: 'Verifică datele și generează PDF',
  UPLOAD_IDENTITY: 'Încarcă actul justificativ',
  OPEN_TOOLS: 'Vezi starea solicitării la agent',
  OPEN_ARCHIVE: 'Deschide arhiva documentelor',
}

export function DocumentActionCenter({
  summary,
  onPrimaryAction,
  onOpenFiles,
  onOpenRequests,
  onOpenUpload,
  primaryLabel,
}: {
  summary: DocumentFlowSummary
  primaryLabel?: string
  onPrimaryAction: () => void
  onOpenFiles?: () => void
  onOpenRequests?: () => void
  onOpenUpload?: () => void
}) {
  const collecting = summary.action.type === 'CREATE_REQUEST'
  const waiting = summary.action.type === 'OPEN_TOOLS' && Boolean(summary.action.request)
  const title = collecting
    ? 'Completează datele pentru agent'
    : waiting
      ? 'Agentul verifică datele trimise'
      : summary.action.label
  const description = collecting
    ? 'Completezi o singură dată datele tale; agentul le preia automat în contractul sau fișa PDF, iar tu citești totul înainte de semnare.'
    : waiting
      ? 'Nu trebuie să reintroduci datele. Vei vedea aici documentul generat imediat ce este pregătit pentru semnare.'
      : summary.action.description

  return (
    <section
      id="document-simple-actions"
      data-testid="document-action-center"
      className="mb-6 scroll-mt-24 rounded-2xl border border-border/80 bg-card p-5 shadow-2xs sm:p-6"
    >
      {/* Header + Progress */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="bg-primary/12 text-primary">
              {summary.readOnly ? 'Dosar închis · consultare' : 'Acțiunea recomandată acum'}
            </Badge>
            {summary.pendingSignaturesCount > 0 && (
              <Badge className="bg-amber-600 text-white hover:bg-amber-600">
                {summary.pendingSignaturesCount}{' '}
                {summary.pendingSignaturesCount === 1 ? 'semnătură în așteptare' : 'semnături în așteptare'}
              </Badge>
            )}
          </div>
          <h2 className="mt-2.5 text-lg font-semibold tracking-tight text-foreground sm:text-xl">
            {title}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>

        <div className="shrink-0 rounded-xl border bg-muted/30 px-3.5 py-2.5 sm:min-w-[170px]">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-muted-foreground">Progres acte</span>
            <span className="font-bold tabular-nums text-primary">{summary.progress}%</span>
          </div>
          <Progress value={summary.progress} className="mt-2 h-2" />
        </div>
      </div>

      {/* Primary & Secondary Quick Actions */}
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <Button
          className="h-auto min-h-11 gap-2 whitespace-normal"
          variant={summary.readOnly ? 'outline' : 'default'}
          onClick={onPrimaryAction}
        >
          <FileSignature className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{primaryLabel || PRIMARY_ACTION_LABELS[summary.action.type]}</span>
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Button>

        {!summary.readOnly && onOpenUpload && summary.action.type !== 'UPLOAD_IDENTITY' && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 gap-1.5"
            onClick={onOpenUpload}
          >
            <Upload className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Încarcă act (CI / CF)</span>
          </Button>
        )}

        {onOpenFiles && summary.action.type !== 'OPEN_ARCHIVE' && (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 gap-1.5 text-muted-foreground hover:text-foreground"
            onClick={onOpenFiles}
          >
            <FolderOpen className="h-4 w-4" aria-hidden="true" />
            <span>Arhivă ({summary.documentsCount})</span>
          </Button>
        )}

        {!summary.readOnly && onOpenRequests && !['CREATE_REQUEST', 'EDIT_REQUEST', 'OPEN_TOOLS'].includes(summary.action.type) && (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 gap-1.5 text-muted-foreground hover:text-foreground"
            onClick={onOpenRequests}
          >
            <span>Date trimise agentului</span>
          </Button>
        )}
      </div>

      {/* 3 Substeps of the Document & Signature Pipeline */}
      {summary.steps.length > 0 && (
        <ol
          aria-label="Etapele pregătirii și semnării documentelor"
          className="mt-5 grid gap-2.5 border-t border-border/60 pt-4 sm:grid-cols-3"
        >
          {summary.steps.map((step, idx) => {
            const StepIcon =
              step.state === 'complete'
                ? CheckCircle2
                : step.state === 'current'
                  ? CircleDot
                  : Clock
            return (
              <li
                key={`${step.label}-${idx}`}
                className={cn(
                  'rounded-xl border p-3 text-xs transition-colors',
                  step.state === 'complete'
                    ? 'border-emerald-500/30 bg-emerald-500/[0.05]'
                    : step.state === 'current'
                      ? 'border-primary/40 bg-primary/[0.06]'
                      : 'border-border/60 bg-muted/20',
                )}
              >
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <StepIcon
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      step.state === 'complete'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : step.state === 'current'
                          ? 'text-primary'
                          : 'text-muted-foreground',
                    )}
                    aria-hidden="true"
                  />
                  <span>
                    Pasul {idx + 1}: {step.label}
                  </span>
                </div>
                <p className="mt-1 leading-relaxed text-muted-foreground">
                  {step.description}
                </p>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
