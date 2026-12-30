'use client'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  allowedLeadMoves, PIPELINE_COLUMN_CARD_LIMIT, PIPELINE_STAGES,
  type PipelineBoard, type PipelineLead, type PipelineStage, type StaleQueue,
} from '@/lib/crm-pipeline'

export const PIPELINE_STAGE_LABELS: Record<PipelineStage, string> = {
  NEW: 'Nou', QUALIFIED: 'Calificat', VIEWING: 'Vizionare',
  OFFER: 'Ofertă', CONTRACT: 'Contract',
}

function shortDate(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Dată nespecificată'
  return new Intl.DateTimeFormat('ro-RO', { day: '2-digit', month: 'short' }).format(new Date(value))
}

interface PipelineBoardViewProps {
  board: PipelineBoard
  /** True when the deal load hit PIPELINE_DEAL_LIMIT (counts are a floor). */
  dealsTruncated: boolean
  working: boolean
  selectedLeadIds: ReadonlySet<string>
  onToggleLead: (id: string) => void
  onMoveLead: (lead: PipelineLead, target: PipelineStage) => void
  onOpenDeals: () => void
}

/**
 * Pipeline board (Phase 26): real leads and deal rooms per stage.
 * Lead cards move one adjacent stage at a time (the real updateLeadStage
 * transition); deal cards are read-only because deal stages move only
 * through the guarded case-file RPC. Column counts are true totals;
 * rendered cards are capped and the remainder is stated, not hidden.
 */
