'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, RefreshCw, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog } from '@/components/ui/dialog'
import { ViewingDialogContent } from '@/components/dialogs/viewing-dialog-content'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/contexts/auth-context'
import { useAppStore } from '@/store/use-app-store'
import { formatDateRO } from '@/lib/utils'
import type { AccountRole } from '@/lib/account-roles'
import type { Vizionare } from '@/lib/types'
import { VizionareFeedbackDialog } from '@/components/dialogs/vizionare-feedback-dialog'
import { AgentReviewForm } from '@/components/agent-review-form'
import { ReviewCollectionPrompt } from '@/components/review-collection-prompt'
import { reviewPromptCandidates } from '@/lib/review-collection'
import { toast } from 'sonner'
import { PageContainer, PageShell } from '@/components/layout'
import { PageState } from '@/components/ui/page-state'
import { VizionareCard } from '@/components/features/vizionare-card'
import { ViewingDayPlanner } from '@/components/viewing-day-planner'
import { ViewingReminders } from '@/components/viewing-reminders'
import { readAppointmentContext } from '@/lib/document-navigation'
import { fetchDealRooms, type DealRoom } from '@/lib/transaction-workspace'
import { getTransactionProcess } from '@/lib/transaction-process'
import { getViewingProcessGroup } from '@/lib/viewing-guidance'
import { cancelViewing, cancelViewingByAgent, checkInViewing, completeViewing, confirmViewing, listViewings, markViewingNoShow, requestViewingUpdateNotification, rescheduleViewing, saveViewingFeedback } from '@/lib/viewing-documents'
import { RESCHEDULE_DURATIONS, RESCHEDULE_HONESTY } from '@/lib/viewing-reschedule'

type ViewingGroup = 'active' | 'followup' | 'history'
const GROUPS: { value: ViewingGroup; label: string; description: string; empty: string }[] = [
  { value: 'active', label: 'Programări', description: 'Solicitări în așteptare, întâlniri confirmate și vizite în desfășurare.', empty: 'Nu există programări active' },
  { value: 'followup', label: 'După vizită', description: 'Vizite în așteptarea deciziei clientului sau cu o tranzacție în curs.', empty: 'Nu există vizite de continuat' },
  { value: 'history', label: 'Istoric', description: 'Vizite închise, programări anulate și neprezentări.', empty: 'Istoricul este gol' },
]
const STATUS_OPTIONS: Record<ViewingGroup, string[][]> = {
  active: [['pending', 'În așteptare'], ['confirmed', 'Confirmată'], ['checked_in', 'În desfășurare']],
  followup: [['completed', 'Finalizată']],
  history: [['completed', 'Vizită încheiată'], ['no_show', 'Neprezentare'], ['cancelled_by_client', 'Anulată de client'], ['cancelled_by_agent', 'Anulată de agenție'], ['cancelled', 'Anulată']],
}

export function VizionarileMelePage() {
  const { user, profile, loading } = useAuth()
  const navigateTo = useAppStore(state => state.navigateTo)
  if (loading || (user && !profile)) return <PageState tone="loading" title="Încărcăm vizionările" />
  if (!user || !profile) return <PageContainer width="narrow" className="py-10"><PageState icon={User} title="Autentifică-te" description="Intră în cont pentru a vedea programările tale."
    action={<Button className="min-h-11" onClick={() => navigateTo('login')}>Autentificare</Button>} /></PageContainer>
  return <ViewingWorkspace key={user.id} userId={user.id} role={profile.role} />
}

