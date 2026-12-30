'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { STAGE_LABELS } from '@/lib/case-file'
import { suggestedTemplateKind } from '@/lib/document-templates'
import { supabase } from '@/lib/supabase'
import {
  DEAL_STAGES, relationOne, type DealRoom, type DealStage,
} from '@/lib/transaction-workspace-core'
import { bucharestToday } from '@/lib/viewing-day-planner'
import {
  MILESTONE_DISCLAIMER, MILESTONE_DUE_SOON_DAYS, MILESTONE_HONESTY,
  MILESTONE_ROLE_LABELS, MILESTONE_TEMPLATES, MILESTONE_TEMPLATE_KINDS,
  MILESTONE_TEMPLATE_LABELS, addDays, buildMilestoneIcs, canManageMilestones,
  isDealMilestonesMissingError, isMilestoneOpen, milestoneDisplay,
  milestoneDueList, milestoneEvidence, milestoneReminderText,
  normalizeMilestoneRows, planTemplateMilestones, summarizeMilestones,
  validateMilestoneDraft,
  type DealMilestone, type MilestoneDraft, type MilestoneResponsibleRole,
  type MilestoneTemplateKind,
} from '@/lib/deal-milestones'

/**
 * Deal milestones (Phase 46) on the case file. Done is shown only from
 * a dosar record (labelled) or a manual confirmation (labelled, with
 * date); reminders are an on-open due list, a user-imported .ics copy
 * and copyable text — no scheduler, nothing sent by HQS.
 * Pre-migration: honest not-activated state, no fake local save.
 */

const CONTROL = 'min-h-11 h-auto whitespace-normal'
const SELECT_CLASS = 'mt-1 min-h-11 w-full rounded-md border bg-background px-3 text-sm'
const MILESTONE_SELECT =
  'id,deal_id,template_kind,template_key,title,stage,responsible_role,due_date,'
  + 'status,evidence_key,note,sort_order,created_by,completed_by,completed_at,'
  + 'completion_source,completion_note,created_at,updated_at'
const MAX_MILESTONES = 200

type LoadState = 'loading' | 'ready' | 'unavailable' | 'error'

function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

interface DraftState {
  title: string
  stage: string
  responsibleRole: string
  dueDate: string
  note: string
}

const emptyDraft = (): DraftState => ({
  title: '', stage: '', responsibleRole: '', dueDate: '', note: '',
})

function toDraft(state: DraftState): MilestoneDraft {
  return {
    title: state.title,
    stage: state.stage ? state.stage as DealStage : null,
    responsibleRole: state.responsibleRole
      ? state.responsibleRole as MilestoneResponsibleRole : null,
    dueDate: state.dueDate || null,
    note: state.note.trim() || null,
  }
}

