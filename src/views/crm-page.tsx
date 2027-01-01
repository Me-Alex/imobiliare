'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, RefreshCw, Users, Target, MessageCircleWarning } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { PageContainer, PageShell } from '@/components/layout/page-shell'
import { PageHero } from '@/components/layout/page-hero'
import { useAuth } from '@/contexts/auth-context'
import { useAppStore } from '@/store/use-app-store'
import {
  CRM_STAGES, type CrmLead, type CrmStage, autoAssignLeads,
  bulkCompleteFollowUps, bulkSnoozeFollowUps, bulkUpdateLeadStage,
  completeFollowUp, createFollowUp, fetchCrmDeals, fetchCrmSnapshot,
  fetchLeadSlaSetting, markLeadResponded, normalizeCrmStage, relationOne,
  reopenFollowUps, restoreFollowUpDue, updateLeadStage,
  type LeadSlaSetting,
} from '@/lib/transaction-workspace'
import {
  buildPipelineBoard, buildStaleQueue, planBulkFollowUpAction,
  planBulkLeadMove, snoozeDueAt, BULK_ACTION_LIMIT, PIPELINE_DEAL_LIMIT,
  type BulkPlan, type PipelineDeal, type PipelineFollowUp, type PipelineLead,
} from '@/lib/crm-pipeline'
import { PipelineBoardView, StaleQueueView, PIPELINE_STAGE_LABELS } from '@/components/crm-pipeline'
import { leadSlaStats } from '@/lib/lead-sla'
import { assessLeadQuality, LEAD_QUALITY_HONESTY, type LeadQuality } from '@/lib/lead-quality'
import { LeadWeeklyReportPanel } from '@/components/lead-weekly-report'
import { AgentTemplateUse } from '@/components/agent-template-use'
import {
  formatWaiting,
  leadSla,
  sortLeadsBySla,
  summarizeLeadSla,
} from '@/lib/workbench'

const STAGE_META: Record<CrmStage, { label: string }> = {
  NEW: { label: 'Nou' }, QUALIFIED: { label: 'Calificat' },
  VIEWING: { label: 'Vizionare' }, OFFER: { label: 'Ofertă' }, CONTRACT: { label: 'Contract' },
}
const TERMINAL_LEAD_STATUSES = new Set(['WON', 'CLOSED', 'LOST'])

type PendingBulk =
  | { kind: 'lead-move'; target: CrmStage; plan: BulkPlan<PipelineLead> }
  | { kind: 'followup-complete'; plan: BulkPlan<PipelineFollowUp> }
  | { kind: 'followup-snooze'; days: number; dueAt: string; plan: BulkPlan<PipelineFollowUp> }

interface UndoAction { label: string; run: () => Promise<void> }

const SKIP_REASON_LABELS: Record<string, string> = {
  not_found: 'nu mai există în listă', terminal: 'deja încheiați',
  unknown_status: 'stare necunoscută', not_adjacent: 'etapa țintă nu e vecină cu etapa lor',
  not_open: 'nu mai sunt deschise', over_limit: `peste limita de ${BULK_ACTION_LIMIT} per acțiune`,
}

