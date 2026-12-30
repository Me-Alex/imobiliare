'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarArrowDown, Copy, Download, Loader2, NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { PageSurface } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase'
import type { UserProperty } from '@/lib/types'
import { bucharestToday } from '@/lib/viewing-day-planner'
import {
  RENT_DUE_SOON_DAYS,
  RENT_LEDGER_CURRENCIES,
  RENT_LEDGER_HONESTY,
  RENT_LEDGER_KINDS,
  RENT_LEDGER_KIND_LABELS,
  RENT_STATUS_LABELS,
  buildRentDueIcs,
  buildRentLedgerCsv,
  filterRentLedgerYear,
  isRentLedgerMissingError,
  normalizeRentLedgerRow,
  rentDueList,
  rentLedgerYears,
  rentOutstanding,
  rentReminderText,
  rentStatus,
  summarizeRentLedger,
  validateRentLedgerDraft,
  type RentLedgerCurrency,
  type RentLedgerDraft,
  type RentLedgerEntry,
  type RentLedgerKind,
  type RentLedgerRow,
} from '@/lib/rent-ledger'

/**
 * Landlord rent ledger (Phase 45): manual entries, an on-open due list,
 * a landlord-imported .ics copy, copyable reminder text and CSV export.
 * No payment processing, no scheduler, nothing sent by HQS — the panel
 * says so where the landlord reads it. Pre-migration it shows the
 * not-activated state and offers no fake local save.
 */

const SELECT_CLASS = 'mt-1.5 h-11 w-full rounded-md border bg-background px-3 text-base'
const LEDGER_SELECT =
  'id,property_id,property_label,tenant_label,kind,amount,currency,entry_date,'
  + 'period_month,received_amount,received_date,note,created_at,updated_at'
const MAX_ENTRIES = 1000

type LoadState = 'loading' | 'ready' | 'unavailable' | 'error'

export interface RentLedgerPanelProps {
  userId: string
  properties: UserProperty[]
}

function emptyDraft(today: string): RentLedgerDraft {
  return {
    propertyId: null,
    propertyLabel: '',
    tenantLabel: '',
    kind: 'rent',
    amount: null,
    currency: 'EUR',
    entryDate: today,
    periodMonth: today.slice(0, 7),
    receivedAmount: null,
    receivedDate: '',
    note: '',
  }
}

function draftFromEntry(entry: RentLedgerEntry): RentLedgerDraft {
  return {
    propertyId: entry.propertyId,
    propertyLabel: entry.propertyLabel,
    tenantLabel: entry.tenantLabel ?? '',
    kind: entry.kind,
    amount: entry.amount,
    currency: entry.currency,
    entryDate: entry.entryDate,
    periodMonth: entry.periodMonth ?? '',
    receivedAmount: entry.receivedAmount,
    receivedDate: entry.receivedDate ?? '',
    note: entry.note ?? '',
  }
}

function draftPayload(userId: string, draft: RentLedgerDraft) {
  const isRent = draft.kind === 'rent'
  return {
    owner_id: userId,
    property_id: draft.propertyId,
    property_label: draft.propertyLabel.trim(),
    tenant_label: draft.tenantLabel.trim() || null,
    kind: draft.kind,
    amount: draft.amount,
    currency: draft.currency,
    entry_date: draft.entryDate,
    period_month: isRent && draft.periodMonth ? draft.periodMonth : null,
    received_amount: isRent ? draft.receivedAmount : null,
    received_date: isRent && draft.receivedDate ? draft.receivedDate : null,
    note: draft.note.trim() || null,
    updated_at: new Date().toISOString(),
  }
}

function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function formatAmount(amount: number, currency: string): string {
  return `${amount.toLocaleString('ro-RO', { maximumFractionDigits: 2 })} ${currency}`
}

