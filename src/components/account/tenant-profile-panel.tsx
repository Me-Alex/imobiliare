'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy, Link2, Loader2, ShieldCheck, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { supabase } from '@/lib/supabase'
import {
  BASIC_SHARE_FIELDS,
  BUDGET_CURRENCIES,
  EMPLOYMENT_LABELS,
  EMPLOYMENT_STATUSES,
  INCOME_BAND_LABELS,
  INCOME_BANDS,
  SHAREABLE_FIELDS,
  SHAREABLE_FIELD_LABELS,
  TENANT_INTRO_MAX,
  TENANT_OCCUPATION_MAX,
  TENANT_REFERENCES_MAX,
  buildSharedTenantView,
  emptyTenantProfile,
  generateTenantShareToken,
  hashTenantShareToken,
  isTenantProfileMissingError,
  normalizeTenantProfile,
  normalizeZones,
  shareExpiryFromDays,
  tenantProfileCompleteness,
  tenantSharePath,
  tenantShareState,
  validateTenantProfile,
  type EmploymentStatus,
  type IncomeBand,
  type ShareableField,
  type TenantProfile,
  type TenantProfileRow,
} from '@/lib/tenant-profile'

/**
 * Tenant profile editor + opt-in sharing (Phase 44). Private by
 * default; the share section is separate from saving the profile, and
 * generating a link first saves the current draft so the recipient
 * sees exactly what the preview showed. Pre-migration the panel says
 * the feature is not activated and offers no fake save.
 */

const SELECT_CLASS = 'mt-2 h-11 w-full rounded-md border bg-background px-3 text-base'
const TENANT_SELECT =
  'intro,household_size,has_pets,smoking,employment_status,occupation,' +
  'income_band,monthly_budget_max,budget_currency,move_in_date,' +
  'lease_term_months,preferred_zones,references_note,share_enabled,' +
  'shared_fields,share_expires_at,share_token_hash,updated_at'

type LoadState = 'loading' | 'ready' | 'unavailable' | 'error'
type ExpiryChoice = 'keep' | '7' | '30' | '90' | 'none'

export interface TenantProfilePanelProps {
  userId: string
  contactName: string
  contactEmail: string
  contactPhone: string
}

function profilePayload(profile: TenantProfile) {
  return {
    intro: profile.intro.trim() || null,
    household_size: profile.householdSize,
    has_pets: profile.hasPets,
    smoking: profile.smoking,
    employment_status: profile.employmentStatus,
    occupation: profile.occupation.trim() || null,
    income_band: profile.incomeBand,
    monthly_budget_max: profile.monthlyBudgetMax,
    budget_currency: profile.budgetCurrency,
    move_in_date: profile.moveInDate || null,
    lease_term_months: profile.leaseTermMonths,
    preferred_zones: normalizeZones(profile.preferredZones),
    references_note: profile.referencesNote.trim() || null,
    updated_at: new Date().toISOString(),
  }
}

