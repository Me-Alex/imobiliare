'use client'

import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { AccountRole } from '@/lib/account-roles'
import { getTransactionProcess } from '@/lib/transaction-process'
import { getActiveDealOffer, relationOne, type DealRoom } from '@/lib/transaction-workspace'
import { STAGE_LABELS, caseLastActivity, documentReadiness } from '@/lib/case-file'

export interface TransactionFilters {
  query: string
  status: 'active' | 'closed' | 'all'
  sort: 'updated' | 'priority' | 'property'
}

export const DEFAULT_TRANSACTION_FILTERS: TransactionFilters = { query: '', status: 'active', sort: 'updated' }

export function getTransactionClient(room: DealRoom): string {
  const clientId = room.primary_client_id || getActiveDealOffer(room.property_offers || [])?.user_id
  if (!clientId) return (room.deal_participants?.filter(item => item.participant_role === 'CLIENT').length || 0) > 1 ? 'Mai mulți clienți · identitatea principală neprecizată' : 'Client neprecizat'
  const participant = room.deal_participants?.find(item => item.profile_id === clientId)
  const person = relationOne(participant?.profiles)
  return person?.full_name || person?.name || person?.email
    || 'Client neprecizat'
}

export function formatTransactionDate(value?: string | null): string {
  if (!value) return 'Data nu este stabilită'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Data nu este disponibilă'
  return new Intl.DateTimeFormat('ro-RO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date)
}

function searchable(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('ro').trim()
}

export function TransactionList({ rooms, role, userId, filters, unreadByDeal = {}, onFiltersChange, onOpen, onViewings, onCatalog }: {
  rooms: DealRoom[]
  role: AccountRole
  userId: string
  unreadByDeal?: Record<string, number>
  filters: TransactionFilters
  onFiltersChange: (filters: TransactionFilters) => void
  onOpen: (room: DealRoom) => void
  onViewings: () => void
  onCatalog?: () => void
}) {
  const rows = rooms.map(room => ({ room, process: getTransactionProcess(room, role, userId), client: getTransactionClient(room) }))
  const activeCount = rows.filter(row => row.process.phase !== 'closed').length
  const closedCount = rows.length - activeCount
  const query = searchable(filters.query)
  const visible = rows.filter(({ room, process, client }) => {
    if (filters.status === 'active' && process.phase === 'closed') return false
    if (filters.status === 'closed' && process.phase !== 'closed') return false
    const property = relationOne(room.properties)
    return !query || searchable([property?.title, property?.address, room.title, role === 'CLIENT' ? '' : client].filter(Boolean).join(' ')).includes(query)
  }).sort((a, b) => {
    if (filters.sort === 'priority' && a.process.actionable !== b.process.actionable) return a.process.actionable ? -1 : 1
    if (filters.sort === 'property') return (relationOne(a.room.properties)?.title || a.room.title).localeCompare(relationOne(b.room.properties)?.title || b.room.title, 'ro')
    return Date.parse(b.room.updated_at) - Date.parse(a.room.updated_at)
  })

  if (!rooms.length) return <section className="border-y py-8">
    <h2 className="font-semibold">Nu ai încă un dosar de tranzacție</h2>
    <p className="mt-2 max-w-prose text-sm text-muted-foreground">Dosarul adună vizionarea, oferta, documentele și cronologia pentru aceeași proprietate. Se deschide după o vizionare sau o ofertă.</p>
    <div className="mt-4 flex flex-wrap gap-2"><Button className="min-h-11" onClick={onViewings}>Vezi vizionările</Button>{onCatalog && <Button variant="outline" className="min-h-11" onClick={onCatalog}>Caută proprietăți</Button>}</div>
  </section>

  return <section aria-label="Lista tranzacțiilor" className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <div className="min-w-0"><Label htmlFor="transaction-search">Caută o tranzacție</Label><Input id="transaction-search" className="mt-1 min-h-11" placeholder={role === 'CLIENT' ? 'Proprietate sau adresă' : 'Proprietate sau client'} value={filters.query} onChange={event => onFiltersChange({ ...filters, query: event.target.value })} /></div>
      <div className="min-w-0"><Label htmlFor="transaction-status">Dosare</Label><select id="transaction-status" className="mt-1 min-h-11 w-full rounded-md border bg-background px-3 text-sm" value={filters.status} onChange={event => onFiltersChange({ ...filters, status: event.target.value as TransactionFilters['status'] })}><option value="active">În lucru ({activeCount})</option><option value="closed">Închise ({closedCount})</option><option value="all">Toate ({rows.length})</option></select></div>
      <div className="min-w-0"><Label htmlFor="transaction-sort">Ordonează după</Label><select id="transaction-sort" className="mt-1 min-h-11 w-full rounded-md border bg-background px-3 text-sm" value={filters.sort} onChange={event => onFiltersChange({ ...filters, sort: event.target.value as TransactionFilters['sort'] })}><option value="updated">Ultima actualizare</option><option value="priority">Acțiunile mele</option><option value="property">Proprietate, A–Z</option></select></div>
    </div>
    <p role="status" className="text-sm text-muted-foreground">{visible.length} din {rooms.length} dosare</p>
    {visible.length ? <div className="divide-y border-y">
      {visible.map(({ room, process, client }) => <button key={room.id} data-transaction-id={room.id} type="button" className="flex w-full min-w-0 flex-col gap-3 py-5 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between" onClick={() => onOpen(room)}>
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="block text-base font-semibold">{relationOne(room.properties)?.title || room.title}</span>
          {role !== 'CLIENT' && <span className="mt-1 block text-sm text-muted-foreground">Client: {client}</span>}
          <span className="mt-2 block text-sm">{process.title}</span>
          <span className="mt-1 block text-xs tabular-nums text-muted-foreground">Etapă: {STAGE_LABELS[room.stage]}{caseLastActivity(room) ? ` · ultima activitate ${formatTransactionDate(caseLastActivity(room))}` : ''}{documentReadiness(room).total ? ` · documente ${documentReadiness(room).complete}/${documentReadiness(room).total}` : ''}</span>
          <span className="mt-1 block text-xs text-muted-foreground">{process.phase === 'closed' ? 'Închis · doar consultare' : process.actionable ? 'De făcut de tine' : `Se așteaptă: ${process.actor.toLocaleLowerCase('ro')}`}{(unreadByDeal[room.id] ?? 0) > 0 ? ` · ${unreadByDeal[room.id]} ${unreadByDeal[room.id] === 1 ? 'mesaj necitit' : 'mesaje necitite'}` : ''}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-2 text-sm font-medium text-primary">Deschide dosarul <ArrowRight aria-hidden="true" className="h-4 w-4" /></span>
      </button>)}
    </div> : <div className="border-y py-8">
      <h2 className="font-semibold">Nicio tranzacție în această selecție</h2>
      <p className="mt-2 text-sm text-muted-foreground">Schimbă căutarea sau vezi toate dosarele, inclusiv cele închise.</p>
      <Button variant="outline" className="mt-4 min-h-11" onClick={() => onFiltersChange({ ...DEFAULT_TRANSACTION_FILTERS, status: 'all' })}>Vezi toate tranzacțiile</Button>
    </div>}
  </section>
}