export function RentLedgerPanel({ userId, properties }: RentLedgerPanelProps) {
  const today = useMemo(() => bucharestToday(), [])
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [entries, setEntries] = useState<RentLedgerEntry[]>([])
  const [droppedRows, setDroppedRows] = useState(0)
  const [year, setYear] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<RentLedgerDraft>(() => emptyDraft(bucharestToday()))
  const [formErrors, setFormErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const fetchEntries = useCallback(async (): Promise<{
    state: LoadState
    entries: RentLedgerEntry[]
    dropped: number
  }> => {
    const { data, error } = await supabase
      .from('rent_ledger_entries')
      .select(LEDGER_SELECT)
      .eq('owner_id', userId)
      .order('entry_date', { ascending: false })
      .limit(MAX_ENTRIES)
    if (error) {
      return {
        state: isRentLedgerMissingError(error) ? 'unavailable' : 'error',
        entries: [],
        dropped: 0,
      }
    }
    const rows = (data ?? []) as unknown as RentLedgerRow[]
    const normalized = rows
      .map(normalizeRentLedgerRow)
      .filter((entry): entry is RentLedgerEntry => entry !== null)
    return { state: 'ready', entries: normalized, dropped: rows.length - normalized.length }
  }, [userId])

  const applyResult = useCallback((result: Awaited<ReturnType<typeof fetchEntries>>) => {
    setEntries(result.entries)
    setDroppedRows(result.dropped)
    setLoadState(result.state)
  }, [])

  const load = useCallback(async () => {
    setLoadState('loading')
    applyResult(await fetchEntries())
  }, [applyResult, fetchEntries])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const result = await fetchEntries()
      if (!cancelled) applyResult(result)
    })()
    return () => { cancelled = true }
  }, [applyResult, fetchEntries])

  const years = useMemo(() => rentLedgerYears(entries), [entries])
  const visible = useMemo(() => filterRentLedgerYear(entries, year), [entries, year])
  const summaries = useMemo(() => summarizeRentLedger(visible), [visible])
  const due = useMemo(() => rentDueList(entries, today), [entries, today])
  const ics = useMemo(() => buildRentDueIcs(entries, today), [entries, today])

  const rentalProperties = useMemo(
    () => [...properties].sort((a, b) => {
      const rank = (property: UserProperty) => (property.transaction === 'INCHIRIERE' ? 0 : 1)
      return rank(a) - rank(b) || String(a.title).localeCompare(String(b.title), 'ro-RO')
    }),
    [properties],
  )

  const pickProperty = (propertyId: string) => {
    if (!propertyId) {
      setDraft((current) => ({ ...current, propertyId: null }))
      return
    }
    const property = properties.find((item) => item.id === propertyId)
    if (!property) return
    setDraft((current) => ({
      ...current,
      propertyId: property.id,
      propertyLabel: String(property.title),
      // Prefill from the listing only as an editable starting point;
      // the recorded figure is whatever the landlord saves.
      amount: current.amount ?? (Number(property.price) > 0 ? Number(property.price) : null),
      currency: (RENT_LEDGER_CURRENCIES as readonly string[]).includes(String(property.currency))
        ? (property.currency as RentLedgerCurrency)
        : current.currency,
    }))
  }

  const openNew = () => {
    setEditingId(null)
    setDraft(emptyDraft(today))
    setFormErrors([])
    setFormOpen(true)
  }

  const openEdit = (entry: RentLedgerEntry) => {
    setEditingId(entry.id)
    setDraft(draftFromEntry(entry))
    setFormErrors([])
    setFormOpen(true)
  }

  const save = async () => {
    const errors = validateRentLedgerDraft(draft)
    setFormErrors(errors)
    if (errors.length > 0) return
    setSaving(true)
    const payload = draftPayload(userId, draft)
    const { error } = editingId
      ? await supabase.from('rent_ledger_entries').update(payload).eq('id', editingId).eq('owner_id', userId)
      : await supabase.from('rent_ledger_entries').insert([payload])
    setSaving(false)
    if (error) {
      toast.error('Înregistrarea nu a putut fi salvată', { description: error.message })
      return
    }
    toast.success(editingId ? 'Înregistrare actualizată' : 'Înregistrare adăugată manual')
    setFormOpen(false)
    setEditingId(null)
    await load()
  }

  const markReceived = async (entry: RentLedgerEntry) => {
    setBusyId(entry.id)
    const { error } = await supabase
      .from('rent_ledger_entries')
      .update({
        received_amount: entry.amount,
        received_date: today,
        updated_at: new Date().toISOString(),
      })
      .eq('id', entry.id)
      .eq('owner_id', userId)
    setBusyId(null)
    if (error) {
      toast.error('Nu am putut nota încasarea', { description: error.message })
      return
    }
    toast.success('Notat ca primit integral', {
      description: 'Este o înregistrare manuală, nu o confirmare de plată.',
    })
    await load()
  }

  const remove = async (entry: RentLedgerEntry) => {
    setBusyId(entry.id)
    const { error } = await supabase
      .from('rent_ledger_entries')
      .delete()
      .eq('id', entry.id)
      .eq('owner_id', userId)
    setBusyId(null)
    setConfirmDeleteId(null)
    if (error) {
      toast.error('Înregistrarea nu a putut fi ștearsă', { description: error.message })
      return
    }
    toast.success('Înregistrare ștearsă')
    await load()
  }

  const copyReminder = async (entry: RentLedgerEntry) => {
    try {
      await navigator.clipboard.writeText(rentReminderText(entry))
      toast.success('Text de reamintire copiat', {
        description: 'Îl trimiți tu, pe canalul pe care îl folosești deja. HQS nu trimite nimic.',
      })
    } catch {
      toast.error('Copierea nu a reușit în acest browser')
    }
  }

  return (
    <PageSurface className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <NotebookPen className="h-5 w-5 text-primary" /> Registru chirii (manual)
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">{RENT_LEDGER_HONESTY}</p>
        </div>
        {loadState === 'ready' && (
          <Button size="sm" className="gap-1.5" onClick={openNew}>
            <Plus className="h-3.5 w-3.5" /> Adaugă înregistrare
          </Button>
        )}
      </div>

      {loadState === 'loading' && (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Se încarcă registrul…
        </p>
      )}
      {loadState === 'unavailable' && (
        <p className="mt-4 rounded-md border border-dashed p-4 text-sm leading-6 text-muted-foreground">
          Registrul de chirii nu este încă activat pe server (migrarea lui nu a fost aplicată).
          Nu salvăm nimic local între timp, ca să nu pară înregistrat ce nu este.
        </p>
      )}
      {loadState === 'error' && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">Registrul nu a putut fi încărcat.</p>
          <Button size="sm" variant="outline" onClick={() => void load()}>Reîncearcă</Button>
        </div>
      )}

      {loadState === 'ready' && (
        <>
          {droppedRows > 0 && (
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              {droppedRows} {droppedRows === 1 ? 'înregistrare nu a putut fi citită' : 'înregistrări nu au putut fi citite'} și
              nu sunt incluse în liste sau totaluri.
            </p>
          )}
          {entries.length >= MAX_ENTRIES && (
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              Se afișează cele mai recente {MAX_ENTRIES} înregistrări; totalurile acoperă doar acestea.
            </p>
          )}

          {due.length > 0 && (
            <section aria-label="Scadențe de urmărit" className="mt-5 rounded-md border p-4">
              <h3 className="text-sm font-semibold">
                Scadențe de urmărit (calculate acum, la deschiderea paginii)
              </h3>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                Chirii cu scadența trecută sau în următoarele {RENT_DUE_SOON_DAYS} zile, fără încasare
                notată integral. Dacă ai primit banii dar nu ai notat, lista va arăta în continuare
                scadența — registrul știe doar ce ai înregistrat.
              </p>
              <ul className="mt-3 space-y-2">
                {due.map(({ entry, status, outstanding }) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>
                      <span className="font-medium">{entry.propertyLabel}</span>
                      {entry.tenantLabel && <> · {entry.tenantLabel}</>} — {formatAmount(outstanding, entry.currency)}
                      {' '}· scadență {entry.entryDate} · {RENT_STATUS_LABELS[status]}
                    </span>
                    <span className="flex gap-2">
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => void copyReminder(entry)}>
                        <Copy className="h-3.5 w-3.5" /> Copiază reamintirea
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyId === entry.id}
                        onClick={() => void markReceived(entry)}
                      >
                        Notează primit integral
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Label htmlFor="rent-ledger-year" className="text-sm">Perioadă</Label>
            <select
              id="rent-ledger-year"
              className="h-10 rounded-md border bg-background px-3 text-sm"
              value={year ?? ''}
              onChange={(event) => setYear(event.target.value || null)}
            >
              <option value="">Toate înregistrările</option>
              {years.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={visible.length === 0}
              onClick={() => downloadFile(
                `hqs-registru-chirii-${year ?? 'toate'}-${today}.csv`,
                buildRentLedgerCsv(visible, today),
                'text/csv;charset=utf-8',
              )}
            >
              <Download className="h-3.5 w-3.5" /> Export CSV ({visible.length})
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={ics.included === 0}
              onClick={() => downloadFile(
                `hqs-scadente-chirie-${today}.ics`,
                ics.ics,
                'text/calendar;charset=utf-8',
              )}
            >
              <CalendarArrowDown className="h-3.5 w-3.5" /> Scadențe .ics ({ics.included})
            </Button>
            <p className="w-full text-xs leading-5 text-muted-foreground">
              Exportul CSV conține exact înregistrările afișate mai jos ({year ? `anul ${year}` : 'toate'}),
              marcate ca înregistrări manuale. Fișierul .ics conține scadențele de azi înainte, fără
              încasare notată integral{ics.excludedPast > 0 && <> ({ics.excludedPast} cu scadența deja trecută nu sunt incluse)</>};
              îl imporți tu în calendar, iar modificările ulterioare de aici nu actualizează copia importată.
            </p>
          </div>

          {summaries.length > 0 && (
            <section aria-label="Totaluri din înregistrările manuale" className="mt-4 grid gap-4 sm:grid-cols-2">
              {summaries.map((summary) => (
                <div key={summary.currency} className="rounded-md border p-4 text-sm">
                  <p className="font-semibold">Totaluri {summary.currency} ({summary.entryCount} înregistrări)</p>
                  <dl className="mt-2 space-y-1 text-muted-foreground">
                    <div className="flex justify-between"><dt>Chirie de încasat notată</dt><dd className="tabular-nums text-foreground">{formatAmount(summary.rentDue, summary.currency)}</dd></div>
                    <div className="flex justify-between"><dt>Notat ca primit</dt><dd className="tabular-nums text-foreground">{formatAmount(summary.rentReceived, summary.currency)}</dd></div>
                    <div className="flex justify-between"><dt>Rămas de încasat din înregistrări</dt><dd className="tabular-nums text-foreground">{formatAmount(summary.rentOutstanding, summary.currency)}</dd></div>
                    <div className="flex justify-between"><dt>Cheltuieli notate</dt><dd className="tabular-nums text-foreground">{formatAmount(summary.expenses, summary.currency)}</dd></div>
                    <div className="flex justify-between"><dt>Alte venituri notate</dt><dd className="tabular-nums text-foreground">{formatAmount(summary.otherIncome, summary.currency)}</dd></div>
                    <div className="flex justify-between"><dt>Garanții deținute din înregistrări</dt><dd className="tabular-nums text-foreground">{formatAmount(summary.depositsHeld, summary.currency)}</dd></div>
                  </dl>
                  <p className="mt-2 text-xs leading-5">
                    Cifre de evidență din înregistrările tale manuale, nu o situație verificată sau un
                    document fiscal. EUR și RON nu se adună între ele.
                  </p>
                </div>
              ))}
            </section>
          )}

          {formOpen && (
            <form
              className="mt-5 rounded-md border p-4"
              onSubmit={(event) => { event.preventDefault(); void save() }}
            >
              <h3 className="text-sm font-semibold">
                {editingId ? 'Editează înregistrarea manuală' : 'Înregistrare manuală nouă'}
              </h3>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="rent-ledger-property">Proprietate din anunțurile tale (opțional)</Label>
                  <select
                    id="rent-ledger-property"
                    className={SELECT_CLASS}
                    value={draft.propertyId ?? ''}
                    onChange={(event) => pickProperty(event.target.value)}
                  >
                    <option value="">Fără legătură cu un anunț</option>
                    {rentalProperties.map((property) => (
                      <option key={property.id} value={property.id}>
                        {String(property.title)}{property.transaction === 'INCHIRIERE' ? ' (închiriere)' : ''}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    Alegerea completează numele și, dacă suma e goală, prețul din anunț ca punct de
                    plecare editabil — înregistrat rămâne ce salvezi tu.
                  </p>
                </div>
                <div>
                  <Label htmlFor="rent-ledger-label">Nume proprietate *</Label>
                  <Input
                    id="rent-ledger-label"
                    className="mt-1.5"
                    value={draft.propertyLabel}
                    maxLength={160}
                    onChange={(event) => setDraft({ ...draft, propertyLabel: event.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="rent-ledger-kind">Tip înregistrare</Label>
                  <select
                    id="rent-ledger-kind"
                    className={SELECT_CLASS}
                    value={draft.kind}
                    onChange={(event) => setDraft({ ...draft, kind: event.target.value as RentLedgerKind })}
                  >
                    {RENT_LEDGER_KINDS.map((kind) => (
                      <option key={kind} value={kind}>{RENT_LEDGER_KIND_LABELS[kind]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="rent-ledger-tenant">Etichetă chiriaș (opțional, doar pentru tine)</Label>
                  <Input
                    id="rent-ledger-tenant"
                    className="mt-1.5"
                    value={draft.tenantLabel}
                    maxLength={120}
                    onChange={(event) => setDraft({ ...draft, tenantLabel: event.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="rent-ledger-amount">
                    {draft.kind === 'rent' ? 'Sumă de încasat *' : 'Sumă *'}
                  </Label>
                  <div className="mt-1.5 flex gap-2">
                    <Input
                      id="rent-ledger-amount"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={draft.amount ?? ''}
                      onChange={(event) => setDraft({
                        ...draft,
                        amount: event.target.value === '' ? null : Number(event.target.value),
                      })}
                    />
                    <select
                      aria-label="Monedă"
                      className="h-11 rounded-md border bg-background px-3 text-base"
                      value={draft.currency}
                      onChange={(event) => setDraft({ ...draft, currency: event.target.value as RentLedgerCurrency })}
                    >
                      {RENT_LEDGER_CURRENCIES.map((currency) => (
                        <option key={currency} value={currency}>{currency}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="rent-ledger-date">
                    {draft.kind === 'rent' ? 'Data scadenței *' : 'Data *'}
                  </Label>
                  <Input
                    id="rent-ledger-date"
                    type="date"
                    className="mt-1.5"
                    value={draft.entryDate}
                    onChange={(event) => setDraft({ ...draft, entryDate: event.target.value })}
                  />
                </div>
                {draft.kind === 'rent' && (
                  <>
                    <div>
                      <Label htmlFor="rent-ledger-period">Luna acoperită (opțional)</Label>
                      <Input
                        id="rent-ledger-period"
                        type="month"
                        className="mt-1.5"
                        value={draft.periodMonth}
                        onChange={(event) => setDraft({ ...draft, periodMonth: event.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="rent-ledger-received">Sumă notată ca primită (opțional)</Label>
                      <Input
                        id="rent-ledger-received"
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        className="mt-1.5"
                        value={draft.receivedAmount ?? ''}
                        onChange={(event) => setDraft({
                          ...draft,
                          receivedAmount: event.target.value === '' ? null : Number(event.target.value),
                        })}
                      />
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        Notezi tu ce ai primit; HQS nu verifică încasarea.
                      </p>
                    </div>
                    <div>
                      <Label htmlFor="rent-ledger-received-date">Data primirii notate</Label>
                      <Input
                        id="rent-ledger-received-date"
                        type="date"
                        className="mt-1.5"
                        value={draft.receivedDate}
                        onChange={(event) => setDraft({ ...draft, receivedDate: event.target.value })}
                      />
                    </div>
                  </>
                )}
                <div className="sm:col-span-2">
                  <Label htmlFor="rent-ledger-note">Notă (opțional, doar pentru tine)</Label>
                  <Input
                    id="rent-ledger-note"
                    className="mt-1.5"
                    value={draft.note}
                    maxLength={500}
                    onChange={(event) => setDraft({ ...draft, note: event.target.value })}
                  />
                </div>
              </div>
              {formErrors.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-destructive" role="alert">
                  {formErrors.map((error) => <li key={error}>{error}</li>)}
                </ul>
              )}
              <div className="mt-4 flex gap-2">
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {editingId ? 'Salvează modificarea' : 'Adaugă înregistrarea'}
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => setFormOpen(false)}>
                  Renunță
                </Button>
              </div>
            </form>
          )}

          {visible.length === 0 ? (
            <p className="mt-5 text-sm leading-6 text-muted-foreground">
              {entries.length === 0
                ? 'Nicio înregistrare încă. Adaugă prima chirie de încasat, o garanție sau o cheltuială — le notezi tu, pe măsură ce se întâmplă.'
                : 'Nicio înregistrare în perioada aleasă.'}
            </p>
          ) : (
            <ul className="mt-5 divide-y">
              {visible.map((entry) => {
                const status = rentStatus(entry, today)
                return (
                  <li key={entry.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {entry.propertyLabel}
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          {RENT_LEDGER_KIND_LABELS[entry.kind]} · înregistrare manuală
                        </span>
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        {entry.entryDate}
                        {entry.periodMonth && <> · perioada {entry.periodMonth}</>}
                        {entry.tenantLabel && <> · {entry.tenantLabel}</>}
                        {' '}· {formatAmount(entry.amount, entry.currency)}
                        {entry.kind === 'rent' && (
                          <>
                            {' '}· notat ca primit {formatAmount(entry.receivedAmount ?? 0, entry.currency)}
                            {entry.receivedDate && <> la {entry.receivedDate}</>}
                            {' '}· rămas {formatAmount(rentOutstanding(entry), entry.currency)}
                          </>
                        )}
                      </p>
                      {status && <p className="mt-0.5 text-xs text-muted-foreground">{RENT_STATUS_LABELS[status]}</p>}
                      {entry.note && <p className="mt-0.5 text-xs text-muted-foreground">{entry.note}</p>}
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-1">
                      {entry.kind === 'rent' && status !== 'settled' && (
                        <Button size="sm" variant="ghost" disabled={busyId === entry.id} onClick={() => void markReceived(entry)}>
                          Notează primit integral
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => openEdit(entry)}>
                        <Pencil className="h-3.5 w-3.5" /> Editează
                      </Button>
                      {confirmDeleteId === entry.id ? (
                        <>
                          <Button size="sm" variant="destructive" disabled={busyId === entry.id} onClick={() => void remove(entry)}>
                            Confirmă ștergerea
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteId(null)}>Păstrează</Button>
                        </>
                      ) : (
                        <Button size="sm" variant="ghost" className="gap-1.5 text-muted-foreground" onClick={() => setConfirmDeleteId(entry.id)}>
                          <Trash2 className="h-3.5 w-3.5" /> Șterge
                        </Button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </PageSurface>
  )
}