export function DealMilestonesPanel({ room, role, userId, dealTitle, closed }: {
  room: DealRoom
  role: string
  userId: string
  dealTitle: string
  closed: boolean
}) {
  const today = useMemo(() => bucharestToday(), [])
  const evidence = useMemo(() => milestoneEvidence(room), [room])
  const canManage = canManageMilestones({ role, userId, room }) && !closed
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [milestones, setMilestones] = useState<DealMilestone[]>([])
  const [dropped, setDropped] = useState(0)
  const [capped, setCapped] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [templateKind, setTemplateKind] = useState<MilestoneTemplateKind>(
    () => suggestedTemplateKind(relationOne(room.properties)?.transaction_type) ?? 'sale',
  )
  const [anchorDate, setAnchorDate] = useState(today)
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [offsets, setOffsets] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState<DraftState>(emptyDraft)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState<DraftState>(emptyDraft)
  const [confirmDoneId, setConfirmDoneId] = useState<string | null>(null)
  const [doneNote, setDoneNote] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [copyFallback, setCopyFallback] = useState<string | null>(null)

  const fetchMilestones = useCallback(async () => {
    const { data, error } = await supabase
      .from('deal_milestones')
      .select(MILESTONE_SELECT)
      .eq('deal_id', room.id)
      .order('sort_order', { ascending: true })
      .limit(MAX_MILESTONES)
    if (error) {
      return {
        state: (isDealMilestonesMissingError(error) ? 'unavailable' : 'error') as LoadState,
        milestones: [] as DealMilestone[], dropped: 0, capped: false,
      }
    }
    const rows = (data ?? []) as unknown[]
    const normalized = normalizeMilestoneRows(rows)
    return {
      state: 'ready' as LoadState,
      milestones: normalized.milestones,
      dropped: normalized.dropped,
      capped: rows.length >= MAX_MILESTONES,
    }
  }, [room.id])

  const reload = useCallback(async () => {
    const result = await fetchMilestones()
    setMilestones(result.milestones)
    setDropped(result.dropped)
    setCapped(result.capped)
    setLoadState(result.state)
  }, [fetchMilestones])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const result = await fetchMilestones()
      if (cancelled) return
      setMilestones(result.milestones)
      setDropped(result.dropped)
      setCapped(result.capped)
      setLoadState(result.state)
    })()
    return () => { cancelled = true }
  }, [fetchMilestones])

  const summary = summarizeMilestones(milestones, evidence, today)
  const due = milestoneDueList(milestones, evidence, today)
  const existingKeys = new Set(milestones
    .filter(m => m.templateKind === templateKind && m.templateKey)
    .map(m => m.templateKey as string))

  const mutate = async (
    key: string,
    operation: () => Promise<{ error: unknown }>,
    success: string,
  ) => {
    setBusy(key)
    try {
      const { error } = await operation()
      if (error) {
        toast.error(isDealMilestonesMissingError(error)
          ? 'Reperele nu sunt încă activate în baza de date; nimic nu a fost salvat.'
          : 'Operațiunea nu a reușit. Verifică dosarul și încearcă din nou.')
        return false
      }
      toast.success(success)
      await reload()
      return true
    } finally {
      setBusy(null)
    }
  }

  const applyTemplate = async () => {
    const selectedKeys = MILESTONE_TEMPLATES[templateKind]
      .filter(templateItem => !existingKeys.has(templateItem.key)
        && selected[templateItem.key] !== false)
      .map(templateItem => templateItem.key)
    if (!selectedKeys.length) {
      toast.error('Selectează cel puțin un reper de adăugat.')
      return
    }
    const offsetValues: Record<string, number> = {}
    for (const key of selectedKeys) {
      const raw = offsets[key]
      if (raw !== undefined && raw.trim() !== '') offsetValues[key] = Number(raw)
    }
    const { rows, skippedKeys } = planTemplateMilestones({
      kind: templateKind, selectedKeys, offsets: offsetValues,
      anchorDate, existing: milestones, dealId: room.id, createdBy: userId,
      sortOrderStart: milestones.reduce((max, m) => Math.max(max, m.sortOrder), -1) + 1,
    })
    if (!rows.length) {
      toast.error('Niciun reper nu a putut fi adăugat: verifică data de pornire și decalajele (numere întregi între -365 și 730).')
      return
    }
    const ok = await mutate('template',
      async () => supabase.from('deal_milestones').insert(rows),
      rows.length === 1 ? 'Reperul a fost adăugat în dosar.' : `${rows.length} repere au fost adăugate în dosar.`)
    if (ok && skippedKeys.length) {
      toast.warning(`${skippedKeys.length} repere au fost sărite (deja în dosar sau decalaj invalid).`)
    }
  }

  const addCustom = async () => {
    const validation = validateMilestoneDraft(toDraft(draft))
    if (!validation.ok) { toast.error(validation.error); return }
    const value = toDraft(draft)
    const ok = await mutate('custom', async () => supabase.from('deal_milestones').insert([{
      deal_id: room.id, template_kind: null, template_key: null,
      title: value.title.trim(), stage: value.stage,
      responsible_role: value.responsibleRole, due_date: value.dueDate,
      status: 'pending', evidence_key: null, note: value.note,
      sort_order: milestones.reduce((max, m) => Math.max(max, m.sortOrder), -1) + 1,
      created_by: userId,
    }]), 'Reperul a fost adăugat în dosar.')
    if (ok) setDraft(emptyDraft())
  }

  const saveEdit = async (milestone: DealMilestone) => {
    const validation = validateMilestoneDraft(toDraft(editDraft))
    if (!validation.ok) { toast.error(validation.error); return }
    const value = toDraft(editDraft)
    const ok = await mutate(`edit-${milestone.id}`,
      async () => supabase.from('deal_milestones').update({
        title: value.title.trim(), stage: value.stage,
        responsible_role: value.responsibleRole, due_date: value.dueDate,
        note: value.note,
      }).eq('id', milestone.id).eq('deal_id', room.id),
      'Reperul a fost actualizat.')
    if (ok) setEditingId(null)
  }

  const setStatus = async (
    milestone: DealMilestone,
    status: 'pending' | 'done' | 'skipped',
  ) => {
    const payload = status === 'done'
      ? {
          status, completion_source: 'manual', completed_by: userId,
          completed_at: new Date().toISOString(),
          completion_note: doneNote.trim() || null,
        }
      : {
          status, completion_source: null, completed_by: null,
          completed_at: null, completion_note: null,
        }
    const ok = await mutate(`status-${milestone.id}`,
      async () => supabase.from('deal_milestones').update(payload)
        .eq('id', milestone.id).eq('deal_id', room.id),
      status === 'done' ? 'Reper confirmat manual în dosar.'
        : status === 'skipped' ? 'Reper marcat manual ca sărit.'
          : 'Reper redeschis.')
    if (ok) { setConfirmDoneId(null); setDoneNote('') }
  }

  const remove = async (milestone: DealMilestone) => {
    const ok = await mutate(`delete-${milestone.id}`,
      async () => supabase.from('deal_milestones').delete()
        .eq('id', milestone.id).eq('deal_id', room.id),
      'Reperul a fost șters din dosar.')
    if (ok) setConfirmDeleteId(null)
  }

  const downloadIcs = () => {
    const result = buildMilestoneIcs(milestones, evidence, today, dealTitle)
    if (!result.included) {
      toast.error('Nu există repere deschise cu scadență azi sau în viitor pentru calendar.')
      return
    }
    downloadFile('repere-tranzactie.ics', result.ics, 'text/calendar;charset=utf-8')
    toast.success(
      `${result.included} repere exportate în .ics (copie statică).`
      + (result.excludedPast ? ` ${result.excludedPast} cu scadență trecută nu au fost incluse.` : '')
      + (result.excludedNoDate ? ` ${result.excludedNoDate} fără scadență nu au fost incluse.` : ''),
    )
  }

  const copyReminder = async (milestone: DealMilestone) => {
    const text = milestoneReminderText(milestone, dealTitle)
    try {
      await navigator.clipboard.writeText(text)
      setCopyFallback(null)
      toast.success('Textul de reamintire a fost copiat; îl trimiți tu, HQS nu îl trimite.')
    } catch {
      setCopyFallback(text)
    }
  }

  const draftFields = (
    state: DraftState,
    onChange: (next: DraftState) => void,
    idPrefix: string,
  ) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Label htmlFor={`${idPrefix}-title`}>Titlu reper</Label>
        <Input id={`${idPrefix}-title`} className="mt-1 min-h-11" maxLength={160}
          value={state.title}
          onChange={event => onChange({ ...state, title: event.target.value })} />
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-due`}>Scadență (opțional)</Label>
        <Input id={`${idPrefix}-due`} className="mt-1 min-h-11" type="date"
          value={state.dueDate}
          onChange={event => onChange({ ...state, dueDate: event.target.value })} />
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-role`}>Responsabil (opțional)</Label>
        <select id={`${idPrefix}-role`} className={SELECT_CLASS} value={state.responsibleRole}
          onChange={event => onChange({ ...state, responsibleRole: event.target.value })}>
          <option value="">Nespecificat</option>
          {(Object.keys(MILESTONE_ROLE_LABELS) as MilestoneResponsibleRole[]).map(roleKey => (
            <option key={roleKey} value={roleKey}>{MILESTONE_ROLE_LABELS[roleKey]}</option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-stage`}>Etapă dosar (opțional)</Label>
        <select id={`${idPrefix}-stage`} className={SELECT_CLASS} value={state.stage}
          onChange={event => onChange({ ...state, stage: event.target.value })}>
          <option value="">Nespecificată</option>
          {DEAL_STAGES.map(stage => (
            <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-note`}>Notă (opțional)</Label>
        <Input id={`${idPrefix}-note`} className="mt-1 min-h-11" maxLength={500}
          value={state.note}
          onChange={event => onChange({ ...state, note: event.target.value })} />
      </div>
    </div>
  )

  return (
    <section id="dosar-repere" aria-label="Reperele tranzacției" className="min-w-0">
      <h2 className="text-lg font-semibold">Repere și termene</h2>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">{MILESTONE_HONESTY}</p>

      {loadState === 'loading' && (
        <p role="status" className="mt-4 text-sm text-muted-foreground">Se încarcă reperele…</p>
      )}
      {loadState === 'unavailable' && (
        <p role="status" className="mt-4 rounded-lg border p-3 text-sm">
          Reperele nu sunt încă activate în baza de date (migrarea nu a fost
          aplicată), deci nu pot fi salvate aici. Pașii dosarului de mai sus
          rămân derivați din înregistrările existente.
        </p>
      )}
      {loadState === 'error' && (
        <div className="mt-4 rounded-lg border p-3 text-sm">
          <p role="alert">Reperele nu au putut fi citite acum.</p>
          <Button variant="outline" className={`mt-2 ${CONTROL}`} onClick={() => void reload()}>
            Încearcă din nou
          </Button>
        </div>
      )}

      {loadState === 'ready' && (
        <>
          <p className="mt-4 text-sm text-muted-foreground">
            <span className="tabular-nums">{summary.doneEvidence + summary.doneManual} din {summary.total}</span> repere finalizate
            {' '}({summary.doneEvidence} din înregistrări, {summary.doneManual} confirmate manual)
            {summary.skipped ? <> · <span className="tabular-nums">{summary.skipped}</span> sărite</> : null}
            {summary.overdue ? <> · <span className="tabular-nums">{summary.overdue}</span> cu scadență depășită</> : null}.
          </p>
          {dropped > 0 && (
            <p role="status" className="mt-2 text-sm text-muted-foreground">
              {dropped} {dropped === 1 ? 'rând ilizibil a fost ignorat' : 'rânduri ilizibile au fost ignorate'} la citire.
            </p>
          )}
          {capped && (
            <p role="status" className="mt-2 text-sm text-muted-foreground">
              Se afișează primele {MAX_MILESTONES} de repere ale dosarului.
            </p>
          )}
          {closed && (
            <p className="mt-2 text-sm text-muted-foreground">
              Dosarul este închis: reperele rămân vizibile ca istoric și nu mai pot fi modificate.
            </p>
          )}

          {due.length > 0 && (
            <div className="mt-4 rounded-lg border p-3">
              <h3 className="text-sm font-semibold">
                Scadențe la deschiderea dosarului (depășite sau în următoarele {MILESTONE_DUE_SOON_DAYS} zile)
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Calculat acum, la deschiderea paginii — nu este un memento trimis automat.
                Un reper rezolvat în afara platformei apare aici până este confirmat manual.
              </p>
              <ul className="mt-2 divide-y">
                {due.map(milestone => (
                  <li key={milestone.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="min-w-0 text-sm">
                      {milestone.title}
                      <span className="block text-xs tabular-nums text-muted-foreground">
                        Scadență: {milestone.dueDate}
                        {milestone.responsibleRole
                          ? ` · ${MILESTONE_ROLE_LABELS[milestone.responsibleRole]}` : ''}
                      </span>
                    </span>
                    <Button variant="outline" className={CONTROL}
                      onClick={() => void copyReminder(milestone)}>
                      Copiază text de reamintire
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {copyFallback && (
            <div className="mt-3">
              <Label htmlFor="milestone-reminder-fallback">Text de reamintire (copiază-l manual)</Label>
              <Textarea id="milestone-reminder-fallback" className="mt-1" readOnly
                rows={4} value={copyFallback} />
            </div>
          )}

          {milestones.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Nu există încă repere în acest dosar.
              {canManage ? ' Adaugă dintr-un șablon configurabil sau creează unul propriu.' : ''}
            </p>
          ) : (
            <ol className="mt-4 divide-y border-y" aria-label="Reperele dosarului">
              {milestones.map(milestone => {
                const display = milestoneDisplay(milestone, evidence, today)
                const open = isMilestoneOpen(milestone, evidence)
                return (
                  <li key={milestone.id} className="py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span className="min-w-0 text-sm font-medium">{milestone.title}</span>
                      <span className="shrink-0 text-xs font-medium text-muted-foreground">
                        {display.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {[
                        milestone.stage ? `Etapă: ${STAGE_LABELS[milestone.stage]}` : null,
                        milestone.responsibleRole
                          ? `Responsabil: ${MILESTONE_ROLE_LABELS[milestone.responsibleRole]}` : null,
                        milestone.dueDate ? `Scadență: ${milestone.dueDate}` : null,
                        milestone.templateKind
                          ? `Din șablonul „${MILESTONE_TEMPLATE_LABELS[milestone.templateKind]}”` : 'Reper propriu',
                      ].filter(Boolean).join(' · ')}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">{display.detail}</p>
                    {milestone.note && (
                      <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{milestone.note}</p>
                    )}

                    {canManage && editingId === milestone.id && (
                      <div className="mt-3 space-y-3">
                        {draftFields(editDraft, setEditDraft, `milestone-edit-${milestone.id}`)}
                        <div className="flex flex-wrap gap-2">
                          <Button className={CONTROL} disabled={busy !== null}
                            onClick={() => void saveEdit(milestone)}>
                            Salvează reperul
                          </Button>
                          <Button variant="outline" className={CONTROL}
                            onClick={() => setEditingId(null)}>
                            Renunță
                          </Button>
                        </div>
                      </div>
                    )}

                    {canManage && confirmDoneId === milestone.id && (
                      <div className="mt-3 space-y-3 rounded-lg border p-3">
                        <p className="text-sm">
                          Confirmi manual că „{milestone.title}” s-a întâmplat?
                          Va apărea ca „confirmat manual”, cu numele contului tău și data —
                          platforma nu verifică acest lucru.
                        </p>
                        <div>
                          <Label htmlFor={`milestone-done-note-${milestone.id}`}>
                            Notă de confirmare (opțional)
                          </Label>
                          <Input id={`milestone-done-note-${milestone.id}`}
                            className="mt-1 min-h-11" maxLength={500} value={doneNote}
                            onChange={event => setDoneNote(event.target.value)}
                            placeholder="Ex. confirmat telefonic de notar" />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button className={CONTROL} disabled={busy !== null}
                            onClick={() => void setStatus(milestone, 'done')}>
                            Confirm manual
                          </Button>
                          <Button variant="outline" className={CONTROL}
                            onClick={() => { setConfirmDoneId(null); setDoneNote('') }}>
                            Renunță
                          </Button>
                        </div>
                      </div>
                    )}

                    {canManage && editingId !== milestone.id && confirmDoneId !== milestone.id && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {open && (
                          <Button variant="outline" className={CONTROL} disabled={busy !== null}
                            onClick={() => setConfirmDoneId(milestone.id)}>
                            Confirmă manual finalizarea
                          </Button>
                        )}
                        {milestone.status === 'done' && (
                          <Button variant="outline" className={CONTROL} disabled={busy !== null}
                            onClick={() => void setStatus(milestone, 'pending')}>
                            Redeschide
                          </Button>
                        )}
                        {milestone.status === 'pending' && (
                          <Button variant="ghost" className={CONTROL} disabled={busy !== null}
                            onClick={() => void setStatus(milestone, 'skipped')}>
                            Marchează sărit
                          </Button>
                        )}
                        {milestone.status === 'skipped' && (
                          <Button variant="ghost" className={CONTROL} disabled={busy !== null}
                            onClick={() => void setStatus(milestone, 'pending')}>
                            Anulează sărirea
                          </Button>
                        )}
                        <Button variant="ghost" className={CONTROL} disabled={busy !== null}
                          onClick={() => {
                            setEditingId(milestone.id)
                            setEditDraft({
                              title: milestone.title,
                              stage: milestone.stage ?? '',
                              responsibleRole: milestone.responsibleRole ?? '',
                              dueDate: milestone.dueDate ?? '',
                              note: milestone.note ?? '',
                            })
                          }}>
                          Editează
                        </Button>
                        {confirmDeleteId === milestone.id ? (
                          <>
                            <Button variant="destructive" className={CONTROL} disabled={busy !== null}
                              onClick={() => void remove(milestone)}>
                              Confirmă ștergerea
                            </Button>
                            <Button variant="ghost" className={CONTROL}
                              onClick={() => setConfirmDeleteId(null)}>
                              Renunță
                            </Button>
                          </>
                        ) : (
                          <Button variant="ghost" className={CONTROL} disabled={busy !== null}
                            onClick={() => setConfirmDeleteId(milestone.id)}>
                            Șterge
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ol>
          )}

          {milestones.some(m => isMilestoneOpen(m, evidence) && m.dueDate !== null) && (
            <div className="mt-4">
              <Button variant="outline" className={CONTROL} onClick={downloadIcs}>
                Descarcă reperele în calendar (.ics)
              </Button>
              <p className="mt-1 text-xs text-muted-foreground">
                Copie statică pentru calendarul tău: reperele deschise cu scadență azi sau
                în viitor, cu alarmă cu o zi înainte dacă aplicația de calendar o respectă.
                Modificările ulterioare din dosar nu actualizează fișierul; descarcă-l din nou.
              </p>
            </div>
          )}

          {canManage && (
            <div className="mt-6 space-y-6">
              <details className="border-t pt-3">
                <summary className="min-h-11 cursor-pointer py-3 font-medium">
                  Adaugă dintr-un șablon configurabil
                </summary>
                <div className="space-y-4 py-3">
                  <p className="max-w-prose text-sm text-muted-foreground">{MILESTONE_DISCLAIMER}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="milestone-template-kind">Șablon</Label>
                      <select id="milestone-template-kind" className={SELECT_CLASS}
                        value={templateKind}
                        onChange={event => {
                          setTemplateKind(event.target.value as MilestoneTemplateKind)
                          setSelected({})
                          setOffsets({})
                        }}>
                        {MILESTONE_TEMPLATE_KINDS.map(kind => (
                          <option key={kind} value={kind}>{MILESTONE_TEMPLATE_LABELS[kind]}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <Label htmlFor="milestone-anchor">Data de pornire (ziua 0)</Label>
                      <Input id="milestone-anchor" className="mt-1 min-h-11" type="date"
                        value={anchorDate}
                        onChange={event => setAnchorDate(event.target.value)} />
                    </div>
                  </div>
                  <ul className="divide-y border-y">
                    {MILESTONE_TEMPLATES[templateKind].map(templateItem => {
                      const already = existingKeys.has(templateItem.key)
                      const offsetRaw = offsets[templateItem.key]
                      const offset = offsetRaw === undefined || offsetRaw.trim() === ''
                        ? templateItem.offsetDays : Number(offsetRaw)
                      const preview = anchorDate && Number.isInteger(offset)
                        ? addDays(anchorDate, offset) : null
                      return (
                        <li key={templateItem.key} className="py-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-sm">
                              <input type="checkbox" className="h-5 w-5 shrink-0"
                                disabled={already}
                                checked={!already && selected[templateItem.key] !== false}
                                onChange={event => setSelected(current => ({
                                  ...current, [templateItem.key]: event.target.checked,
                                }))} />
                              <span>
                                {templateItem.title}
                                <span className="block text-xs text-muted-foreground">
                                  {MILESTONE_ROLE_LABELS[templateItem.responsibleRole]}
                                  {' · '}{STAGE_LABELS[templateItem.stage]}
                                  {templateItem.evidenceKey
                                    ? ' · se bifează din înregistrarea din dosar'
                                    : ' · confirmare manuală'}
                                  {already ? ' · deja în dosar' : ''}
                                </span>
                              </span>
                            </label>
                            <div className="flex items-center gap-2">
                              <Label htmlFor={`milestone-offset-${templateItem.key}`}
                                className="text-xs text-muted-foreground">
                                Zile de la pornire
                              </Label>
                              <Input id={`milestone-offset-${templateItem.key}`}
                                className="min-h-11 w-24" type="number" step={1}
                                min={-365} max={730} disabled={already}
                                value={offsetRaw ?? String(templateItem.offsetDays)}
                                onChange={event => setOffsets(current => ({
                                  ...current, [templateItem.key]: event.target.value,
                                }))} />
                              <span className="text-xs tabular-nums text-muted-foreground">
                                {preview ?? 'dată invalidă'}
                              </span>
                            </div>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{templateItem.note}</p>
                        </li>
                      )
                    })}
                  </ul>
                  <Button className={CONTROL} disabled={busy !== null}
                    onClick={() => void applyTemplate()}>
                    Adaugă reperele selectate
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Reperele se adaugă ca nefinalizate, cu datele alese mai sus.
                    Cele legate de o înregistrare apar finalizate doar când înregistrarea există în dosar.
                  </p>
                </div>
              </details>

              <details className="border-t pt-3">
                <summary className="min-h-11 cursor-pointer py-3 font-medium">
                  Adaugă un reper propriu
                </summary>
                <div className="space-y-3 py-3">
                  {draftFields(draft, setDraft, 'milestone-new')}
                  <Button className={CONTROL} disabled={busy !== null}
                    onClick={() => void addCustom()}>
                    Adaugă reperul
                  </Button>
                </div>
              </details>
            </div>
          )}
          {!canManage && !closed && (
            <p className="mt-4 text-sm text-muted-foreground">
              Reperele sunt gestionate de agentul dosarului; le poți urmări aici,
              iar scadențele apropiate apar mai sus când deschizi dosarul.
            </p>
          )}
        </>
      )}
    </section>
  )
}