export function TenantProfilePanel({
  userId,
  contactName,
  contactEmail,
  contactPhone,
}: TenantProfilePanelProps) {
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [draft, setDraft] = useState<TenantProfile>(emptyTenantProfile)
  const [zonesText, setZonesText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [shareLink, setShareLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [expiryChoice, setExpiryChoice] = useState<ExpiryChoice>('30')
  const busyRef = useRef(false)

  const applyRow = useCallback((row: TenantProfileRow | null) => {
    const profile = row ? normalizeTenantProfile(row) : emptyTenantProfile()
    setDraft(profile)
    setZonesText(profile.preferredZones.join(', '))
    setExpiryChoice(profile.shareExpiresAt ? 'keep' : profile.hasShareToken ? 'none' : '30')
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { data, error: loadError } = await supabase
        .from('tenant_profiles')
        .select(TENANT_SELECT)
        .eq('user_id', userId)
        .maybeSingle()
      if (cancelled) return
      if (loadError) {
        setLoadState(isTenantProfileMissingError(loadError) ? 'unavailable' : 'error')
        return
      }
      applyRow(data as TenantProfileRow | null)
      setLoadState('ready')
    })()
    return () => {
      cancelled = true
    }
  }, [applyRow, userId])

  const currentDraft = useCallback((): TenantProfile => ({
    ...draft,
    preferredZones: normalizeZones(zonesText),
  }), [draft, zonesText])

  const run = async (action: () => Promise<string>) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      setMessage(await action())
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Operațiunea nu a reușit. Încearcă din nou.',
      )
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const upsert = async (extra: Record<string, unknown>) => {
    const profile = currentDraft()
    const errors = validateTenantProfile(profile)
    const firstError = Object.values(errors)[0]
    if (firstError) throw new Error(firstError)
    const { data, error: saveError } = await supabase
      .from('tenant_profiles')
      .upsert(
        { user_id: userId, ...profilePayload(profile), ...extra },
        { onConflict: 'user_id' },
      )
      .select(TENANT_SELECT)
      .single()
    if (saveError) {
      throw new Error(
        isTenantProfileMissingError(saveError)
          ? 'Profilul de chiriaș nu este încă activat pe această instalare (migrarea nu a fost aplicată). Nimic nu a fost salvat sau partajat.'
          : 'Salvarea nu a reușit. Datele tale sunt încă aici; încearcă din nou.',
      )
    }
    applyRow(data as TenantProfileRow)
  }

  const saveProfile = () =>
    run(async () => {
      await upsert({})
      return 'Profilul de chiriaș a fost salvat. Rămâne privat până activezi partajarea.'
    })

  const chosenExpiry = (profile: TenantProfile): string | null =>
    expiryChoice === 'keep'
      ? profile.shareExpiresAt
      : shareExpiryFromDays(expiryChoice === 'none' ? null : Number(expiryChoice))

  const generateLink = () =>
    run(async () => {
      const profile = currentDraft()
      if (profile.sharedFields.length === 0) {
        throw new Error('Bifează cel puțin un câmp înainte de a genera linkul.')
      }
      const token = generateTenantShareToken()
      await upsert({
        share_enabled: true,
        shared_fields: profile.sharedFields,
        share_token_hash: await hashTenantShareToken(token),
        share_expires_at: chosenExpiry(profile),
      })
      setShareLink(`${window.location.origin}${tenantSharePath(token)}`)
      setCopied(false)
      return 'Linkul a fost generat. Copiază-l acum: din motive de securitate nu îl mai putem afișa ulterior.'
    })

  const saveSharing = () =>
    run(async () => {
      const profile = currentDraft()
      if (profile.sharedFields.length === 0) {
        throw new Error('Bifează cel puțin un câmp sau dezactivează partajarea.')
      }
      await upsert({
        share_enabled: true,
        shared_fields: profile.sharedFields,
        share_expires_at: chosenExpiry(profile),
      })
      return 'Setările de partajare au fost salvate. Linkul existent arată acum câmpurile bifate.'
    })

  const disableSharing = () =>
    run(async () => {
      await upsert({ share_enabled: false })
      setShareLink('')
      return 'Partajarea a fost dezactivată. Linkul nu mai arată nimic.'
    })

  const deleteProfile = () =>
    run(async () => {
      const { error: deleteError } = await supabase
        .from('tenant_profiles')
        .delete()
        .eq('user_id', userId)
      if (deleteError) throw new Error('Ștergerea nu a reușit. Încearcă din nou.')
      applyRow(null)
      setShareLink('')
      setConfirmDelete(false)
      return 'Profilul de chiriaș a fost șters, inclusiv linkul de partajare.'
    })

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareLink)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  if (loadState === 'loading') {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Încărcăm profilul de chiriaș…
      </p>
    )
  }
  if (loadState === 'unavailable') {
    return (
      <div>
        <h2 className="text-xl font-semibold">Profil de chiriaș</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Profilul de chiriaș nu este încă activat pe această instalare
          (migrarea bazei de date nu a fost aplicată). Nu salvăm nimic
          local în locul lui și nimic nu este partajat.
        </p>
      </div>
    )
  }
  if (loadState === 'error') {
    return (
      <p role="alert" className="text-sm text-destructive">
        Profilul de chiriaș nu a putut fi încărcat. Reîncarcă pagina pentru a încerca din nou.
      </p>
    )
  }

  const profile = currentDraft()
  const completeness = tenantProfileCompleteness(profile)
  const shareState = tenantShareState(profile)
  const preview = buildSharedTenantView(profile, {
    name: contactName,
    email: contactEmail,
    phone: contactPhone,
  })
  const set = (patch: Partial<TenantProfile>) =>
    setDraft((current) => ({ ...current, ...patch }))
  const toggleField = (field: ShareableField, checked: boolean) =>
    set({
      sharedFields: checked
        ? [...draft.sharedFields, field]
        : draft.sharedFields.filter((item) => item !== field),
    })
  const boolSelect = (
    id: string,
    label: string,
    value: boolean | null,
    onChange: (value: boolean | null) => void,
    yes: string,
    no: string,
  ) => (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        className={SELECT_CLASS}
        value={value === null ? '' : value ? 'yes' : 'no'}
        onChange={(event) =>
          onChange(event.target.value === '' ? null : event.target.value === 'yes')
        }
      >
        <option value="">Nu precizez</option>
        <option value="yes">{yes}</option>
        <option value="no">{no}</option>
      </select>
    </div>
  )

  return (
    // Inside the profile <form>: Enter in a tenant field must not
    // submit the personal-data form.
    <div
      onKeyDown={(event) => {
        if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') {
          event.preventDefault()
        }
      }}
    >
      <h2 className="text-xl font-semibold">Profil de chiriaș</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Un rezumat pentru proprietari și agenți, completat de tine. Datele
        sunt declarate de tine și <strong>nu sunt verificate</strong> de
        HQS — nu există insignă de verificare, scor sau clasament.
        Profilul este privat implicit.
      </p>
      <p className="mt-2 text-sm text-muted-foreground" role="status">
        Completat: {completeness.filled} din {completeness.total} câmpuri de bază.
      </p>

      <fieldset disabled={busy} className="mt-6 grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="tenant-intro">Prezentare (opțional)</Label>
          <Textarea
            id="tenant-intro"
            className="mt-2"
            rows={4}
            maxLength={TENANT_INTRO_MAX}
            value={draft.intro}
            onChange={(event) => set({ intro: event.target.value })}
            placeholder="Cine ești, ce cauți și ce contează pentru tine într-o locuință."
          />
          <p className="mt-1 text-right text-xs tabular-nums text-muted-foreground">
            {draft.intro.length} / {TENANT_INTRO_MAX}
          </p>
        </div>
        <div>
          <Label htmlFor="tenant-household">Persoane în gospodărie</Label>
          <Input
            id="tenant-household"
            className="mt-2 min-h-11"
            type="number"
            min={1}
            max={20}
            value={draft.householdSize ?? ''}
            onChange={(event) =>
              set({ householdSize: event.target.value ? Number(event.target.value) : null })
            }
          />
        </div>
        <div>
          <Label htmlFor="tenant-employment">Situație profesională</Label>
          <select
            id="tenant-employment"
            className={SELECT_CLASS}
            value={draft.employmentStatus ?? ''}
            onChange={(event) =>
              set({
                employmentStatus: (event.target.value || null) as EmploymentStatus | null,
              })
            }
          >
            <option value="">Nu precizez</option>
            {EMPLOYMENT_STATUSES.map((status) => (
              <option key={status} value={status}>{EMPLOYMENT_LABELS[status]}</option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="tenant-occupation">Ocupație (opțional)</Label>
          <Input
            id="tenant-occupation"
            className="mt-2 min-h-11"
            maxLength={TENANT_OCCUPATION_MAX}
            value={draft.occupation}
            onChange={(event) => set({ occupation: event.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="tenant-income">Venit lunar net declarat (interval)</Label>
          <select
            id="tenant-income"
            className={SELECT_CLASS}
            value={draft.incomeBand ?? ''}
            onChange={(event) =>
              set({ incomeBand: (event.target.value || null) as IncomeBand | null })
            }
          >
            <option value="">Nu precizez</option>
            {INCOME_BANDS.map((band) => (
              <option key={band} value={band}>{INCOME_BAND_LABELS[band]}</option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="tenant-budget">Buget lunar maxim</Label>
          <div className="mt-2 flex gap-2">
            <Input
              id="tenant-budget"
              className="min-h-11"
              type="number"
              min={1}
              max={100000}
              value={draft.monthlyBudgetMax ?? ''}
              onChange={(event) =>
                set({
                  monthlyBudgetMax: event.target.value ? Number(event.target.value) : null,
                })
              }
            />
            <select
              aria-label="Moneda bugetului"
              className="h-11 rounded-md border bg-background px-3 text-base"
              value={draft.budgetCurrency}
              onChange={(event) =>
                set({ budgetCurrency: event.target.value as TenantProfile['budgetCurrency'] })
              }
            >
              {BUDGET_CURRENCIES.map((currency) => (
                <option key={currency} value={currency}>{currency}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <Label htmlFor="tenant-move-in">Data dorită de mutare</Label>
          <Input
            id="tenant-move-in"
            className="mt-2 min-h-11"
            type="date"
            value={draft.moveInDate}
            onChange={(event) => set({ moveInDate: event.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="tenant-lease">Durata dorită a contractului (luni)</Label>
          <Input
            id="tenant-lease"
            className="mt-2 min-h-11"
            type="number"
            min={1}
            max={120}
            value={draft.leaseTermMonths ?? ''}
            onChange={(event) =>
              set({ leaseTermMonths: event.target.value ? Number(event.target.value) : null })
            }
          />
        </div>
        {boolSelect('tenant-pets', 'Animale de companie', draft.hasPets,
          (value) => set({ hasPets: value }), 'Am animale de companie', 'Fără animale')}
        {boolSelect('tenant-smoking', 'Fumător', draft.smoking,
          (value) => set({ smoking: value }), 'Fumător', 'Nefumător')}
        <div className="sm:col-span-2">
          <Label htmlFor="tenant-zones">Zone preferate (separate prin virgulă, max. 10)</Label>
          <Input
            id="tenant-zones"
            className="mt-2 min-h-11"
            value={zonesText}
            onChange={(event) => setZonesText(event.target.value)}
            placeholder="Cotroceni, Drumul Taberei"
          />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="tenant-references">Referințe (opțional)</Label>
          <Textarea
            id="tenant-references"
            className="mt-2"
            rows={2}
            maxLength={TENANT_REFERENCES_MAX}
            value={draft.referencesNote}
            onChange={(event) => set({ referencesNote: event.target.value })}
            placeholder="Ex.: referință de la proprietarul anterior, disponibilă la cerere. Nu scrie aici datele de contact ale altor persoane."
          />
        </div>
      </fieldset>

      <div className="mt-5">
        <Button type="button" disabled={busy} onClick={() => void saveProfile()} className="min-h-11">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          Salvează profilul (rămâne privat)
        </Button>
      </div>

      <section aria-labelledby="tenant-share-title" className="mt-10 border-t pt-6">
        <h3 id="tenant-share-title" className="flex items-center gap-2 font-medium">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Partajare prin link — doar ce bifezi
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Oprit implicit. Dacă generezi un link, oricine îl are vede exact
          câmpurile bifate mai jos, până dezactivezi partajarea, generezi
          un link nou (cel vechi moare) sau expiră. E-mailul și telefonul
          nu sunt incluse decât dacă le bifezi separat.
        </p>
        <p role="status" className="mt-2 text-sm font-medium">
          {shareState === 'active' && 'Partajarea este activă.'}
          {shareState === 'disabled' && 'Partajarea este oprită.'}
          {shareState === 'expired' && 'Linkul de partajare a expirat.'}
          {(shareState === 'no_fields' || shareState === 'no_token') &&
            'Partajarea este incompletă — generează un link nou.'}
          {profile.shareExpiresAt &&
            ` Expiră la ${new Date(profile.shareExpiresAt).toLocaleDateString('ro-RO')}.`}
        </p>

        <fieldset disabled={busy} className="mt-4">
          <legend className="text-sm font-medium">Câmpuri vizibile prin link</legend>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {SHAREABLE_FIELDS.map((field) => {
              const contactField = field === 'email' || field === 'phone'
              return (
                <label
                  key={field}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0"
                    checked={draft.sharedFields.includes(field)}
                    onChange={(event) => toggleField(field, event.target.checked)}
                  />
                  <span>
                    {SHAREABLE_FIELD_LABELS[field]}
                    {contactField && (
                      <span className="block text-xs text-muted-foreground">
                        Date de contact — include doar dacă vrei să fii contactat direct.
                      </span>
                    )}
                  </span>
                </label>
              )
            })}
          </div>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            className="mt-2 min-h-11"
            onClick={() => set({ sharedFields: [...BASIC_SHARE_FIELDS] })}
          >
            Selectează câmpurile de bază (fără date de contact)
          </Button>
        </fieldset>

        <div className="mt-4 max-w-xs">
          <Label htmlFor="tenant-share-expiry">Expirarea linkului</Label>
          <select
            id="tenant-share-expiry"
            className={SELECT_CLASS}
            value={expiryChoice}
            disabled={busy}
            onChange={(event) => setExpiryChoice(event.target.value as ExpiryChoice)}
          >
            {profile.shareExpiresAt && (
              <option value="keep">
                Păstrează expirarea actuală ({new Date(profile.shareExpiresAt).toLocaleDateString('ro-RO')})
              </option>
            )}
            <option value="7">7 zile de acum</option>
            <option value="30">30 de zile de acum</option>
            <option value="90">90 de zile de acum</option>
            <option value="none">Fără expirare</option>
          </select>
        </div>

        <div className="mt-5 rounded-md border bg-muted/30 p-4">
          <p className="text-sm font-medium">Previzualizare — exact ce vede destinatarul</p>
          {preview.entries.length ? (
            <dl className="mt-3 space-y-2">
              {preview.entries.map((entry) => (
                <div key={entry.field} className="grid gap-0.5 sm:grid-cols-[220px_1fr] sm:gap-4">
                  <dt className="text-sm text-muted-foreground">{entry.label}</dt>
                  <dd className="min-w-0 break-words text-sm">{entry.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Niciun câmp bifat cu valoare — linkul nu ar arăta nimic.
            </p>
          )}
          {preview.selectedButEmpty.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              Bifate dar goale (nu vor apărea):{' '}
              {preview.selectedButEmpty.map((field) => SHAREABLE_FIELD_LABELS[field]).join(', ')}.
            </p>
          )}
        </div>

        {shareLink && (
          <div className="mt-4">
            <Label htmlFor="tenant-share-link">Linkul tău (afișat o singură dată)</Label>
            <div className="mt-2 flex gap-2">
              <Input id="tenant-share-link" readOnly value={shareLink} className="min-h-11" />
              <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => void copyLink()}>
                {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                {copied ? 'Copiat' : 'Copiază'}
              </Button>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="button" disabled={busy} className="min-h-11 gap-2" onClick={() => void generateLink()}>
            <Link2 className="h-4 w-4" aria-hidden="true" />
            {profile.hasShareToken ? 'Generează link nou (cel vechi moare)' : 'Generează link de partajare'}
          </Button>
          {profile.hasShareToken && shareState !== 'active' && (
            <Button type="button" variant="outline" disabled={busy} className="min-h-11" onClick={() => void saveSharing()}>
              Reactivează linkul existent
            </Button>
          )}
          {shareState === 'active' && (
            <Button type="button" variant="outline" disabled={busy} className="min-h-11" onClick={() => void saveSharing()}>
              Salvează câmpurile bifate
            </Button>
          )}
          {profile.shareEnabled && (
            <Button type="button" variant="ghost" disabled={busy} className="min-h-11" onClick={() => void disableSharing()}>
              Dezactivează partajarea
            </Button>
          )}
        </div>
      </section>

      <section aria-labelledby="tenant-delete-title" className="mt-10 border-t pt-6">
        <h3 id="tenant-delete-title" className="font-medium">Șterge profilul de chiriaș</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Șterge datele și linkul de partajare. Contul tău HQS nu este afectat.
        </p>
        {confirmDelete ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="destructive" disabled={busy} className="min-h-11" onClick={() => void deleteProfile()}>
              Confirmă ștergerea
            </Button>
            <Button type="button" variant="ghost" disabled={busy} className="min-h-11" onClick={() => setConfirmDelete(false)}>
              Păstrează profilul
            </Button>
          </div>
        ) : (
          <Button type="button" variant="outline" disabled={busy} className="mt-3 min-h-11 gap-2" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Șterge profilul de chiriaș
          </Button>
        )}
      </section>

      {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="mt-4 text-sm text-muted-foreground">{message}</p>}
    </div>
  )
}