function ViewingWorkspace({ userId, role }: { userId: string; role: AccountRole }) {
  const { navigateTo, setVizionareProperty } = useAppStore()
  const [vizionari, setVizionari] = useState<Vizionare[]>([])
  const [rooms, setRooms] = useState<DealRoom[]>([])
  const [dataLoading, setDataLoading] = useState(true)
  const [dealsLoading, setDealsLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [dealsLoaded, setDealsLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [dealsError, setDealsError] = useState('')
  const [activeTab, setActiveTab] = useState<ViewingGroup>('active')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [feedbackVizionare, setFeedbackVizionare] = useState<Vizionare | null>(null)
  const [cancelRequest, setCancelRequest] = useState<{ id: string; actor: 'client' | 'agency' } | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [rescheduleRequest, setRescheduleRequest] = useState<Vizionare | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleTime, setRescheduleTime] = useState('')
  const [rescheduleDuration, setRescheduleDuration] = useState(60)
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set())
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({})
  const locks = useRef(new Set<string>())
  const loadVersion = useRef(0)
  const readAbort = useRef<AbortController | null>(null)
  const alive = useRef(true)
  const modalOpen = useRef(false)
  const canManage = role === 'ADMIN' || role === 'AGENT'

  useEffect(() => {
    modalOpen.current = Boolean(cancelRequest || rescheduleRequest || feedbackVizionare)
    if (modalOpen.current) toast.dismiss('viewing-status')
  }, [cancelRequest, rescheduleRequest, feedbackVizionare])

  const refreshViewings = useCallback(async () => {
    const version = ++loadVersion.current
    readAbort.current?.abort()
    const controller = new AbortController()
    readAbort.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 12_000)
    const current = () => alive.current && version === loadVersion.current
    setDataLoading(true)
    setDealsLoading(true)
    setLoadError('')
    setDealsError('')
    // Related transaction data must never prevent the appointment list from rendering.
    const pendingDeals = fetchDealRooms(controller.signal).then(deals => {
      if (current()) { setRooms(deals); setDealsLoaded(true) }
    }).catch(() => {
      if (current()) setDealsError(controller.signal.aborted ? 'Tranzacțiile nu au răspuns la timp. Încearcă din nou.' : 'Informațiile tranzacțiilor nu sunt disponibile momentan.')
    }).finally(() => { if (current()) setDealsLoading(false) })
    const pendingVisits = listViewings(controller.signal).then(visits => {
      if (current()) { setVizionari(visits); setLoaded(true) }
    }).catch(() => {
      if (current()) setLoadError(controller.signal.aborted ? 'Vizionările nu au răspuns la timp. Încearcă din nou.' : 'Vizionările nu au putut fi încărcate.')
    }).finally(() => { if (current()) setDataLoading(false) })
    void Promise.allSettled([pendingVisits, pendingDeals]).then(() => window.clearTimeout(timeout))
    await pendingVisits
  }, [])

  useEffect(() => {
    alive.current = true
    let active = true
    queueMicrotask(() => { if (active) void refreshViewings() })
    return () => { active = false; alive.current = false; loadVersion.current += 1; readAbort.current?.abort() }
  }, [refreshViewings])

  const transactionUnavailable = dealsLoading || !dealsLoaded || Boolean(dealsError)
  const transactions = useMemo(() => new Map(rooms.flatMap(room => {
    const process = getTransactionProcess(room, role, userId)
    return ['negotiation', 'contract', 'closed'].includes(process.phase)
      ? (room.deal_appointments || []).map(link => [link.appointment_id, { id: room.id, process }] as const) : []
  })), [rooms, role, userId])
  const viewingGroup = useCallback((viewing: Vizionare): ViewingGroup => {
    const transaction = transactions.get(viewing.id)
    if (viewing.status === 'completed' && transaction) return transaction.process.phase === 'closed' ? 'history' : 'followup'
    return getViewingProcessGroup(viewing)
  }, [transactions])
  const groups = useMemo(() => {
    const grouped: Record<ViewingGroup, Vizionare[]> = { active: [], followup: [], history: [] }
    for (const viewing of vizionari) grouped[viewingGroup(viewing)].push(viewing)
    const byDate = (a: Vizionare, b: Vizionare) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
    grouped.active.sort(byDate)
    grouped.followup.sort((a, b) => byDate(b, a))
    grouped.history.sort((a, b) => byDate(b, a))
    return grouped
  }, [vizionari, viewingGroup])
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('ro')
  const matches = (viewing: Vizionare) => normalize([viewing.propertyTitle, viewing.staffName, canManage ? viewing.userName : '', viewing.date].join(' ')).includes(normalize(search.trim()))
    && (statusFilter === 'all' || viewing.status === statusFilter)
  const resetFilters = () => { setSearch(''); setStatusFilter('all') }
  const appointmentId = readAppointmentContext()
  const focusedViewing = vizionari.find(viewing => viewing.id === appointmentId)
  const cancelledViewing = vizionari.find(viewing => viewing.id === cancelRequest?.id)

  const beginAction = (id: string) => {
    if (locks.current.has(id)) return false
    locks.current.add(id)
    setBusyIds(new Set(locks.current))
    setActionErrors(current => ({ ...current, [id]: '' }))
    return true
  }
  const endAction = (id: string) => {
    locks.current.delete(id)
    if (alive.current) setBusyIds(new Set(locks.current))
  }
  const actionFailure = (id: string, error: unknown) => {
    if (alive.current) setActionErrors(current => ({ ...current, [id]: error instanceof Error ? error.message : 'Verifică conexiunea și încearcă din nou.' }))
  }
  const updateStatus = (id: string, status: Vizionare['status'], reason?: string) => {
    if (alive.current) setVizionari(items => items.map(item => item.id === id ? { ...item, status, ...(reason ? { cancellationReason: reason } : {}) } : item))
  }
  const runAction = async (id: string, action: () => Promise<void>, status: Vizionare['status'], success: string) => {
    if (!beginAction(id)) return
    try {
      await action()
      if (!alive.current) return
      updateStatus(id, status)
      if (!modalOpen.current) toast.success(success, { id: 'viewing-status' })
      await refreshViewings()
    } catch (error) { actionFailure(id, error) }
    finally { endAction(id) }
  }
  const requestCancellation = (id: string, actor: 'client' | 'agency') => {
    setCancelReason('')
    setActionErrors(current => ({ ...current, [id]: '' }))
    setCancelRequest({ id, actor })
  }
  const confirmCancellation = async () => {
    if (!cancelRequest) return
    const { id, actor } = cancelRequest
    const reason = cancelReason.trim()
    if (actor === 'agency' && reason.length < 3) return
    if (!beginAction(id)) return
    try {
      await (actor === 'agency' ? cancelViewingByAgent(id, reason) : cancelViewing(id, reason || 'Anulare solicitată de client'))
      if (!alive.current) return
      updateStatus(id, actor === 'agency' ? 'cancelled_by_agent' : 'cancelled_by_client', reason)
      void requestViewingUpdateNotification(id, 'cancelled')
      setCancelRequest(null)
      setCancelReason('')
      toast.success('Vizionare anulată. Intervalul a fost eliberat.', { id: 'viewing-status' })
      await refreshViewings()
    } catch (error) { actionFailure(id, error) }
    finally { endAction(id) }
  }
  const reschedule = async (viewing: Vizionare) => {
    if (!beginAction(viewing.id)) return
    try {
      const activeAppointment = viewing.status === 'pending' || viewing.status === 'confirmed'
      if (!activeAppointment) {
        // History stays untouched; a fresh booking is a new request.
        setRescheduleRequest(null)
        setVizionareProperty(viewing.propertyId, viewing.propertyTitle)
        navigateTo('programare-vizionare')
        toast.info('Programarea din istoric se păstrează. Alege o nouă dată.', { id: 'viewing-status' })
        return
      }
      const actor = canManage ? 'agency' : 'client'
      const result = await rescheduleViewing(viewing, {
        date: rescheduleDate, startTime: rescheduleTime,
        durationMinutes: rescheduleDuration, actor,
      })
      if (!alive.current) return
      void requestViewingUpdateNotification(viewing.id, 'rescheduled')
      setRescheduleRequest(null)
      toast.success(
        result.nextStatus === 'PENDING' && actor === 'client'
          ? 'Vizionare reprogramată. Noul interval așteaptă reconfirmarea agenției.'
          : 'Vizionare reprogramată la noul interval.',
        { id: 'viewing-status' },
      )
      await refreshViewings()
    } catch (error) { actionFailure(viewing.id, error) }
    finally { endAction(viewing.id) }
  }
  const requestReschedule = (viewing: Vizionare) => {
    setActionErrors(current => ({ ...current, [viewing.id]: '' }))
    if (['pending', 'confirmed'].includes(viewing.status)) {
      setRescheduleDate(viewing.date)
      setRescheduleTime(viewing.startTime)
      const [startH = 0, startM = 0] = viewing.startTime.split(':').map(Number)
      const [endH = 0, endM = 0] = viewing.endTime.split(':').map(Number)
      const minutes = (endH * 60 + endM) - (startH * 60 + startM)
      setRescheduleDuration(
        (RESCHEDULE_DURATIONS as readonly number[]).includes(minutes) ? minutes : 60,
      )
      setRescheduleRequest(viewing)
    } else void reschedule(viewing)
  }
  const saveFeedback = async (input: Parameters<typeof saveViewingFeedback>[1]) => {
    if (!feedbackVizionare) throw new Error('Selectează vizionarea din nou.')
    const id = feedbackVizionare.id
    if (!beginAction(id)) throw new Error('O actualizare este deja în curs.')
    try {
      const result = await saveViewingFeedback(id, input)
      if (!alive.current) return
      setVizionari(items => items.map(item => item.id === id ? { ...item, rating: input.rating ?? undefined, feedback: input.feedback.trim(), wouldProceed: input.wouldProceed, structuredFeedback: result.structuredSaved ? input.structured : item.structuredFeedback } : item))
      if (!result.structuredSaved) {
        toast.warning('Decizia și comentariul au fost salvate. Evaluările pe dimensiuni și etichetele se vor putea salva după activarea lor în baza de date.', { id: 'viewing-feedback-pending' })
      }
      void refreshViewings()
    } finally { endAction(id) }
  }

  const renderViewing = (viewing: Vizionare) => <div key={viewing.id} id={`viewing-${viewing.id}`}>
    <VizionareCard vizionare={viewing} transaction={transactions.get(viewing.id)} transactionUnavailable={transactionUnavailable}
      busy={busyIds.has(viewing.id)} canManage={canManage} currentUserId={userId}
      onCancel={id => requestCancellation(id, 'client')} onAddFeedback={setFeedbackVizionare} onReschedule={requestReschedule}
      onConfirm={id => void runAction(id, () => confirmViewing(id), 'confirmed', 'Programarea a fost confirmată.')}
      onCheckIn={id => void runAction(id, () => checkInViewing(id), 'checked_in', 'Prezența a fost confirmată.')}
      onComplete={id => void runAction(id, () => completeViewing(id), 'completed', 'Vizionarea a fost finalizată.')}
      onNoShow={id => void runAction(id, () => markViewingNoShow(id), 'no_show', 'Neprezentarea a fost consemnată.')}
      onCancelByAgent={id => requestCancellation(id, 'agency')} />
    {!canManage && viewing.status === 'completed' && viewing.clientId === userId && <AgentReviewForm appointmentId={viewing.id} />}
    {actionErrors[viewing.id] && <p role="alert" className="mt-2 break-words text-sm text-destructive">Actualizarea nu a reușit. {actionErrors[viewing.id]}</p>}
  </div>
  const cancelling = Boolean(cancelRequest && busyIds.has(cancelRequest.id))
  const rescheduling = Boolean(rescheduleRequest && busyIds.has(rescheduleRequest.id))

  return <PageShell><PageContainer width="narrow" className="py-6 sm:py-8">
    <header className="mb-6">
      {appointmentId && <Button variant="link" className="mb-3 min-h-11 px-0" onClick={() => navigateTo('vizionarile-mele')}>Vezi toate vizionările</Button>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">{appointmentId ? 'Vizionare' : canManage ? 'Agenda vizionărilor' : 'Vizionările mele'}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{canManage ? 'Programările și următorul pas pentru fiecare client.' : 'Programările tale, de la confirmare până la decizia de după vizită.'}</p></div>
        <Button variant="outline" className="min-h-11 gap-2" disabled={dataLoading || dealsLoading} onClick={() => void refreshViewings()}><RefreshCw aria-hidden="true" className={'size-4 ' + (dataLoading || dealsLoading ? 'animate-spin motion-reduce:animate-none' : '')} />Actualizează</Button>
      </div>
      {!appointmentId && role === 'CLIENT' && <Button className="mt-4 min-h-11 gap-2" onClick={() => navigateTo('programare-vizionare')}><CalendarDays className="size-4" aria-hidden="true" />Programează o vizionare</Button>}
    </header>
    {loadError && <div className="mb-5 border-l-2 border-destructive pl-4"><p role="alert" className="text-sm">{loadError} {loaded && 'Afișăm ultimele date încărcate; acestea pot fi neactualizate.'}</p><Button variant="outline" className="mt-3 min-h-11" disabled={dataLoading} onClick={() => void refreshViewings()}>Încearcă din nou</Button></div>}
    {dealsError && <div className="mb-5 border-l-2 border-amber-500 pl-4"><p role="alert" className="text-sm">{dealsError} Vizionările și documentele lor rămân accesibile.</p><Button variant="outline" className="mt-3 min-h-11" disabled={dealsLoading} onClick={() => void refreshViewings()}>Reîncarcă tranzacțiile</Button></div>}
    {loaded && dataLoading && <p role="status" className="mb-4 text-sm text-muted-foreground">Actualizăm programările…</p>}
    {loaded && !dealsLoaded && dealsLoading && <p role="status" className="mb-4 text-sm text-muted-foreground">Verificăm tranzacțiile asociate vizitelor…</p>}
    {!loaded && dataLoading && <PageState compact tone="loading" title="Încărcăm programările" />}
    {loaded && (appointmentId ? (focusedViewing ? renderViewing(focusedViewing) : <PageState compact title="Vizionarea nu este disponibilă" description="Poate aparține altui cont sau nu mai este disponibilă." action={<Button className="min-h-11" onClick={() => navigateTo('vizionarile-mele')}>Vezi toate vizionările</Button>} />) : <>
      <ReviewCollectionPrompt candidates={reviewPromptCandidates(vizionari, userId, canManage)} />
      <ViewingReminders viewings={vizionari} />
      <ViewingDayPlanner viewings={vizionari} canShareItinerary={role === 'CLIENT'} />
      <Tabs value={activeTab} onValueChange={value => { setActiveTab(value as ViewingGroup); setStatusFilter('all') }}>
        <TabsList aria-label="Etapele vizionărilor" className="mb-5 grid h-auto w-full grid-cols-3 gap-1 p-1">
          {GROUPS.map(group => <TabsTrigger key={group.value} value={group.value} className="min-h-12 min-w-0 flex-col gap-0.5 whitespace-normal px-1 text-xs sm:flex-row sm:gap-2 sm:text-sm">{group.label}<span className="text-xs tabular-nums text-muted-foreground">{groups[group.value].length}</span></TabsTrigger>)}
        </TabsList>
        <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <div><Label htmlFor="viewing-search">Caută o vizionare</Label><Input id="viewing-search" className="mt-2 min-h-11" value={search} onChange={event => setSearch(event.target.value)} placeholder={canManage ? 'Proprietate, client, agent sau dată' : 'Proprietate, agent sau dată'} /></div>
          <div><Label htmlFor="viewing-status">Stare</Label><select id="viewing-status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="mt-2 h-11 w-full rounded-md border bg-background px-3 text-base"><option value="all">Toate stările</option>{STATUS_OPTIONS[activeTab].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        </div>
        {GROUPS.map(group => {
          const collection = groups[group.value]
          const visible = collection.filter(matches)
          const filtered = search.trim() !== '' || statusFilter !== 'all'
          return <TabsContent key={group.value} value={group.value}>
            <p className="mb-4 text-sm text-muted-foreground">{group.description}</p>
            <p role="status" className="mb-3 text-xs text-muted-foreground">{visible.length} din {collection.length} vizionări</p>
            {visible.length ? <div className="space-y-4">{visible.map(renderViewing)}</div> : <PageState compact
              title={filtered ? 'Nicio vizionare pentru aceste filtre' : group.empty}
              description={filtered ? 'Încearcă altă căutare sau resetează filtrele.' : group.value === 'active' ? canManage ? 'Solicitările noi vor apărea aici.' : 'Vei vedea aici solicitările și programările confirmate.' : group.description}
              action={filtered ? <Button variant="outline" className="min-h-11" onClick={resetFilters}>Resetează filtrele</Button> : undefined} />}
          </TabsContent>
        })}
      </Tabs>
    </>)}
  </PageContainer>

  <Dialog open={Boolean(cancelRequest)} onOpenChange={open => { if (!open && !cancelling) setCancelRequest(null) }}>
    <ViewingDialogContent title="Anulezi programarea?" description={`${cancelRequest?.actor === 'agency' ? 'Anulezi din partea agenției. ' : ''}Intervalul va fi eliberat, iar motivul va rămâne în istoric.`} closeLabel="Închide anularea" busy={cancelling}
      footer={<><Button variant="outline" disabled={cancelling} onClick={() => setCancelRequest(null)}>Păstrează programarea</Button><Button variant="destructive" disabled={cancelling || (cancelRequest?.actor === 'agency' && cancelReason.trim().length < 3)} onClick={() => void confirmCancellation()}>{cancelling ? 'Se anulează…' : 'Confirmă anularea'}</Button></>}>
      {cancelledViewing && <div className="space-y-1 break-words border-y py-3 text-sm"><p className="font-medium">{cancelledViewing.propertyTitle}</p><p>{formatDateRO(cancelledViewing.date)} · {cancelledViewing.startTime}–{cancelledViewing.endTime}</p>{canManage && <p>Client: {cancelledViewing.userName}</p>}</div>}
      <div className="space-y-2"><Label htmlFor="viewing-cancel-reason">Motiv {cancelRequest?.actor === 'agency' ? '(obligatoriu, minimum 3 caractere)' : '(opțional)'}</Label><Textarea id="viewing-cancel-reason" disabled={cancelling} value={cancelReason} onChange={event => setCancelReason(event.target.value.slice(0, 500))} rows={3} /><p className="text-right text-xs text-muted-foreground">{cancelReason.length}/500</p></div>
      {cancelRequest && actionErrors[cancelRequest.id] && <p role="alert" className="break-words text-sm text-destructive">{actionErrors[cancelRequest.id]}</p>}
    </ViewingDialogContent>
  </Dialog>
  <Dialog open={Boolean(rescheduleRequest)} onOpenChange={open => { if (!open && !rescheduling) setRescheduleRequest(null) }}>
    <ViewingDialogContent title="Reprogramezi vizionarea?" description={RESCHEDULE_HONESTY} closeLabel="Închide reprogramarea" busy={rescheduling}
      footer={<><Button variant="outline" disabled={rescheduling} onClick={() => setRescheduleRequest(null)}>Păstrează programarea</Button><Button disabled={rescheduling || !rescheduleDate || !rescheduleTime} onClick={() => { if (rescheduleRequest) void reschedule(rescheduleRequest) }}>{rescheduling ? 'Se reprogramează…' : 'Reprogramează'}</Button></>}>
      {rescheduleRequest && <p className="break-words text-sm">{rescheduleRequest.propertyTitle} · acum: {formatDateRO(rescheduleRequest.date)}, {rescheduleRequest.startTime}–{rescheduleRequest.endTime} (ora României)</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-2"><Label htmlFor="reschedule-date">Data nouă</Label><Input id="reschedule-date" type="date" disabled={rescheduling} value={rescheduleDate} onChange={event => setRescheduleDate(event.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="reschedule-time">Ora de început</Label><Input id="reschedule-time" type="time" disabled={rescheduling} value={rescheduleTime} onChange={event => setRescheduleTime(event.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="reschedule-duration">Durata</Label><select id="reschedule-duration" disabled={rescheduling} value={rescheduleDuration} onChange={event => setRescheduleDuration(Number(event.target.value))} className="h-11 w-full rounded-md border bg-background px-3 text-base">{RESCHEDULE_DURATIONS.map(minutes => <option key={minutes} value={minutes}>{minutes} minute</option>)}</select></div>
      </div>
      {!canManage && <p className="text-sm text-muted-foreground">După reprogramare, agenția trebuie să reconfirme noul interval.</p>}
      {rescheduleRequest && actionErrors[rescheduleRequest.id] && <p role="alert" className="break-words text-sm text-destructive">{actionErrors[rescheduleRequest.id]}</p>}
    </ViewingDialogContent>
  </Dialog>
  {feedbackVizionare && <VizionareFeedbackDialog key={feedbackVizionare.id} open onOpenChange={open => { if (!open) setFeedbackVizionare(null) }} vizionare={feedbackVizionare} onSaved={saveFeedback} />}
  </PageShell>
}
