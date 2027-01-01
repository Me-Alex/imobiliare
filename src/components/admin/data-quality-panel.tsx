'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  Copy,
  ExternalLink,
  EyeOff,
  Loader2,
  Pencil,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { EditPropertyDialog } from '@/components/property/edit-property-dialog'
import type { AdminPropertyRow } from '@/lib/admin-dashboard'
import {
  addDismissal,
  applyDismissals,
  DATA_QUALITY_DISMISSALS_KEY,
  DUPLICATE_MIN_SCORE,
  DUPLICATE_STRONG_SCORE,
  parseDismissals,
  photoUrlSet,
  serializeDismissals,
  trustCompleteness,
  type DataQualityReport,
  type DuplicateDismissal,
  type DuplicatePair,
} from '@/lib/data-quality'
import { suspectedDemoReasons } from '@/lib/demo-detection'
import {
  buildMergeSuggestion,
  comparePhotoFingerprints,
  shortFingerprint,
} from '@/lib/duplicate-depth'
import { DuplicateMergeControls } from '@/components/admin/duplicate-merge-controls'
import { fetchManagedPropertyById, toManagedUserProperty } from '@/lib/managed-properties'
import type { UserProperty } from '@/lib/types'
import { cn } from '@/lib/utils'
import { formatDate, formatPrice, StatusBadge } from '@/views/admin/admin-shared'
import { toast } from 'sonner'

type QueueTab = 'duplicates' | 'stale' | 'trust'

const PAGE_SIZE = 20

function fieldValue(value: number | string | null | undefined, suffix = ''): string {
  if (value === null || value === undefined || value === '') return '—'
  return `${value}${suffix}`
}

/**
 * Admin data-quality queues (Phase 17): possible duplicates, stale
 * published listings, missing declared-trust fields.
 *
 * Advisory only — no auto-merge, no delete. Actions reuse existing
 * flows: open the public page, edit via EditPropertyDialog, unpublish
 * via the admin UPDATE_PROPERTY action (parent confirms). Dismissing
 * a duplicate pair is browser-local and labelled as such.
 *
 * Phase 62 depth: per-pair photo fingerprint comparison (canonical
 * URL identity set + exact blur-placeholder hashes where stored —
 * explicitly NOT a perceptual hash), clusters of 3+ copies, and an
 * advisory merge suggestion (suggested keeper + field plan + manual
 * steps). The suggestion executes nothing by itself.
 *
 * Phase 117: each non-demo pair also gets explicit merge execution
 * (dry-run preview, then reasoned execute; duplicate archived, never
 * deleted). Still nothing automatic.
 */
