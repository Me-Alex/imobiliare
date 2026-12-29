'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { getRoleLabel } from '@/lib/presentation'
import {
  DOCUMENT_TEMPLATE_DISCLAIMER, DOCUMENT_TEMPLATE_LABELS,
  DOCUMENT_TEMPLATE_SOURCE_LABELS, TEMPLATE_ROW_STATE_LABELS,
  buildTemplateChecklist, formatPrintableChecklist,
  type DocumentTemplateKind,
} from '@/lib/document-templates'
import type { DealRoom } from '@/lib/transaction-workspace'

const CONTROL = 'min-h-11 h-auto whitespace-normal'
const KINDS: DocumentTemplateKind[] = ['sale', 'rent', 'credit']

/**
 * Suggested document checklist for a case file (Phase 14). General
 * information only: every item is source-labelled, nothing is added
 * until the room's agent/admin explicitly selects it, and an item is
 * shown done only with a real linked document record.
 */
export function DocumentTemplateChecklist({ room, kind, onKindChange, canAdd, busy, disabled, error, onAdd }: {
  room: DealRoom
  kind: DocumentTemplateKind | null
  onKindChange: (kind: DocumentTemplateKind) => void
  canAdd: boolean
  busy: boolean
  disabled: boolean
  error: string
  onAdd: (kind: DocumentTemplateKind, selectedTypes: string[]) => void
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const requirements = room.deal_document_requirements || []
  const checklist = kind ? buildTemplateChecklist(kind, requirements) : null
  const suggested = checklist?.rows.filter(row => row.state === 'suggested') ?? []
  const selectedSuggested = suggested.filter(row => selected.has(row.item.documentType))

  const toggle = (documentType: string) => setSelected(previous => {
    const next = new Set(previous)
    if (next.has(documentType)) next.delete(documentType)
    else next.add(documentType)
    return next
  })

  return <div className="mt-6 border-t pt-5 print:hidden">
    <h3 className="text-base font-semibold">Listă orientativă de documente</h3>
    <p className="mt-2 max-w-prose text-sm text-muted-foreground">{DOCUMENT_TEMPLATE_DISCLAIMER}</p>
    <div className="mt-4">
      <Label htmlFor="document-template-kind">Tipul tranzacției pentru listă</Label>
      <select
        id="document-template-kind"
        className="mt-1 min-h-11 w-full min-w-0 max-w-full rounded-md border bg-background px-3 text-sm"
        value={kind ?? ''}
        onChange={event => { onKindChange(event.target.value as DocumentTemplateKind); setSelected(new Set()) }}
      >
        <option value="" disabled>Alege tipul tranzacției</option>
        {KINDS.map(value => <option key={value} value={value}>{DOCUMENT_TEMPLATE_LABELS[value]}</option>)}
      </select>
      {!kind && <p className="mt-2 text-sm text-muted-foreground">Tipul tranzacției nu este înregistrat pentru această proprietate, deci nu preselectăm o listă. Alege-l mai sus; pentru cumpărarea cu credit, lista băncii tale are prioritate.</p>}
    </div>
    {checklist && <>
      <ul className="mt-4 divide-y border-y">
        {checklist.rows.map(row => <li key={row.item.documentType} className="py-3">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              {canAdd && row.state === 'suggested'
                ? <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0"
                      checked={selected.has(row.item.documentType)}
                      disabled={busy || disabled}
                      onChange={() => toggle(row.item.documentType)}
                    />
                    <span className="text-sm font-medium">{row.item.label}</span>
                  </label>
                : <p className="text-sm font-medium">{row.item.label}</p>}
              <p className="mt-1 text-xs text-muted-foreground">
                {getRoleLabel(row.item.responsibleRole)} · {DOCUMENT_TEMPLATE_SOURCE_LABELS[row.item.source]}
              </p>
              <p className="mt-1 max-w-prose text-xs text-muted-foreground">{row.item.note}</p>
            </div>
            <span className="shrink-0 text-xs font-medium text-muted-foreground">{TEMPLATE_ROW_STATE_LABELS[row.state]}</span>
          </div>
        </li>)}
      </ul>
      {checklist.extraRequirements.length > 0 && <p className="mt-3 text-sm text-muted-foreground">
        În dosar mai sunt {checklist.extraRequirements.length} {checklist.extraRequirements.length === 1 ? 'document' : 'documente'} în afara acestei liste orientative; rămân în lista de mai sus.
      </p>}
      {canAdd
        ? suggested.length > 0
          ? <div className="mt-4">
              <p className="max-w-prose text-sm text-muted-foreground">
                Elementele bifate devin cerințe reale în dosar, cu starea „document lipsă” — nu sunt marcate ca finalizate.
                Contează la gradul de pregătire și la închiderea tranzacției și nu pot fi șterse din această pagină, deci verifică selecția.
              </p>
              {error && <p role="alert" className="mt-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
              <Button
                type="button"
                className={`mt-3 ${CONTROL}`}
                disabled={busy || disabled || selectedSuggested.length === 0}
                aria-busy={busy}
                onClick={() => kind && onAdd(kind, selectedSuggested.map(row => row.item.documentType))}
              >
                {busy ? 'Se adaugă…' : `Adaugă în dosar (${selectedSuggested.length})`}
              </Button>
            </div>
          : <p className="mt-3 text-sm text-muted-foreground">Toate elementele acestei liste sunt deja în dosar.</p>
        : <p className="mt-3 text-sm text-muted-foreground">Doar agentul acestui dosar sau un admin poate adăuga elemente din listă. Pentru ceilalți participanți, lista rămâne orientativă.</p>}
      <Button type="button" variant="outline" className={`mt-4 ${CONTROL}`} onClick={() => window.print()}>
        Printează lista de documente
      </Button>
    </>}
  </div>
}

/** Print-only rendering, outside any collapsed section so it prints. */
export function DocumentTemplatePrint({ room, kind, title }: {
  room: DealRoom
  kind: DocumentTemplateKind | null
  title: string
}) {
  if (!kind) return null
  return <div className="hidden print:block" aria-hidden="true">
    <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
      {formatPrintableChecklist({
        kind, title,
        requirements: room.deal_document_requirements || [],
        printedAt: new Date().toLocaleString('ro-RO'),
      })}
    </pre>
  </div>
}