function skipSummary(plan: BulkPlan<PipelineLead> | BulkPlan<PipelineFollowUp>) {
  const byReason = new Map<string, number>()
  for (const skip of plan.skipped) byReason.set(skip.reason, (byReason.get(skip.reason) ?? 0) + 1)
  return [...byReason.entries()]
    .map(([reason, count]) => `${count} săriți (${SKIP_REASON_LABELS[reason] ?? reason})`)
    .join(' · ')
}
function isLeadTerminal(lead: CrmLead) { return TERMINAL_LEAD_STATUSES.has(lead.status) }
function shortDate(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Dată nespecificată'
  return new Intl.DateTimeFormat('ro-RO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}
function isAwaitingFirstResponse(lead: CrmLead) {
  return leadSla(lead).awaitingFirstResponse
}

export function CrmPage() {
  const { user, profile, loading: authLoading } = useAuth()
  const navigateTo = useAppStore((state) => state.navigateTo)
  const [leads, setLeads] = useState<CrmLead[]>([])
  const [followUps, setFollowUps] = useState<Awaited<ReturnType<typeof fetchCrmSnapshot>>['followUps']>([])
  const [loading, setLoading] = useState(true)
  const [workingId, setWorkingId] = useState('')
  const [error, setError] = useState('')
  const [leadScope, setLeadScope] = useState<'mine' | 'all'>('all')
  const [query, setQuery] = useState('')
  const [stageFilter, setStageFilter] = useState('active')
  const [slaSetting, setSlaSetting] = useState<LeadSlaSetting | null>(null)
  const [deals, setDeals] = useState<PipelineDeal[]>([])
  const [dealsError, setDealsError] = useState('')
  const [selectedLeadIds, setSelectedLeadIds] = useState<ReadonlySet<string>>(new Set())
  const [selectedFollowUpIds, setSelectedFollowUpIds] = useState<ReadonlySet<string>>(new Set())
  const [bulkTarget, setBulkTarget] = useState<CrmStage>('QUALIFIED')
  const [pendingBulk, setPendingBulk] = useState<PendingBulk | null>(null)
  const [undo, setUndo] = useState<UndoAction | null>(null)
  const load = useCallback(async () => {
    if (!user || !profile || !['AGENT', 'ADMIN'].includes(profile.role)) { setLoading(false); return }
    setLoading(true)
    setError('')
    try {
      const [snapshot, setting] = await Promise.all([fetchCrmSnapshot(), fetchLeadSlaSetting()])
      setLeads(snapshot.leads)
      setFollowUps(snapshot.followUps)
      setSlaSetting(setting)
      try {
        setDeals(await fetchCrmDeals())
        setDealsError('')
      } catch (cause) {
        setDeals([])
        setDealsError(cause instanceof Error ? cause.message : 'Tranzacțiile nu au putut fi încărcate.')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Clienții nu au putut fi încărcați.')
    } finally { setLoading(false) }
  }, [user, profile])
  useEffect(() => { void load() }, [load])
  useEffect(() => { setLeadScope(profile?.role === 'AGENT' ? 'mine' : 'all') }, [profile?.role])
  const scopedLeads = useMemo(() => leads.filter(lead => leadScope === 'all' || lead.agent_id === user?.id), [leads, leadScope, user?.id])
  const scopedFollowUps = useMemo(() => followUps
    .filter(item => item.status === 'OPEN' && (leadScope === 'all' || item.assigned_to === user?.id))
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at)), [followUps, leadScope, user?.id])
  const visibleLeads = useMemo(() => scopedLeads.filter(lead => {
    const terminal = isLeadTerminal(lead)
    const matchesStage = stageFilter === 'closed' ? terminal : !terminal && (stageFilter === 'active' || (stageFilter === 'overdue' ? isAwaitingFirstResponse(lead) : normalizeCrmStage(lead.status) === stageFilter))
    const property = relationOne(lead.properties)
    const haystack = [lead.name, lead.email, lead.phone, property?.title].filter(Boolean).join(' ').toLocaleLowerCase('ro')
    return matchesStage && haystack.includes(query.trim().toLocaleLowerCase('ro'))
  }), [scopedLeads, stageFilter, query])
  const orderedLeads = useMemo(() => sortLeadsBySla(visibleLeads), [visibleLeads])
  // Phase 105: dedupe/spam labels over the loaded set only; leads are
  // never hidden or auto-closed because of them.
  const leadQuality = useMemo(() => assessLeadQuality(scopedLeads), [scopedLeads])
  const slaSummary = useMemo(() => summarizeLeadSla(scopedLeads), [scopedLeads])
  const slaStats = useMemo(() => leadSlaStats(scopedLeads), [scopedLeads])
  const unassignedCount = leads.filter(lead => !isLeadTerminal(lead) && !lead.agent_id).length
  const scopedDeals = useMemo(
    () => deals.filter(deal => leadScope === 'all' || deal.agent_id === user?.id),
    [deals, leadScope, user?.id],
  )
  const board = useMemo(() => buildPipelineBoard(scopedLeads, scopedDeals), [scopedLeads, scopedDeals])
  const staleQueue = useMemo(() => {
    const scopedLeadIds = new Set(scopedLeads.map(lead => lead.id))
    const relevant = followUps.filter(item =>
      leadScope === 'all' || item.assigned_to === user?.id || scopedLeadIds.has(item.lead_id))
    return buildStaleQueue(scopedLeads, relevant)
  }, [scopedLeads, followUps, leadScope, user?.id])

  if (authLoading || loading) return <div role="status" className="flex min-h-[50vh] items-center justify-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /> Se încarcă clienții…</div>
  if (!user || !profile) return <SimpleState icon={Users} title="Autentificare necesară" description="Autentifică-te pentru a vedea clienții." />
  if (!['AGENT', 'ADMIN'].includes(profile.role)) return <SimpleState icon={Target} title="Acces restricționat" description="Această pagină este disponibilă echipei agenției." />
  if (error) return <SimpleState icon={MessageCircleWarning} title="Clienți indisponibili" description={error} action={<Button onClick={() => void load()}>Reîncearcă</Button>} />

  const handleMoveLead = async (lead: PipelineLead, target: CrmStage) => {
    setWorkingId(lead.id)
    try {
      await updateLeadStage(lead.id, target)
      toast.success(`${lead.name || 'Clientul'} a trecut în etapa „${STAGE_META[target].label}”.`)
      await load()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Etapa nu a putut fi actualizată.')
    } finally {
      setWorkingId('')
    }
  }

  const handleAdvance = async (lead: CrmLead) => {
    const current = CRM_STAGES.indexOf(normalizeCrmStage(lead.status))
    const next = CRM_STAGES[current + 1]
    if (next) await handleMoveLead(lead, next)
  }

  const toggleSelected = (
    setter: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>, id: string,
  ) => setter(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })

  const runUndo = async () => {
    if (!undo) return
    setWorkingId('undo')
    try {
      await undo.run()
      toast.success('Acțiunea a fost anulată.')
      setUndo(null)
      await load()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Anularea nu a reușit complet.')
    } finally {
      setWorkingId('')
    }
  }

  // Bulk actions (Phase 26): plan first, confirm with eligible/skipped
  // counts, execute, report the rows actually updated, offer undo.
  // No bulk delete and no bulk send exist here.
  const executeBulk = async () => {
    if (!pendingBulk) return
    setWorkingId('bulk')
    try {
      if (pendingBulk.kind === 'lead-move') {
        const { target, plan } = pendingBulk
        const previous = new Map(plan.eligible.map(lead => [lead.id, normalizeCrmStage(lead.status)]))
        const updated = await bulkUpdateLeadStage(plan.eligible.map(lead => lead.id), target)
        toast.success(`${updated.length} din ${plan.eligible.length} clienți mutați în etapa „${STAGE_META[target].label}”.`)
        if (updated.length) {
          setUndo({
            label: `Anulează mutarea a ${updated.length} clienți`,
            run: async () => {
              for (const id of updated) {
                const stage = previous.get(id)
                if (stage) await updateLeadStage(id, stage)
              }
            },
          })
        }
        setSelectedLeadIds(new Set())
      } else if (pendingBulk.kind === 'followup-complete') {
        const updated = await bulkCompleteFollowUps(pendingBulk.plan.eligible.map(item => item.id))
        toast.success(`${updated.length} din ${pendingBulk.plan.eligible.length} contactări marcate finalizate.`)
        if (updated.length) {
          setUndo({
            label: `Redeschide ${updated.length} contactări`,
            run: async () => { await reopenFollowUps(updated) },
          })
        }
        setSelectedFollowUpIds(new Set())
      } else {
        const { dueAt, plan } = pendingBulk
        const previousDue = new Map(plan.eligible.map(item => [item.id, item]))
        const updated = await bulkSnoozeFollowUps(plan.eligible, dueAt)
        toast.success(`${updated.length} din ${plan.eligible.length} contactări amânate pentru ${shortDate(dueAt)}.`)
        if (updated.length) {
          setUndo({
            label: `Anulează amânarea a ${updated.length} contactări`,
            run: async () => {
              for (const id of updated) {
                const item = previousDue.get(id)
                if (item) await restoreFollowUpDue(item.id, item.lead_id, item.due_at)
              }
            },
          })
        }
        setSelectedFollowUpIds(new Set())
      }
      setPendingBulk(null)
      await load()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Acțiunea în bloc nu a reușit.')
    } finally {
      setWorkingId('')
    }
  }

  const prepareLeadBulk = () => {
    const plan = planBulkLeadMove(scopedLeads, [...selectedLeadIds], bulkTarget)
    setPendingBulk({ kind: 'lead-move', target: bulkTarget, plan })
  }

  const prepareFollowUpBulk = (action: 'complete' | number) => {
    const plan = planBulkFollowUpAction(followUps, [...selectedFollowUpIds])
    if (action === 'complete') {
      setPendingBulk({ kind: 'followup-complete', plan })
    } else {
      const dueAt = snoozeDueAt(action)
      if (dueAt) setPendingBulk({ kind: 'followup-snooze', days: action, dueAt, plan })
    }
  }

  const handleMarkResponded = async (lead: CrmLead) => {
    setWorkingId(lead.id)
    try {
      const result = await markLeadResponded(lead.id)
      if (result.recorded) {
        toast.success(`Primul răspuns pentru ${lead.name} a fost înregistrat.`)
      } else {
        toast.warning('Contactul a fost notat, dar timpul de răspuns nu a putut fi înregistrat: migrarea SLA nu este încă aplicată în Supabase.')
      }
      await load()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Răspunsul nu a putut fi înregistrat.')
    } finally {
      setWorkingId('')
    }
  }

  const handleFollowUp = async (lead: CrmLead) => {
    const assignedTo = lead.agent_id || user.id
    const due = new Date(Date.now() + 24 * 60 * 60 * 1000)
    due.setHours(10, 0, 0, 0)
    setWorkingId(lead.id)
    try {
      await createFollowUp({ leadId: lead.id, assignedTo, createdBy: user.id, title: `Contactează ${lead.name}`, dueAt: due.toISOString() })
      toast.success('Follow-up programat pentru mâine la 10:00.')
      await load()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Follow-up-ul nu a putut fi creat.')
    } finally {
      setWorkingId('')
    }
  }

  const handleComplete = async (id: string) => {
    setWorkingId(id)
    try {
      await completeFollowUp(id)
      toast.success('Follow-up finalizat.')
      await load()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Follow-up-ul nu a putut fi finalizat.')
    } finally {
      setWorkingId('')
    }
  }

  const handleAutoAssign = async () => {
    setWorkingId('auto-assign')
    try {
      const changed = await autoAssignLeads()
      toast.success(changed > 0
        ? `${changed} lead-uri și-au schimbat agentul conform regulilor de rutare; restul au rămas cum erau (motivul fiecărei decizii este în panoul de administrare, după aplicarea migrării Phase 63).`
        : 'Niciun lead nu și-a schimbat agentul: rutarea poate fi dezactivată, fără agent eligibil sau fără reguli potrivite. Solicitările fără agent rămân fără agent.')
      await load()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Repartizarea automată nu a putut fi executată.')
    } finally {
      setWorkingId('')
    }
  }

  return (
    <PageShell>
      <PageContainer width="default" className="py-6 sm:py-8">
        <PageHero variant="simple" title="Clienți și solicitări" description="Coada de răspuns, etapa fiecărui client și următorul contact.">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => navigateTo('proprietatile-mele')}>Proprietăți gestionate</Button>
            <Button variant="outline" onClick={() => navigateTo('owner-dashboard')}>Calitate și anunțuri învechite</Button>
            <Button variant="outline" size="icon" aria-label="Reîncarcă clienții și solicitările" onClick={() => void load()}><RefreshCw className="h-4 w-4" /></Button>
          </div>
        </PageHero>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <label className="grid gap-1.5 text-sm font-medium">Responsabil
            <select className="h-11 rounded-md border bg-background px-3 font-normal" value={leadScope} onChange={e => setLeadScope(e.target.value as 'mine' | 'all')}>
              <option value="mine">Clienții mei</option><option value="all">Toată echipa</option>
            </select>
          </label>
          {profile.role === 'ADMIN' && unassignedCount > 0 && <Button variant="outline" onClick={() => void handleAutoAssign()} disabled={Boolean(workingId)}>Repartizează {unassignedCount} clienți fără agent</Button>}
        </div>
        {undo && (
          <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm">
            <span>Ultima acțiune în bloc poate fi anulată.</span>
            <Button variant="outline" size="sm" disabled={Boolean(workingId)} onClick={() => void runUndo()}>{undo.label}</Button>
            <Button variant="ghost" size="sm" onClick={() => setUndo(null)}>Renunță</Button>
          </div>
        )}
        {pendingBulk && (
          <div role="alertdialog" aria-label="Confirmă acțiunea în bloc" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950/40">
            <p className="font-medium">
              {pendingBulk.kind === 'lead-move' && `Muți ${pendingBulk.plan.eligible.length} clienți în etapa „${STAGE_META[pendingBulk.target].label}”?`}
              {pendingBulk.kind === 'followup-complete' && `Marchezi ${pendingBulk.plan.eligible.length} contactări ca finalizate?`}
              {pendingBulk.kind === 'followup-snooze' && `Amâni ${pendingBulk.plan.eligible.length} contactări cu ${pendingBulk.days} ${pendingBulk.days === 1 ? 'zi' : 'zile'} (până la ${shortDate(pendingBulk.dueAt)})?`}
            </p>
            <p className="mt-1 text-muted-foreground">
              {pendingBulk.plan.skipped.length > 0
                ? `${skipSummary(pendingBulk.plan)}. `
                : ''}
              Limita per acțiune este {BULK_ACTION_LIMIT}. Acțiunea poate fi anulată după executare
              {pendingBulk.kind === 'lead-move' ? ' (clienții revin în etapa anterioară; momentul ultimului contact rămâne cel al mutării)' : ''}.
              Nu se șterge și nu se trimite nimic.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={Boolean(workingId) || pendingBulk.plan.eligible.length === 0} onClick={() => void executeBulk()}>
                Confirmă ({pendingBulk.plan.eligible.length})
              </Button>
              <Button variant="outline" disabled={Boolean(workingId)} onClick={() => setPendingBulk(null)}>Renunță</Button>
            </div>
          </div>
        )}
        <Tabs defaultValue="clients">
          <TabsList aria-label="Activitate clienți" className="mb-4 h-auto w-full justify-start gap-2 bg-transparent p-0">
            <TabsTrigger value="clients" className="min-h-11 flex-none">Clienți</TabsTrigger>
            <TabsTrigger value="pipeline" className="min-h-11 flex-none">Pipeline ({board.activeLeadCount})</TabsTrigger>
            <TabsTrigger value="contacts" className="min-h-11 flex-none">Contactări planificate ({scopedFollowUps.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="clients">
          <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
            <label className="grid gap-1.5 text-sm font-medium">Caută un client
              <Input className="h-11" placeholder="Nume, telefon, e-mail sau proprietate" value={query} onChange={e => setQuery(e.target.value)} />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Etapă
              <select className="h-11 rounded-md border bg-background px-3 font-normal" value={stageFilter} onChange={e => setStageFilter(e.target.value)}>
                <option value="active">Toți clienții activi</option><option value="overdue">Fără prim răspuns</option>
                {CRM_STAGES.map(stage => <option key={stage} value={stage}>{STAGE_META[stage].label}</option>)}
                <option value="closed">Încheiați</option>
              </select>
            </label>
          </div>
          <section aria-label="Coada de răspuns" className="mb-5 border-y py-4">
            <div className="grid grid-cols-3 gap-4 text-sm tabular-nums">
              <div><p className="text-xs text-muted-foreground">Fără prim răspuns</p><p className="mt-1 text-xl font-semibold">{slaSummary.awaiting}</p></div>
              <div><p className="text-xs text-muted-foreground">Peste termen</p><p className="mt-1 text-xl font-semibold">{slaSummary.overdue}</p></div>
              <div><p className="text-xs text-muted-foreground">Cea mai veche așteptare</p><p className="mt-1 text-xl font-semibold">{slaSummary.oldestWaitingMs === null ? '—' : formatWaiting(slaSummary.oldestWaitingMs)}</p></div>
            </div>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">Termenul de prim răspuns pentru solicitările noi este {slaSetting?.minutes ?? 30} de minute de la primire{slaSetting && !slaSetting.available ? ' (valoarea implicită; setarea configurabilă devine activă după aplicarea migrării SLA în Supabase)' : ''}, stocat pe fiecare solicitare la creare — schimbarea termenului nu rescrie solicitările existente. Lista este ordonată ca o coadă: întâi cele peste termen (cea mai veche prima), apoi cele care așteaptă în termen. Repartizarea automată nu contează ca răspuns; contează schimbarea etapei, repartizarea manuală sau butonul „Am răspuns”.</p>
            <div className="mt-4 grid grid-cols-2 gap-4 border-t pt-4 text-sm tabular-nums sm:grid-cols-4">
              <div><p className="text-xs text-muted-foreground">Timp median de prim răspuns (30 zile)</p><p className="mt-1 text-xl font-semibold">{slaStats.medianResponseMs === null ? '—' : formatWaiting(slaStats.medianResponseMs)}</p></div>
              <div><p className="text-xs text-muted-foreground">p90 prim răspuns (30 zile)</p><p className="mt-1 text-xl font-semibold">{slaStats.p90ResponseMs === null ? '—' : formatWaiting(slaStats.p90ResponseMs)}</p></div>
              <div><p className="text-xs text-muted-foreground">În termen (30 zile)</p><p className="mt-1 text-xl font-semibold">{slaStats.withinTargetShare === null ? '—' : `${Math.round(slaStats.withinTargetShare * 100)}%`}</p></div>
              <div><p className="text-xs text-muted-foreground">Răspunsuri înregistrate (30 zile)</p><p className="mt-1 text-xl font-semibold">n={slaStats.responded}</p></div>
            </div>
            {slaStats.responded === 0
              ? <p className="mt-3 text-xs leading-5 text-muted-foreground">Niciun prim răspuns înregistrat în ultimele 30 de zile, deci nu există încă o statistică de timp de răspuns.{slaStats.unrecorded > 0 ? ` ${slaStats.unrecorded} solicitări au fost lucrate înainte de activarea înregistrării și nu intră în calcul.` : ''}</p>
              : slaStats.unrecorded > 0
                ? <p className="mt-3 text-xs leading-5 text-muted-foreground">{slaStats.unrecorded} solicitări lucrate înainte de activarea înregistrării nu intră în calculul timpului de răspuns.</p>
                : null}
            <div className="mt-5 border-t pt-4">
              <LeadWeeklyReportPanel
                leads={scopedLeads}
                boundNote={`Din solicitările încărcate în CRM pentru domeniul ales (n=${scopedLeads.length}).`}
              />
            </div>
          </section>
          <div className="mb-3 flex flex-wrap items-end gap-3 text-sm">
            <p role="status" className="text-muted-foreground">{visibleLeads.length} clienți, în ordinea cozii de răspuns.</p>
            <p className="text-xs text-muted-foreground">{LEAD_QUALITY_HONESTY}</p>
            <Button variant="ghost" size="sm" onClick={() => setSelectedLeadIds(new Set(visibleLeads.filter(lead => !isLeadTerminal(lead)).map(lead => lead.id)))}>
              Selectează clienții activi afișați
            </Button>
            {selectedLeadIds.size > 0 && (
              <>
                <label className="grid gap-1 font-medium">Mută {selectedLeadIds.size} selectați în etapa
                  <select className="h-10 rounded-md border bg-background px-2 font-normal" value={bulkTarget} onChange={e => setBulkTarget(e.target.value as CrmStage)}>
                    {CRM_STAGES.map(stage => <option key={stage} value={stage}>{PIPELINE_STAGE_LABELS[stage]}</option>)}
                  </select>
                </label>
                <Button variant="outline" disabled={Boolean(workingId)} onClick={prepareLeadBulk}>Pregătește mutarea</Button>
                <Button variant="ghost" onClick={() => setSelectedLeadIds(new Set())}>Deselectează</Button>
              </>
            )}
          </div>
          <p className="mb-3 text-xs leading-5 text-muted-foreground">Mutarea în bloc acceptă doar clienți pentru care etapa țintă este vecină cu etapa lor actuală (o etapă odată); restul sunt raportați ca săriți la confirmare.</p>
          <div className="divide-y rounded-xl border">
            {orderedLeads.map(lead => <LeadRow key={lead.id} lead={lead} quality={leadQuality.get(lead.id)} isWorking={Boolean(workingId)} selected={selectedLeadIds.has(lead.id)} onToggleSelected={() => toggleSelected(setSelectedLeadIds, lead.id)} onAdvance={() => void handleAdvance(lead)} onFollowUp={() => void handleFollowUp(lead)} onMarkResponded={() => void handleMarkResponded(lead)} hasFollowUp={followUps.some(item => item.status === 'OPEN' && item.lead_id === lead.id)} />)}
            {visibleLeads.length === 0 && <div className="p-8 text-center"><p>Nu există clienți pentru această selecție.</p>{(query || stageFilter !== 'active') && <Button variant="link" onClick={() => { setQuery(''); setStageFilter('active') }}>Resetează filtrele</Button>}</div>}
          </div>
        </TabsContent><TabsContent value="pipeline">
          {dealsError && <p role="alert" className="mb-4 rounded-xl border p-3 text-sm">Tranzacțiile nu au putut fi încărcate ({dealsError}); tabla arată doar clienții.</p>}
          <PipelineBoardView
            board={board}
            dealsTruncated={deals.length >= PIPELINE_DEAL_LIMIT}
            working={Boolean(workingId)}
            selectedLeadIds={selectedLeadIds}
            onToggleLead={id => toggleSelected(setSelectedLeadIds, id)}
            onMoveLead={(lead, target) => void handleMoveLead(lead, target)}
            onOpenDeals={() => navigateTo('deal-room')}
          />
          {selectedLeadIds.size > 0 && (
            <div className="mt-4 flex flex-wrap items-end gap-3 text-sm">
              <label className="grid gap-1 font-medium">Mută {selectedLeadIds.size} selectați în etapa
                <select className="h-10 rounded-md border bg-background px-2 font-normal" value={bulkTarget} onChange={e => setBulkTarget(e.target.value as CrmStage)}>
                  {CRM_STAGES.map(stage => <option key={stage} value={stage}>{PIPELINE_STAGE_LABELS[stage]}</option>)}
                </select>
              </label>
              <Button variant="outline" disabled={Boolean(workingId)} onClick={prepareLeadBulk}>Pregătește mutarea</Button>
              <Button variant="ghost" onClick={() => setSelectedLeadIds(new Set())}>Deselectează</Button>
            </div>
          )}
        </TabsContent><TabsContent value="contacts">
          <StaleQueueView queue={staleQueue} />
          <p className="mb-4 text-sm text-muted-foreground">Contactările sunt ordonate după termen. Marchează-le finalizate după ce ai discutat cu clientul.</p>
          {selectedFollowUpIds.size > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
              <span>{selectedFollowUpIds.size} contactări selectate:</span>
              <Button variant="outline" size="sm" disabled={Boolean(workingId)} onClick={() => prepareFollowUpBulk('complete')}>Marchează finalizate</Button>
              {[1, 3, 7].map(days => (
                <Button key={days} variant="outline" size="sm" disabled={Boolean(workingId)} onClick={() => prepareFollowUpBulk(days)}>
                  Amână {days} {days === 1 ? 'zi' : 'zile'}
                </Button>
              ))}
              <Button variant="ghost" size="sm" onClick={() => setSelectedFollowUpIds(new Set())}>Deselectează</Button>
            </div>
          )}
          <div className="divide-y rounded-xl border">
            {scopedFollowUps.map(item => <article key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-2">
                <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={selectedFollowUpIds.has(item.id)} onChange={() => toggleSelected(setSelectedFollowUpIds, item.id)} aria-label={`Selectează contactarea ${item.title} pentru acțiune în bloc`} />
                <div className="min-w-0"><h2 className="break-words font-medium">{item.title}</h2><p className="mt-1 text-sm text-muted-foreground">{shortDate(item.due_at)}{Date.parse(item.due_at) < Date.now() ? ' · Termen depășit' : ''}</p></div></div>
              <Button variant="outline" className="shrink-0" disabled={Boolean(workingId)} onClick={() => void handleComplete(item.id)}>Marchează finalizat</Button>
            </article>)}
            {scopedFollowUps.length === 0 && <p className="p-8 text-center text-muted-foreground">Nu ai contactări planificate. Le poți adăuga din lista de clienți.</p>}
          </div>
        </TabsContent></Tabs>
      </PageContainer>
    </PageShell>
  )
}