export function DataQualityPanel({
  report,
  properties,
  trustSchemaAvailable,
  busyKey,
  accessToken,
  onUnpublish,
  onRefresh,
}: {
  report: DataQualityReport
  properties: AdminPropertyRow[]
  trustSchemaAvailable: boolean
  busyKey: string | null
  accessToken: string
  onUnpublish: (property: AdminPropertyRow) => void
  onRefresh: () => void
}) {
  const [tab, setTab] = useState<QueueTab>('duplicates')
  const [showDemo, setShowDemo] = useState(false)
  const [showDismissed, setShowDismissed] = useState(false)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [dismissals, setDismissals] = useState<DuplicateDismissal[]>([])
  const [editProperty, setEditProperty] = useState<UserProperty | null>(null)
  const [editLoadingId, setEditLoadingId] = useState<string | null>(null)

  useEffect(() => {
    try {
      setDismissals(parseDismissals(window.localStorage.getItem(DATA_QUALITY_DISMISSALS_KEY)))
    } catch {
      setDismissals([])
    }
  }, [])

  const byId = useMemo(
    () => new Map(properties.map((property) => [property.id, property])),
    [properties],
  )

  const duplicateSplit = useMemo(
    () => applyDismissals(report.duplicates.pairs, dismissals),
    [report.duplicates.pairs, dismissals],
  )
  const visiblePairs = showDismissed ? duplicateSplit.dismissed : duplicateSplit.visible
  const demoPairs = report.duplicates.demoPairs

  const persistDismissals = (next: DuplicateDismissal[]) => {
    setDismissals(next)
    try {
      window.localStorage.setItem(DATA_QUALITY_DISMISSALS_KEY, serializeDismissals(next))
    } catch {
      toast.error('Respingerea nu a putut fi salvată în acest browser.')
    }
  }

  const dismissPair = (pair: DuplicatePair) => {
    persistDismissals(addDismissal(dismissals, pair, new Date()))
    toast.success('Pereche marcată ca fals pozitiv în acest browser.', {
      description: 'Dacă unul dintre anunțuri este editat, perechea reapare în coadă.',
    })
  }

  const restorePair = (pair: DuplicatePair) => {
    persistDismissals(dismissals.filter((item) => item.key !== pair.key))
  }

  const openEdit = async (property: AdminPropertyRow) => {
    setEditLoadingId(property.id)
    try {
      const fresh = await fetchManagedPropertyById(property.id)
      setEditProperty(fresh ?? toManagedUserProperty(property))
    } catch {
      // Fall back to the dashboard row; floor/total_floors are loaded,
      // only gallery blur alignment may be stale on photo removal.
      toast.warning('Anunțul nu a putut fi reîncărcat; se editează copia din panou.')
      setEditProperty(toManagedUserProperty(property))
    } finally {
      setEditLoadingId(null)
    }
  }

  const switchTab = (next: QueueTab) => {
    setTab(next)
    setVisibleCount(PAGE_SIZE)
  }

  const { duplicates, stale, missingTrust, counts } = report
  const scanNote = duplicates.truncated
    ? `Scanare limitată la cele mai recente ${duplicates.scanLimit} anunțuri operaționale — pot exista altele mai vechi în afara scanării.`
    : `Scanate ${duplicates.scanned} anunțuri operaționale (limită ${duplicates.scanLimit}).`

  const listingActions = (property: AdminPropertyRow) => (
    <div className="flex flex-wrap gap-2">
      {property.status === 'PUBLISHED' ? (
        <Button variant="outline" size="sm" asChild>
          <a href={`/proprietati/${property.slug}`} target="_blank" rel="noreferrer">
            <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Deschide
          </a>
        </Button>
      ) : null}
      <Button
        variant="outline"
        size="sm"
        disabled={editLoadingId === property.id}
        onClick={() => void openEdit(property)}
      >
        {editLoadingId === property.id
          ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
          : <Pencil className="mr-1.5 h-3.5 w-3.5" />}
        Editează
      </Button>
      {property.status === 'PUBLISHED' ? (
        <Button
          variant="outline"
          size="sm"
          disabled={busyKey === `property:${property.id}`}
          onClick={() => onUnpublish(property)}
        >
          <EyeOff className="mr-1.5 h-3.5 w-3.5" /> Retrage de pe site
        </Button>
      ) : null}
    </div>
  )

  const listingCard = (property: AdminPropertyRow, keeperBadge = false) => {
    const demoReasons = suspectedDemoReasons(property)
    return (
      <div key={property.id} className="min-w-0 rounded-xl border p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 text-sm font-semibold">{property.title}</p>
          <span className="flex flex-wrap gap-1.5">
            {keeperBadge ? <Badge variant="outline">sugerat ca anunț principal</Badge> : null}
            <StatusBadge status={property.status} />
          </span>
        </div>
        {demoReasons.length > 0 ? (
          <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
            Suspect demo: {demoReasons.join(', ')}
          </p>
        ) : null}
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <div><dt className="inline font-medium">Preț: </dt><dd className="inline">{formatPrice(property.price, property.currency)}</dd></div>
          <div><dt className="inline font-medium">Suprafață: </dt><dd className="inline">{fieldValue(property.area_sqm, ' m²')}</dd></div>
          <div><dt className="inline font-medium">Camere: </dt><dd className="inline">{fieldValue(property.rooms)}</dd></div>
          <div><dt className="inline font-medium">Etaj: </dt><dd className="inline">{fieldValue(property.floor)}</dd></div>
          <div className="col-span-2"><dt className="inline font-medium">Adresă: </dt><dd className="inline">{property.address || '—'}{property.zone ? ` · ${property.zone}` : ''}</dd></div>
          <div><dt className="inline font-medium">Fotografii: </dt><dd className="inline">{photoUrlSet(property).size}</dd></div>
          <div><dt className="inline font-medium">Agent: </dt><dd className="inline">{property.agent_id ? 'repartizat' : 'nerepartizat'}</dd></div>
          <div className="col-span-2"><dt className="inline font-medium">Publicat: </dt><dd className="inline">{property.published_at ? formatDate(property.published_at) : `neînregistrat (creat ${formatDate(property.created_at)})`}</dd></div>
          <div className="col-span-2"><dt className="inline font-medium">Actualizat: </dt><dd className="inline">{formatDate(property.updated_at)}</dd></div>
          <div className="col-span-2 truncate"><dt className="inline font-medium">Slug: </dt><dd className="inline">{property.slug}</dd></div>
        </dl>
        <div className="mt-3">{listingActions(property)}</div>
      </div>
    )
  }

  const pairCard = (pair: DuplicatePair, dismissed: boolean) => {
    const a = byId.get(pair.aId)
    const b = byId.get(pair.bId)
    if (!a || !b) return null
    const photoComparison = comparePhotoFingerprints(a, b)
    const suggestion = buildMergeSuggestion(a, b, {
      trustPercentA: trustSchemaAvailable ? trustCompleteness(a).percent : null,
      trustPercentB: trustSchemaAvailable ? trustCompleteness(b).percent : null,
    })
    const keeper = suggestion.suggestedKeeperId
      ? byId.get(suggestion.suggestedKeeperId)
      : undefined
    return (
      <li key={pair.key} className="space-y-3 rounded-2xl border p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={pair.band === 'strong' ? 'destructive' : 'secondary'}>
            Scor {pair.score}/100 · {pair.band === 'strong' ? 'probabil duplicat' : 'posibil duplicat'}
          </Badge>
          {pair.demoSuspected ? <Badge variant="outline">include suspect demo</Badge> : null}
          {dismissed ? <Badge variant="outline">respins în acest browser</Badge> : null}
          <span className="text-xs text-muted-foreground">
            Prag coadă {DUPLICATE_MIN_SCORE}, probabil ≥ {DUPLICATE_STRONG_SCORE}; minimum două categorii de semnale.
          </span>
          <span className="ml-auto">
            {dismissed ? (
              <Button variant="ghost" size="sm" onClick={() => restorePair(pair)}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Readu în coadă
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => dismissPair(pair)}>
                Nu e duplicat (doar în acest browser)
              </Button>
            )}
          </span>
        </div>
        <ul className="flex flex-wrap gap-1.5" aria-label="Semnale de duplicat">
          {pair.signals.map((signal) => (
            <li
              key={signal.id}
              title={signal.detail}
              className="rounded-full border bg-muted/40 px-2.5 py-1 text-xs"
            >
              {signal.label} <span className="font-semibold">+{signal.points}</span>
            </li>
          ))}
        </ul>
        <ul className="list-inside list-disc text-xs leading-5 text-muted-foreground">
          {pair.signals.map((signal) => (
            <li key={signal.id}>{signal.detail}</li>
          ))}
        </ul>
        <div className="rounded-xl border border-dashed p-3 text-xs leading-5 text-muted-foreground">
          <p>
            <strong className="text-foreground">Amprentă foto:</strong> {photoComparison.summary}{' '}
            Amprente galerie (URL canonic): {shortFingerprint(photoComparison.a.galleryFingerprint)} vs{' '}
            {shortFingerprint(photoComparison.b.galleryFingerprint)}
            {photoComparison.sameCover ? '; aceeași fotografie de copertă' : ''}.
            Amprenta e calculată din URL-uri canonice și, unde există, din miniatura blur
            generată la încărcare — <strong>nu este hash perceptual</strong>: aceeași fotografie
            reîncărcată cu alt URL sau altă miniatură nu este detectată.
          </p>
        </div>
        <div className="rounded-xl border p-3 text-xs leading-5">
          <p className="font-semibold">
            Sugestie de fuziune (doar sugestie — nimic nu se îmbină automat)
          </p>
          {keeper ? (
            <p className="mt-1 text-muted-foreground">
              Anunț principal sugerat: <strong className="text-foreground">„{keeper.title}”</strong>{' '}
              (scor de păstrare {Math.max(suggestion.keeperScoreA, suggestion.keeperScoreB)} vs{' '}
              {Math.min(suggestion.keeperScoreA, suggestion.keeperScoreB)}):{' '}
              {suggestion.reasons.join('; ')}.
            </p>
          ) : (
            <p className="mt-1 text-muted-foreground">{suggestion.reasons.join(' ')}</p>
          )}
          {suggestion.fieldPlan.length > 0 ? (
            <ul className="mt-2 space-y-1 text-muted-foreground">
              {suggestion.fieldPlan.map((item) => (
                <li key={item.field}>
                  <strong className="text-foreground">{item.label}:</strong>{' '}
                  {item.action === 'keep'
                    ? 'păstrează din principal'
                    : item.action === 'fill-from-other'
                      ? 'completează din celălalt'
                      : item.action === 'conflict'
                        ? 'conflict — alegere manuală'
                        : 'lipsește din ambele'}
                  {' — '}{item.detail}
                </li>
              ))}
            </ul>
          ) : null}
          <ol className="mt-2 list-inside list-decimal space-y-1 text-muted-foreground">
            {suggestion.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {listingCard(a, suggestion.suggestedKeeperId === a.id)}
          {listingCard(b, suggestion.suggestedKeeperId === b.id)}
        </div>
        {!dismissed && !pair.demoSuspected ? (
          <DuplicateMergeControls
            a={a}
            b={b}
            suggestedKeeperId={suggestion.suggestedKeeperId}
            accessToken={accessToken}
            onMerged={onRefresh}
          />
        ) : null}
      </li>
    )
  }

  const tabs: { value: QueueTab; label: string; count: number }[] = [
    { value: 'duplicates', label: 'Posibile duplicate', count: duplicateSplit.visible.length },
    { value: 'stale', label: 'Fără cerere recentă', count: counts.stale },
    { value: 'trust', label: 'Transparență lipsă', count: counts.missingTrust },
  ]

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Copy className="h-5 w-5 text-primary" /> Cozi de calitate a datelor
          </CardTitle>
          <CardDescription>
            Verificare manuală, fără fuziune sau ștergere automată; fuziunea se execută doar explicit, cu previzualizare. {scanNote}{' '}
            {report.demoSuspectedCount > 0
              ? `${report.demoSuspectedCount} anunțuri suspecte demo sunt separate din cozi.`
              : 'Niciun anunț suspect demo în scanare.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Cozi de calitate a datelor">
            {tabs.map((item) => (
              <Button
                key={item.value}
                role="tab"
                aria-selected={tab === item.value}
                variant={tab === item.value ? 'default' : 'outline'}
                size="sm"
                onClick={() => switchTab(item.value)}
              >
                {item.label} ({item.count})
              </Button>
            ))}
            <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={showDemo}
                onChange={(event) => setShowDemo(event.target.checked)}
                className="h-4 w-4"
              />
              Arată și suspectele demo
            </label>
          </div>

          {tab === 'duplicates' ? (
            <div className="space-y-4">
              <p className="text-xs leading-5 text-muted-foreground">
                Scor determinist din semnale verificabile (cadastru, adresă, pin, fotografii cu
                același URL, preț, suprafață, titlu) — detaliul fiecărui semnal e afișat pe
                pereche. Același bloc cu apartamente diferite poate apărea aici; respingerea ca
                fals pozitiv se salvează <strong>doar în acest browser</strong> (nu există tabel
                de respingeri), iar editarea unui anunț readuce perechea în coadă. Acoperire
                amprentă foto în scanare (fără suspectele demo): n={report.photoCoverage.scanned}{' '}
                anunțuri, {report.photoCoverage.withPhotoIdentity} cu identitate foto,{' '}
                {report.photoCoverage.withBlurFingerprint} cu miniatură blur stocată,{' '}
                {report.photoCoverage.insufficient} fără date foto suficiente pentru comparație.
                {duplicateSplit.dismissed.length > 0
                  ? ` ${duplicateSplit.dismissed.length} perechi respinse local.`
                  : ''}
              </p>
              {report.duplicateClusters.length > 0 ? (
                <div className="rounded-xl border border-dashed p-3 text-xs leading-5 text-muted-foreground">
                  <p className="font-semibold text-foreground">
                    Grupuri de copii (3+ anunțuri legate prin perechi din coadă)
                  </p>
                  <ul className="mt-1 space-y-1">
                    {report.duplicateClusters.map((cluster) => (
                      <li key={cluster.memberIds.join('::')}>
                        n={cluster.memberIds.length} anunțuri, scor maxim {cluster.maxScore}/100:{' '}
                        {cluster.memberIds
                          .map((id) => byId.get(id)?.title ?? id)
                          .join(' · ')}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {duplicateSplit.dismissed.length > 0 ? (
                <Button variant="link" size="sm" className="px-0" onClick={() => setShowDismissed((value) => !value)}>
                  {showDismissed ? 'Arată coada activă' : `Arată respinsele local (${duplicateSplit.dismissed.length})`}
                </Button>
              ) : null}
              {visiblePairs.length === 0 ? (
                <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                  {showDismissed
                    ? 'Nicio pereche respinsă în acest browser.'
                    : `Nicio pereche peste prag în cele ${duplicates.pairsConsidered} perechi comparate din scanare.`}
                </p>
              ) : (
                <>
                  <ul className="space-y-4">
                    {visiblePairs.slice(0, visibleCount).map((pair) => pairCard(pair, showDismissed))}
                  </ul>
                  {visiblePairs.length > visibleCount ? (
                    <Button variant="outline" size="sm" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
                      Arată mai multe ({visibleCount} din {visiblePairs.length})
                    </Button>
                  ) : null}
                </>
              )}
              {showDemo && demoPairs.length > 0 ? (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">Perechi cu suspect demo ({demoPairs.length})</h3>
                  <ul className="space-y-4">
                    {demoPairs.slice(0, visibleCount).map((pair) => pairCard(pair, false))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'stale' ? (
            <div className="space-y-4">
              <p className="text-xs leading-5 text-muted-foreground">
                <CalendarClock className="mr-1 inline h-3.5 w-3.5" />
                Publicat de cel puțin {stale.minPublishedDays} de zile și nicio solicitare sau
                cerere de vizionare în ultimele {stale.demandWindowDays} de zile, în datele
                încărcate (ultimele {stale.demandScan.leads} solicitări și{' '}
                {stale.demandScan.appointments} vizionări
                {stale.demandScan.leadsTruncated || stale.demandScan.appointmentsTruncated
                  ? '; scanarea cererii e trunchiată, deci „fără cerere” înseamnă „fără cerere în fereastra încărcată”'
                  : ''}
                ). Cererile de vizionare contează ca cerere indiferent de statusul ulterior.
                {stale.invalidDateCount > 0
                  ? ` ${stale.invalidDateCount} anunțuri publicate au date invalide și nu au putut fi evaluate.`
                  : ''}
              </p>
              {stale.items.length === 0 && !(showDemo && stale.demoItems.length > 0) ? (
                <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                  Niciun anunț publicat vechi fără cerere recentă în scanare ({stale.publishedScanned} publicate scanate).
                </p>
              ) : (
                <ul className="space-y-3">
                  {[...stale.items, ...(showDemo ? stale.demoItems : [])]
                    .slice(0, visibleCount)
                    .map((item) => {
                      const property = byId.get(item.propertyId)
                      if (!property) return null
                      return (
                        <li key={item.propertyId} className="space-y-2 rounded-2xl border p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="secondary">{item.publishedAgeDays} zile publicat</Badge>
                            <span className="text-xs text-muted-foreground">
                              {item.ageBasis === 'published_at'
                                ? 'vechime din data publicării'
                                : 'data publicării lipsește — vechime din data creării'}
                              {' · '}
                              {item.lastDemandAt
                                ? `ultima cerere în scanare: ${formatDate(item.lastDemandAt)} (acum ${item.daysSinceDemand} zile)`
                                : 'nicio cerere în scanarea încărcată'}
                            </span>
                          </div>
                          {listingCard(property)}
                        </li>
                      )
                    })}
                </ul>
              )}
              {stale.items.length + (showDemo ? stale.demoItems.length : 0) > visibleCount ? (
                <Button variant="outline" size="sm" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
                  Arată mai multe
                </Button>
              ) : null}
            </div>
          ) : null}

          {tab === 'trust' ? (
            <div className="space-y-4">
              {!trustSchemaAvailable ? (
                <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                  <ShieldAlert className="mr-1 inline h-4 w-4" />
                  Câmpurile de transparență nu sunt încă disponibile: migrarea Phase 5
                  (20261228120000_property_trust_fields.sql) nu este aplicată în Supabase, deci
                  completitudinea nu poate fi calculată — nu afișăm zerouri inventate.
                </p>
              ) : (
                <>
                  <p className="text-xs leading-5 text-muted-foreground">
                    Completitudine pe 6 grupuri declarate: responsabil, comision, costuri lunare,
                    clasă energetică, cadastru, starea documentelor. În scanare:{' '}
                    {missingTrust.bands.none} fără niciun grup, {missingTrust.bands.low} sub 50%,{' '}
                    {missingTrust.bands.partial} parțiale, {missingTrust.bands.complete} complete
                    (suspectele demo excluse din aceste cifre). Verificarea administrativă e
                    separată, în coada din „Moderare proprietăți”.
                  </p>
                  {missingTrust.items.length === 0 && !(showDemo && missingTrust.demoItems.length > 0) ? (
                    <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                      Toate anunțurile operaționale din scanare au cele 6 grupuri declarate.
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {[...missingTrust.items, ...(showDemo ? missingTrust.demoItems : [])]
                        .slice(0, visibleCount)
                        .map((item) => {
                          const property = byId.get(item.propertyId)
                          if (!property) return null
                          const { completeness } = item
                          return (
                            <li key={item.propertyId} className="space-y-2 rounded-2xl border p-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge
                                  variant={completeness.percent === 0 ? 'destructive' : 'secondary'}
                                >
                                  {completeness.present}/{completeness.total} grupuri · {completeness.percent}%
                                </Badge>
                                <span className="text-xs text-muted-foreground">
                                  Lipsesc: {completeness.missingLabels.join(', ')}
                                  {' · verificare: '}
                                  {completeness.verificationStatus === 'VERIFIED'
                                    ? 'verificat'
                                    : completeness.verificationStatus === 'REJECTED'
                                      ? 'respins'
                                      : 'neverificat'}
                                </span>
                              </div>
                              <div
                                className="h-1.5 overflow-hidden rounded-full bg-muted"
                                role="progressbar"
                                aria-valuenow={completeness.percent}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label={`Completitudine transparență ${completeness.percent}%`}
                              >
                                <div
                                  className={cn(
                                    'h-full rounded-full',
                                    completeness.percent < 50 ? 'bg-amber-500' : 'bg-primary',
                                  )}
                                  style={{ width: `${completeness.percent}%` }}
                                />
                              </div>
                              {listingCard(property)}
                            </li>
                          )
                        })}
                    </ul>
                  )}
                  {missingTrust.items.length + (showDemo ? missingTrust.demoItems.length : 0) > visibleCount ? (
                    <Button variant="outline" size="sm" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
                      Arată mai multe
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Nicio acțiune de aici nu îmbină sau șterge anunțuri. Retragerea de pe site trece
            anunțul în ciornă prin fluxul existent de moderare, cu confirmare.
          </p>
        </CardContent>
      </Card>

      <EditPropertyDialog
        open={Boolean(editProperty)}
        onOpenChange={(open) => { if (!open) setEditProperty(null) }}
        property={editProperty}
        onSaved={() => { setEditProperty(null); onRefresh() }}
      />
    </div>
  )
}