export function PipelineBoardView({
  board, dealsTruncated, working, selectedLeadIds, onToggleLead, onMoveLead, onOpenDeals,
}: PipelineBoardViewProps) {
  return (
    <div>
      <p className="mb-1 text-sm text-muted-foreground">
        n={board.activeLeadCount} clienți activi în pipeline. Clienții se mută o etapă
        odată, înainte sau înapoi; încheierea (câștigat/pierdut) nu se face de pe tablă.
        Tranzacțiile sunt afișate doar pentru orientare — etapa lor se schimbă din dosarul
        tranzacției, unde sunt verificate oferta acceptată și documentele.
      </p>
      <p className="mb-4 text-xs leading-5 text-muted-foreground">
        Încheiați: {board.terminalLeadCounts.WON} câștigați · {board.terminalLeadCounts.LOST} pierduți
        · {board.terminalLeadCounts.CLOSED} închiși
        {board.unknownLeadCount > 0 && ` · ${board.unknownLeadCount} cu stare necunoscută (nemutați automat)`}
        {' '}· Tranzacții închise: {board.closedDealCount}
        {board.onHoldDealCount > 0 && ` · în așteptare: ${board.onHoldDealCount}`}
        {board.unknownDealCount > 0 && ` · cu etapă necunoscută: ${board.unknownDealCount}`}
        {dealsTruncated && ' · Tranzacțiile afișate sunt cele mai recente 200; numerele de tranzacții sunt un minim.'}
      </p>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {board.columns.map((column) => (
          <section
            key={column.stage}
            aria-label={`Etapa ${PIPELINE_STAGE_LABELS[column.stage]}`}
            className="w-64 shrink-0 rounded-xl border"
          >
            <header className="border-b px-3 py-2.5">
              <h2 className="text-sm font-semibold">{PIPELINE_STAGE_LABELS[column.stage]}</h2>
              <p className="text-xs tabular-nums text-muted-foreground">
                {column.leadCount} clienți · {column.dealCount} tranzacții
              </p>
            </header>
            <div className="grid gap-2 p-2">
              {column.leads.slice(0, PIPELINE_COLUMN_CARD_LIMIT).map((lead) => {
                const moves = allowedLeadMoves(lead)
                const columnIndex = PIPELINE_STAGES.indexOf(column.stage)
                const previous = moves.find((move) => PIPELINE_STAGES.indexOf(move) < columnIndex)
                const next = moves.find((move) => PIPELINE_STAGES.indexOf(move) > columnIndex)
                return (
                  <article key={lead.id} className="rounded-lg border p-2.5">
                    <label className="flex items-start gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 shrink-0"
                        checked={selectedLeadIds.has(lead.id)}
                        onChange={() => onToggleLead(lead.id)}
                        aria-label={`Selectează ${lead.name || 'clientul'} pentru acțiune în bloc`}
                      />
                      <span className="min-w-0 break-words">{lead.name || 'Client fără nume'}</span>
                    </label>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Primit {shortDate(lead.created_at)}
                      {lead.status === 'CONTACTED' && ' · contactat'}
                      {!lead.agent_id && ' · fără agent'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {previous && (
                        <Button variant="outline" size="sm" disabled={working}
                          onClick={() => onMoveLead(lead, previous)}>
                          ← {PIPELINE_STAGE_LABELS[previous]}
                        </Button>
                      )}
                      {next && (
                        <Button variant="outline" size="sm" disabled={working}
                          onClick={() => onMoveLead(lead, next)}>
                          {PIPELINE_STAGE_LABELS[next]} →
                        </Button>
                      )}
                    </div>
                  </article>
                )
              })}
              {column.leadCount > PIPELINE_COLUMN_CARD_LIMIT && (
                <p className="px-1 text-xs text-muted-foreground">
                  + încă {column.leadCount - PIPELINE_COLUMN_CARD_LIMIT} clienți în această
                  etapă (folosește lista de clienți cu filtrul de etapă).
                </p>
              )}
              {column.deals.slice(0, PIPELINE_COLUMN_CARD_LIMIT).map((deal) => (
                <article key={deal.id} className="rounded-lg bg-muted/50 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 break-words text-sm font-medium">{deal.title}</h3>
                    <Badge variant="secondary" className="shrink-0">Tranzacție</Badge>
                  </div>
                  {deal.next_step && (
                    <p className="mt-1 break-words text-xs text-muted-foreground">
                      Următorul pas: {deal.next_step}
                      {deal.next_step_due_at && ` · termen ${shortDate(deal.next_step_due_at)}`}
                    </p>
                  )}
                  <Button variant="link" size="sm" className="mt-1 h-auto px-0" onClick={onOpenDeals}>
                    Deschide dosarele de tranzacție
                  </Button>
                </article>
              ))}
              {column.dealCount > PIPELINE_COLUMN_CARD_LIMIT && (
                <p className="px-1 text-xs text-muted-foreground">
                  + încă {column.dealCount - PIPELINE_COLUMN_CARD_LIMIT} tranzacții în această etapă.
                </p>
              )}
              {column.leadCount === 0 && column.dealCount === 0 && (
                <p className="px-1 py-3 text-center text-xs text-muted-foreground">Nimic în această etapă.</p>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

const SEVERITY_LABELS = { overdue: 'Depășit', stale: 'Învechit', critical: 'Critic' } as const

/**
 * Stale queue (Phase 26) with the thresholds stated where the agent reads
 * them. Entries are real overdue follow-ups and untouched active leads;
 * nothing is auto-sent or auto-closed from here.
 */
export function StaleQueueView({ queue }: { queue: StaleQueue }) {
  return (
    <section aria-label="Coadă de contactări învechite" className="mb-5 border-y py-4">
      <h2 className="text-sm font-semibold">
        De recuperat: n={queue.total}
        {' '}({queue.counts.critical} critice · {queue.counts.stale} învechite · {queue.counts.overdue} depășite)
      </h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        Praguri: o contactare planificată este depășită după termen, învechită la 3 zile
        după termen și critică la 7 zile. Un client activ fără contact înregistrat de
        7 zile este învechit, iar de 14 zile este critic. Lista arată cel mult 50 de
        intrări, cele mai grave primele.
      </p>
      {queue.entries.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Nimic de recuperat: nicio contactare depășită și niciun client neatins de 7 zile.
        </p>
      ) : (
        <ul className="mt-3 divide-y">
          {queue.entries.map((entry) => (
            <li key={`${entry.kind}-${entry.id}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm">
              <Badge variant={entry.severity === 'critical' ? 'destructive' : 'secondary'}>
                {SEVERITY_LABELS[entry.severity]}
              </Badge>
              <span className="min-w-0 break-words font-medium">{entry.title}</span>
              <span className="tabular-nums text-muted-foreground">
                {entry.kind === 'follow_up'
                  ? `contactare depășită de ${entry.ageDays} ${entry.ageDays === 1 ? 'zi' : 'zile'} (termen ${shortDate(entry.since)})`
                  : `fără contact de ${entry.ageDays} zile (ultimul ${shortDate(entry.since)})${entry.hasOpenFollowUp ? '' : ' · fără contactare planificată'}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {queue.total > queue.entries.length && (
        <p className="mt-2 text-xs text-muted-foreground">
          + încă {queue.total - queue.entries.length} intrări dincolo de primele {queue.entries.length}.
        </p>
      )}
    </section>
  )
}
