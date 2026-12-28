'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/ui/page-state'
import { useAuth, type AccountProfile } from '@/contexts/auth-context'
import { useAppStore } from '@/store/use-app-store'
import { openViewingDocuments, readAppointmentContext, readDealContext } from '@/lib/document-navigation'
import { fetchDealRooms, type DealRoom } from '@/lib/transaction-workspace'
import { fetchDealUnreadCounts } from '@/lib/deal-messages-client'
import { DEFAULT_TRANSACTION_FILTERS, TransactionList, type TransactionFilters } from '@/components/features/transactions/transaction-list'
import { TransactionDetail, type TransactionActionError, type TransactionDraft, type TransactionMutationKind, type TransactionMutationResult } from '@/components/features/transactions/transaction-detail'

interface TransactionContext { dealId: string | null; appointmentId: string | null }

function readContext(): TransactionContext {
  return { dealId: readDealContext(), appointmentId: readAppointmentContext() }
}

export function DealRoomPage({ active = true, profileSnapshot }: { active?: boolean; profileSnapshot?: AccountProfile } = {}) {
  const { user, profile, loading } = useAuth()
  const navigateTo = useAppStore(state => state.navigateTo)
  const currentProfile = profileSnapshot || profile
  if (loading && !profileSnapshot) return <PageState tone="loading" title="Verificăm contul" description="Încărcăm tranzacțiile disponibile pentru tine." />
  if (!user || !currentProfile || currentProfile.id !== user.id) return <div className="mx-auto max-w-xl px-4 py-8"><PageState title="Intră în cont" description="Autentifică-te pentru a consulta tranzacțiile tale." action={<Button className="min-h-11" onClick={() => navigateTo('login')}>Autentificare</Button>} /></div>
  return <TransactionWorkspace key={`${user.id}:${currentProfile.role}`} active={active} userId={user.id} userEmail={user.email || ''} profile={currentProfile} />
}