function LeadRow({ lead, quality, isWorking, hasFollowUp, selected, onToggleSelected, onAdvance, onFollowUp, onMarkResponded }: { lead: CrmLead; quality?: LeadQuality; isWorking: boolean; hasFollowUp: boolean; selected: boolean; onToggleSelected: () => void; onAdvance: () => void; onFollowUp: () => void; onMarkResponded: () => void }) {
  const property = relationOne(lead.properties)
  const stage = normalizeCrmStage(lead.status)
  const closed = isLeadTerminal(lead)
  const next = CRM_STAGES[CRM_STAGES.indexOf(stage) + 1]
  return <article className="p-4 sm:p-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-2">
        {!closed && <input type="checkbox" className="mt-1.5 h-4 w-4 shrink-0" checked={selected} onChange={onToggleSelected} aria-label={`Selectează ${lead.name} pentru acțiune în bloc`} />}
        <div className="min-w-0">
        <h2 className="break-words font-semibold">{lead.name}</h2>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {lead.phone && <a className="break-all text-primary underline-offset-4 hover:underline" href={`tel:${lead.phone}`}>{lead.phone}</a>}
          {lead.email && <a className="break-all text-primary underline-offset-4 hover:underline" href={`mailto:${lead.email}`}>{lead.email}</a>}
          {!lead.phone && !lead.email && <span className="text-muted-foreground">Date de contact indisponibile</span>}
        </div>
        {property && <p className="mt-2 break-words text-sm text-muted-foreground">{property.title} · {property.zone || property.city || 'Zonă nespecificată'}</p>}
        </div>
      </div>
      <Badge variant="secondary" className="shrink-0">{closed ? lead.status === 'WON' ? 'Câștigat' : lead.status === 'LOST' ? 'Pierdut' : 'Încheiat' : STAGE_META[stage].label}</Badge>
    </div>
    {(() => { const sla = leadSla(lead); return sla.awaitingFirstResponse ? (
      <p className={`mt-3 text-sm font-medium tabular-nums ${sla.overdue ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}`}>
        {sla.overdue
          ? `Peste termen cu ${formatWaiting(sla.overdueMs ?? 0)} · așteaptă de ${formatWaiting(sla.waitingMs ?? 0)}`
          : `Așteaptă primul răspuns de ${formatWaiting(sla.waitingMs ?? 0)} · termen ${shortDate(sla.dueAt)}`}
      </p>
    ) : sla.responseState === 'responded' && sla.firstResponseMs !== null ? (
      <p className="mt-3 text-sm tabular-nums text-muted-foreground">Prim răspuns în {formatWaiting(sla.firstResponseMs)} · {shortDate(lead.first_response_at)}</p>
    ) : sla.responseState === 'unrecorded' ? (
      <p className="mt-3 text-sm text-muted-foreground">Răspuns neînregistrat — solicitarea a fost lucrată înainte de activarea înregistrării timpului de răspuns.</p>
    ) : null })()}
    {!closed && <div className="mt-4 flex flex-wrap items-center gap-2">
      {leadSla(lead).awaitingFirstResponse && <Button onClick={onMarkResponded} disabled={isWorking}>Am răspuns</Button>}
      {next && <Button variant="outline" onClick={onAdvance} disabled={isWorking}>Mută în etapa „{STAGE_META[next].label}”</Button>}
      <Button variant="ghost" onClick={onFollowUp} disabled={isWorking || hasFollowUp}>{hasFollowUp ? 'Contactare deja planificată' : 'Amintește-mi mâine la 10:00'}</Button>
    </div>}
    {!closed && (
      <details className="mt-3">
        <summary className="w-fit cursor-pointer py-1 text-sm font-medium">Șablon de răspuns</summary>
        <div className="pt-2">
          <AgentTemplateUse
            leadEmail={lead.email}
            context={{
              leadName: lead.name,
              propertyTitle: property?.title,
              zone: property?.zone || lead.zone_interest,
              price: property?.price,
              currency: property?.currency,
              budgetMin: lead.budget_min,
              budgetMax: lead.budget_max,
              agentName: undefined,
            }}
          />
        </div>
      </details>
    )}
    {quality?.summary && <p className="mt-3 text-sm font-medium text-amber-700 dark:text-amber-400">{quality.summary}</p>}
    <details className="mt-3 text-sm text-muted-foreground"><summary className="w-fit cursor-pointer py-1">Detalii solicitare</summary><p className="pt-2">Primită: {shortDate(lead.created_at)} · Sursă: {lead.source || 'Website'} · Scor: {lead.score}/100</p>{quality && (quality.signals.length > 0 || quality.relatedCount > 0) && <p className="pt-2">{quality.signals.map(signal => `${signal.label} (+${signal.points})`).join(' · ')}{quality.relatedCount > 0 ? `${quality.signals.length ? ' · ' : ''}Același contact a întrebat și despre ${quality.relatedCount} ${quality.relatedCount === 1 ? 'altă proprietate' : 'alte proprietăți'} (nu e duplicat).` : ''}</p>}</details>
  </article>
}

function SimpleState({ icon: Icon, title, description, action }: { icon: React.ElementType; title: string; description: string; action?: React.ReactNode }) {
  return <div className="mx-auto flex min-h-[65vh] max-w-lg flex-col items-center justify-center px-4 text-center"><Icon className="h-11 w-11 text-primary" /><h1 className="mt-4 text-2xl font-bold">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{description}</p>{action ? <div className="mt-5">{action}</div> : null}</div>
}
