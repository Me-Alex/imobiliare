'use client'

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, ShieldCheck, ShieldOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/auth-context'
import { useAppStore } from '@/store/use-app-store'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  buildHandoffPayload,
  formatHandoffValue,
  handoffFieldLabel,
  isMortgageConsentMissingError,
  mortgageConsentError,
  mortgageHandoffSummary,
  parseMortgageConsentRow,
  HANDOFF_FIELDS,
  MORTGAGE_CONSENT_TEXT,
  MORTGAGE_CONSENT_TEXT_VERSION,
  MORTGAGE_HANDOFF_HONESTY,
  type HandoffFieldKey,
  type HandoffValues,
  type MortgageConsentRecord,
} from '@/lib/mortgage-handoff-consent'

/**
 * Mortgage handoff consent (Phase 115): tick exactly what may be
 * shared, see the values, record explicit consent, revoke anytime,
 * copy the summary to hand over yourself. Nothing is sent and no
 * lender/broker is named, because none is configured.
 */

type LoadState =
  | { state: 'ok'; records: MortgageConsentRecord[] }
  | { state: 'migration-pending' }
  | { state: 'error' }

async function loadRecords(userId: string): Promise<LoadState> {
  const { data, error } = await supabase
    .from('mortgage_handoff_consents')
    .select('id,status,scope,payload,consent_text_version,created_at,revoked_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) return { state: isMortgageConsentMissingError(error) ? 'migration-pending' : 'error' }
  return {
    state: 'ok',
    records: (data ?? []).map(parseMortgageConsentRow).filter((r): r is MortgageConsentRecord => r !== null),
  }
}

const NUMERIC: HandoffFieldKey[] = [
  'propertyPrice', 'downPayment', 'loanTermYears', 'monthlyIncome', 'existingObligations',
]

export function MortgageHandoffConsentPanel() {
  const { user, profile } = useAuth()
  const navigateTo = useAppStore((state) => state.navigateTo)
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<HandoffFieldKey[]>(['name', 'email'])
  const [consentChecked, setConsentChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<Record<string, string>>({})

  const values: HandoffValues = useMemo(() => {
    const num = (key: string) => {
      const raw = draft[key]?.trim()
      if (!raw) return null
      const parsed = Number(raw.replace(/\s/g, '').replace(',', '.'))
      return Number.isFinite(parsed) ? parsed : null
    }
    return {
      name: draft.name ?? profile?.fullName ?? null,
      email: draft.email ?? profile?.email ?? user?.email ?? null,
      phone: draft.phone ?? profile?.phone ?? null,
      propertyPrice: num('propertyPrice'),
      downPayment: num('downPayment'),
      loanTermYears: num('loanTermYears'),
      monthlyIncome: num('monthlyIncome'),
      existingObligations: num('existingObligations'),
      zoneInterest: draft.zoneInterest ?? null,
    }
  }, [draft, profile, user?.email])

  const { payload, scope, missing } = useMemo(
    () => buildHandoffPayload(selected, values),
    [selected, values],
  )

  const query = useQuery({
    queryKey: ['mortgage-handoff-consents', user?.id],
    queryFn: () => loadRecords(user!.id),
    enabled: Boolean(user?.id) && isSupabaseConfigured,
    staleTime: 60 * 1000,
    retry: false,
  })

  const toggle = (key: HandoffFieldKey) =>
    setSelected((current) => current.includes(key) ? current.filter((k) => k !== key) : [...current, key])

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['mortgage-handoff-consents', user?.id] })

  const record = async () => {
    if (!user || busy) return
    const validation = mortgageConsentError({ selected, values, consentChecked })
    if (validation) { setError(validation); return }
    setBusy(true)
    setError('')
    try {
      const { error: insertError } = await supabase.from('mortgage_handoff_consents').insert({
        user_id: user.id,
        status: 'granted',
        scope,
        payload,
        consent_text_version: MORTGAGE_CONSENT_TEXT_VERSION,
      })
      if (insertError) throw insertError
      setConsentChecked(false)
      toast.success('Consimțământ înregistrat. Nimic nu a fost trimis.')
      await refresh()
    } catch (cause) {
      setError(
        isMortgageConsentMissingError(cause)
          ? 'Înregistrarea consimțământului nu este încă activată în baza de date; nimic nu s-a salvat.'
          : 'Consimțământul nu a putut fi înregistrat. Încearcă din nou.',
      )
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id: string) => {
    if (!user || busy) return
    setBusy(true)
    setError('')
    try {
      const { error: updateError } = await supabase
        .from('mortgage_handoff_consents')
        .update({ status: 'revoked', revoked_at: new Date().toISOString() })
        .eq('id', id)
        .eq('user_id', user.id)
      if (updateError) throw updateError
      toast.success('Consimțământ revocat.')
      await refresh()
    } catch {
      setError('Revocarea nu a reușit. Încearcă din nou.')
    } finally {
      setBusy(false)
    }
  }

  const copySummary = (summary: string) =>
    void navigator.clipboard.writeText(summary).then(
      () => toast.success('Rezumat copiat.'),
      () => toast.error('Copierea nu a reușit în acest browser.'),
    )

  const records = query.data?.state === 'ok' ? query.data.records : []

  return (
    <div className="rounded-lg border p-5">
      <h3 className="flex items-center gap-2 text-base font-semibold">
        <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
        Pregătește datele pentru o discuție despre credit
      </h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{MORTGAGE_HANDOFF_HONESTY}</p>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium">Ce date accepți să fie pregătite spre partajare</legend>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {HANDOFF_FIELDS.map((field) => {
            const checked = selected.includes(field.key)
            const numeric = NUMERIC.includes(field.key)
            const value = draft[field.key] ?? (
              field.key === 'name' ? profile?.fullName ?? ''
              : field.key === 'email' ? profile?.email ?? user?.email ?? ''
              : field.key === 'phone' ? profile?.phone ?? ''
              : ''
            )
            return (
              <div key={field.key} className="space-y-1">
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4" checked={checked} onChange={() => toggle(field.key)} />
                  {field.label}
                </label>
                {checked && (
                  <>
                    <Label className="sr-only" htmlFor={`handoff-${field.key}`}>{field.label}</Label>
                    <Input
                      id={`handoff-${field.key}`}
                      className="min-h-11"
                      inputMode={numeric ? 'decimal' : undefined}
                      value={value}
                      onChange={(event) => setDraft((d) => ({ ...d, [field.key]: event.target.value }))}
                      placeholder={numeric ? (field.key === 'loanTermYears' ? 'ani' : 'EUR') : ''}
                    />
                  </>
                )}
              </div>
            )
          })}
        </div>
      </fieldset>

      <div className="mt-4 border-y py-3 text-sm leading-6">
        <p className="font-medium">Exact aceste date ar fi partajate:</p>
        {scope.length ? (
          <ul className="mt-1 list-inside list-disc">
            {scope.map((key) => (
              <li key={key}>{handoffFieldLabel(key)}: {formatHandoffValue(key, payload[key]!)}</li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Nimic încă — bifează și completează cel puțin o categorie.</p>
        )}
        {missing.length > 0 && (
          <p className="mt-1 text-amber-700 dark:text-amber-400">
            Bifate dar necompletate: {missing.map(handoffFieldLabel).join(', ')} — completează-le sau debifează-le.
          </p>
        )}
        <p className="mt-1 text-muted-foreground">Orice nu este bifat nu intră în înregistrare.</p>
      </div>

      <label className="mt-4 flex items-start gap-2 text-sm leading-6">
        <input
          type="checkbox" className="mt-1 size-4 shrink-0"
          checked={consentChecked}
          onChange={(event) => setConsentChecked(event.target.checked)}
        />
        <span>{MORTGAGE_CONSENT_TEXT}</span>
      </label>

      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {query.data?.state === 'migration-pending' && (
        <p className="mt-3 text-sm text-muted-foreground">
          Înregistrarea consimțământului nu este încă activată în baza de date; poți vedea mai sus exact ce ai partaja, dar nimic nu se salvează până atunci.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {user ? (
          <Button type="button" className="min-h-11" disabled={busy} onClick={() => void record()}>
            Înregistrează consimțământul
          </Button>
        ) : (
          <Button type="button" className="min-h-11" onClick={() => navigateTo('login')}>
            Autentifică-te pentru a înregistra consimțământul
          </Button>
        )}
        <Button
          type="button" variant="outline" className="min-h-11 gap-2" disabled={!scope.length}
          onClick={() => copySummary(mortgageHandoffSummary({ scope, payload, status: 'granted' }))}
        >
          <Copy className="size-4" aria-hidden="true" />Copiază rezumatul (îl dai tu cui alegi)
        </Button>
      </div>
      {!user && (
        <p className="mt-2 text-xs text-muted-foreground">
          Fără cont, nimic nu se salvează; rezumatul copiat rămâne doar la tine.
        </p>
      )}

      {records.length > 0 && (
        <div className="mt-6">
          <h4 className="text-sm font-semibold">Consimțămintele tale înregistrate</h4>
          <ul className="mt-2 divide-y border-y">
            {records.map((item) => (
              <li key={item.id} className="py-3 text-sm">
                <p>
                  {item.status === 'revoked' ? 'Revocat' : 'Activ'} ·{' '}
                  {item.createdAt ? new Date(item.createdAt).toLocaleString('ro-RO') : '—'} ·{' '}
                  {item.scope.map(handoffFieldLabel).join(', ')}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button" variant="outline" className="min-h-11 gap-2"
                    onClick={() => copySummary(mortgageHandoffSummary(item))}
                  >
                    <Copy className="size-4" aria-hidden="true" />Copiază rezumatul
                  </Button>
                  {item.status === 'granted' && (
                    <Button type="button" variant="outline" className="min-h-11 gap-2" disabled={busy} onClick={() => void revoke(item.id)}>
                      <ShieldOff className="size-4" aria-hidden="true" />Revocă
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