function TransactionWorkspace({ userId, userEmail, profile, active }: { userId: string; userEmail: string; profile: AccountProfile; active: boolean }) {
  const navigateTo = useAppStore(state => state.navigateTo)
  const [context, setContext] = useState<TransactionContext>(readContext)
  const [rooms, setRooms] = useState<DealRoom[]>([])
  const [loaded, setLoaded] = useState(false)
  const [refreshing, setRefreshing] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [filters, setFilters] = useState<TransactionFilters>(DEFAULT_TRANSACTION_FILTERS)
  const [drafts, setDrafts] = useState<Record<string, TransactionDraft>>({})
  const [mutations, setMutations] = useState<Record<string, TransactionMutationKind>>({})
  const [actionErrors, setActionErrors] = useState<Record<string, TransactionActionError | undefined>>({})
  const [warnings, setWarnings] = useState<Record<string, TransactionMutationResult>>({})
  const [unreadByDeal, setUnreadByDeal] = useState<Record<string, number>>({})
  const alive = useRef(true)
  const activeRef = useRef(active)
  activeRef.current = active
  const requestVersion = useRef(0)
  const readAbort = useRef<AbortController | null>(null)
  const locks = useRef(new Set<string>())
  const readUsable = useRef(false)
  const contextRef = useRef(context)
  contextRef.current = context
  const workspaceRef = useRef<HTMLDivElement>(null)
  const lastOpenedRoom = useRef<string | null>(null)
  const focusedView = useRef<{ active: boolean; roomId: string | null; initialized: boolean }>({ active: false, roomId: null, initialized: false })

  const changeContext = useCallback((next: TransactionContext, replace = false) => {
    const url = new URL(window.location.href)
    url.pathname = '/cont/tranzactii'
    url.searchParams.delete('page')
    if (next.dealId) url.searchParams.set('deal', next.dealId)
    else url.searchParams.delete('deal')
    if (next.appointmentId) url.searchParams.set('appointment', next.appointmentId)
    else url.searchParams.delete('appointment')
    url.searchParams.delete('focus')
    const target = `${url.pathname}${url.search}`
    if (target !== `${window.location.pathname}${window.location.search}`) {
      window.history[replace ? 'replaceState' : 'pushState']({ hqsPage: 'deal-room' }, '', target)
    }
    contextRef.current = next
    setContext(next)
    if (!replace) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  const loadRooms = useCallback(async () => {
    if (!alive.current || !activeRef.current) return
    const version = ++requestVersion.current
    readAbort.current?.abort()
    const controller = new AbortController()
    readAbort.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 12_000)
    const current = () => alive.current && activeRef.current && version === requestVersion.current
    readUsable.current = false
    setRefreshing(true)
    setLoadError('')
    try {
      const nextRooms = await fetchDealRooms(controller.signal)
      if (!current()) return
      setRooms(nextRooms)
      // Unread message counts (slice 5); {} pre-migration, list unchanged.
      void fetchDealUnreadCounts(nextRooms.map(item => item.id), userId).then(counts => {
        if (current()) setUnreadByDeal(counts)
      })
      setLoaded(true)
      readUsable.current = true
      setDrafts(previous => Object.fromEntries(Object.entries(previous).map(([id, draft]) => [id,
        draft.next?.committed && nextRooms.some(item => item.id === id) ? { ...draft, next: undefined } : draft,
      ])))
      setWarnings(previous => Object.fromEntries(Object.entries(previous).filter(([id, warning]) => {
        if (!warning.pendingParentOfferId) return true
        const parent = nextRooms.find(room => room.id === id)?.property_offers?.find(offer => offer.id === warning.pendingParentOfferId)
        return !parent || !['COUNTERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'].includes(parent.status)
      })))
    } catch {
      if (current()) setLoadError(controller.signal.aborted
        ? 'Tranzacțiile nu au răspuns la timp. Reîncearcă; datele și modificările tale rămân aici.'
        : 'Nu am putut actualiza tranzacțiile. Reîncearcă; datele și modificările tale rămân aici.')
    } finally {
      window.clearTimeout(timeout)
      if (current()) setRefreshing(false)
    }
  }, [userId])

  useEffect(() => {
    alive.current = true
    const syncContext = () => {
      if (!activeRef.current || !window.location.pathname.startsWith('/cont/tranzactii')) return
      const next = readContext()
      contextRef.current = next
      setContext(next)
    }
    window.addEventListener('popstate', syncContext)
    return () => {
      alive.current = false
      requestVersion.current += 1
      readAbort.current?.abort()
      window.removeEventListener('popstate', syncContext)
    }
  }, [])

  useEffect(() => {
    if (active) queueMicrotask(() => {
      if (!alive.current || !activeRef.current) return
      const next = readContext()
      contextRef.current = next
      setContext(next)
      void loadRooms()
    })
    else {
      readUsable.current = false
      requestVersion.current += 1
      readAbort.current?.abort()
    }
  }, [active, loadRooms])

  const matches = context.dealId ? rooms.filter(room => room.id === context.dealId
    && (!context.appointmentId || room.deal_appointments?.some(link => link.appointment_id === context.appointmentId)))
    : context.appointmentId ? rooms.filter(room => room.deal_appointments?.some(link => link.appointment_id === context.appointmentId)) : []
  const room = matches.length === 1 ? matches[0] : null
  const hasContext = Boolean(context.dealId || context.appointmentId)
  const unresolvedContext = loaded && hasContext && !room
  const appointmentId = room ? context.appointmentId || (room.deal_appointments?.length === 1 ? room.deal_appointments[0]?.appointment_id ?? null : null) : null
  const roomId = room?.id || null

  useEffect(() => {
    if (!active) { focusedView.current.active = false; return }
    if (!loaded) return
    const urlContext = readContext()
    if (urlContext.dealId !== context.dealId || urlContext.appointmentId !== context.appointmentId) return
    const previous = focusedView.current
    const changed = !previous.initialized || !previous.active || previous.roomId !== roomId
    focusedView.current = { active: true, roomId, initialized: true }
    if (!changed) return
    const previousRoomId = previous.roomId || lastOpenedRoom.current
    if (roomId) lastOpenedRoom.current = roomId
    const originalRow = previousRoomId ? Array.from(workspaceRef.current?.querySelectorAll<HTMLButtonElement>('[data-transaction-id]') || [])
      .find(row => row.dataset.transactionId === previousRoomId) : null
    const target = roomId ? workspaceRef.current?.querySelector<HTMLElement>('#transaction-detail-title')
      : originalRow || workspaceRef.current?.querySelector<HTMLElement>('#transaction-list-title')
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [active, loaded, roomId, context.dealId, context.appointmentId])

  const runMutation = async (roomId: string, kind: TransactionMutationKind, operation: () => Promise<void | TransactionMutationResult>, success: string, onCommitted: () => void) => {
    if (!alive.current || !activeRef.current || !readUsable.current || locks.current.has(roomId)) return
    locks.current.add(roomId)
    setMutations(previous => ({ ...previous, [roomId]: kind }))
    setActionErrors(previous => ({ ...previous, [roomId]: undefined }))
    try {
      const result = await operation()
      if (!alive.current) return
      onCommitted()
      if (result?.warning) setWarnings(previous => ({ ...previous, [roomId]: result }))
      else if (activeRef.current && (contextRef.current.dealId === roomId || (!contextRef.current.dealId && contextRef.current.appointmentId && room?.id === roomId
        && room.deal_appointments?.some(link => link.appointment_id === contextRef.current.appointmentId)))) toast.success(success)
      if (activeRef.current) await loadRooms()
      else readUsable.current = false
    } catch (cause) {
      if (!alive.current) return
      setActionErrors(previous => ({ ...previous, [roomId]: { kind, message: cause instanceof Error ? cause.message : 'Modificarea nu a putut fi salvată. Datele completate sunt păstrate; încearcă din nou.' } }))
    } finally {
      locks.current.delete(roomId)
      if (alive.current) setMutations(previous => {
        const next = { ...previous }
        delete next[roomId]
        return next
      })
    }
  }

  const openViewing = (id: string) => {
    navigateTo('vizionarile-mele', { appointmentId: id })
  }

  const refreshButton = <Button variant="outline" className="min-h-11 shrink-0" disabled={refreshing || Object.keys(mutations).length > 0} aria-busy={refreshing} onClick={() => void loadRooms()}><RefreshCw aria-hidden="true" className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />{refreshing ? 'Se actualizează…' : 'Actualizează'}</Button>

  return <div ref={workspaceRef} data-transaction-workspace className={`mx-auto min-w-0 space-y-6 px-4 py-6 sm:px-6 ${room ? 'max-w-3xl' : 'max-w-5xl'}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      {room ? <Button variant="link" className="min-h-11 whitespace-normal px-0" onClick={() => changeContext({ dealId: null, appointmentId: null })}>Toate tranzacțiile</Button> : <div className="min-w-0"><h1 id="transaction-list-title" tabIndex={-1} className="scroll-mt-36 text-2xl font-semibold">Tranzacții</h1><p className="mt-2 max-w-prose text-sm text-muted-foreground">Fiecare dosar adună vizionarea, oferta, documentele, semnăturile și cronologia unei proprietăți. Alege dosarul pentru a vedea ce urmează și cine acționează.</p></div>}
      {refreshButton}
    </div>
    {!loaded ? <PageState tone={loadError ? 'error' : 'loading'} title={loadError ? 'Tranzacțiile nu sunt disponibile' : 'Încărcăm tranzacțiile'} description={loadError || 'Pregătim dosarele la care ai acces.'} /> : <>
      {loadError && <div role="alert" className="space-y-2 rounded-lg border border-destructive/40 p-3 text-sm"><p>{loadError}</p><p className="text-muted-foreground">Poți consulta dosarele și continua completarea. Salvarea revine după actualizarea datelor.</p><Button variant="outline" className="min-h-11" onClick={() => void loadRooms()}>Reîncearcă actualizarea</Button></div>}
      {room ? <>
        {warnings[room.id]?.warning && <div role="alert" className="rounded-lg border border-amber-300 p-3 text-sm"><p>{warnings[room.id]?.warning}</p><Button variant="outline" className="mt-3 min-h-11" disabled={refreshing || Boolean(mutations[room.id])} onClick={() => void loadRooms()}>Verifică starea ofertelor</Button></div>}
        <TransactionDetail key={room.id} room={room} profile={profile} userId={userId} userEmail={userEmail} appointmentId={appointmentId}
          unreadMessages={unreadByDeal[room.id] ?? 0}
          onMessagesRead={dealId => setUnreadByDeal(previous => {
            if (!(dealId in previous)) return previous
            const next = { ...previous }
            delete next[dealId]
            return next
          })}
          draft={drafts[room.id] || {}} busy={mutations[room.id] || null} readUnavailable={!active || refreshing || Boolean(loadError) || !readUsable.current} actionError={actionErrors[room.id]}
          onDraftChange={changes => setDrafts(previous => ({ ...previous, [room.id]: { ...previous[room.id], ...changes } }))}
          onMutation={(kind, operation, success, onCommitted) => runMutation(room.id, kind, operation, success, onCommitted)}
          onChooseAppointment={id => changeContext({ dealId: room.id, appointmentId: id || null }, true)}
          onOpenDocuments={() => { if (appointmentId) openViewingDocuments(navigateTo, appointmentId, room.id, { focus: 'primary' }) }}
          onOpenViewing={() => { if (appointmentId) openViewing(appointmentId) }} />
      </> : <>
        {unresolvedContext && <div role="alert" className="rounded-lg border border-amber-300 p-4 text-sm"><p className="font-medium">{matches.length > 1 ? 'Această vizionare apare în mai multe dosare. Alege tranzacția.' : 'Dosarul cerut nu este disponibil pentru acest cont.'}</p><p className="mt-2">Alege explicit un dosar din listă sau revino la vizionări.</p><Button variant="outline" className="mt-3 min-h-11" onClick={() => { if (context.appointmentId) openViewing(context.appointmentId); else navigateTo('vizionarile-mele') }}>Înapoi la vizionări</Button></div>}
        <TransactionList rooms={rooms} role={profile.role} userId={userId} filters={filters} unreadByDeal={unreadByDeal} onFiltersChange={setFilters}
          onOpen={item => changeContext({ dealId: item.id, appointmentId: item.deal_appointments?.length === 1 ? item.deal_appointments[0]?.appointment_id ?? null : null })}
          onViewings={() => navigateTo('vizionarile-mele')} onCatalog={() => navigateTo('proprietati')} />
      </>}
    </>}
  </div>
}
