'use client'


import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Archive,
  BarChart3,
  Building2,
  ImageOff,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react'
import { toast } from 'sonner'

import { RoleAccessDenied } from '@/components/account/role-access-denied'
import { EditPropertyDialog } from '@/components/property/edit-property-dialog'
import { FallbackImage } from '@/components/property/fallback-image'
import { ListingQualityCoach } from '@/components/property/listing-quality-coach'
import {
  summarizeCoachPortfolio,
  type CoachEditTarget,
  type CoachPropertyRow,
} from '@/lib/listing-quality-coach'
import { ListingImportExportPanel } from '@/components/property/listing-import-export-panel'
import { RentLedgerPanel } from '@/components/property/rent-ledger-panel'
import { PageContainer, PageShell, PageSurface } from '@/components/layout/page-shell'
import { PageHero } from '@/components/layout/page-hero'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { StatusBadge } from '@/components/ui/status-badge'
import { useAuth } from '@/contexts/auth-context'
import { archiveManagedProperty, fetchManagedProperties } from '@/lib/managed-properties'
import { getPublishedPropertyQuality } from '@/lib/property-publication-readiness'
import { daysOnMarket } from '@/lib/listing-trust'
import type { UserProperty } from '@/lib/types'
import { useAppStore } from '@/store/use-app-store'

function valuePresent(value: unknown): boolean {
  if (typeof value === 'number') return value > 0
  return typeof value === 'string' ? value.trim().length > 0 : Boolean(value)
}

function coverUrl(property: UserProperty): string {
  return String(property.cover_url || property.coverUrl || '')
}

function propertyLocation(property: UserProperty): string {
  return [property.address, property.zone, property.sector].filter(valuePresent).join(', ') || 'Localizare necompletată'
}

function formatPrice(property: UserProperty): string {
  const price = Number(property.price) || 0
  const suffix = property.transaction === 'INCHIRIERE' ? ' / lună' : ''
  return `${price.toLocaleString('ro-RO')} ${String(property.currency || 'EUR')}${suffix}`
}

export function ProprietatileMelePage() {
  const { user, profile, loading: authLoading } = useAuth()
  const navigateTo = useAppStore((state) => state.navigateTo)
  const [properties, setProperties] = useState<UserProperty[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [editProperty, setEditProperty] = useState<UserProperty | null>(null)
  const [editFocus, setEditFocus] = useState<CoachEditTarget | null>(null)
  const [archiveProperty, setArchiveProperty] = useState<UserProperty | null>(null)
  const [archiving, setArchiving] = useState(false)
  const role = profile?.role
  const canManagePortfolio = role === 'OWNER' || role === 'AGENT' || role === 'ADMIN'
  const isAdminPortfolio = role === 'ADMIN'

  const load = useCallback(async () => {
    if (!user || (role !== 'OWNER' && role !== 'AGENT' && role !== 'ADMIN')) {
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    try {
      setProperties(await fetchManagedProperties({ userId: user.id, role }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Proprietățile nu au putut fi încărcate.')
    } finally {
      setLoading(false)
    }
  }, [role, user])

  useEffect(() => { void load() }, [load])

  const visibleProperties = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('ro-RO')
    if (!normalized) return properties
    return properties.filter((property) => [property.title, property.address, property.zone, property.sector]
      .some((value) => String(value || '').toLocaleLowerCase('ro-RO').includes(normalized)))
  }, [properties, query])

  const coachSummary = useMemo(
    () => summarizeCoachPortfolio(properties as unknown as CoachPropertyRow[]),
    [properties],
  )

  const confirmArchive = async () => {
    if (!archiveProperty) return
    setArchiving(true)
    try {
      await archiveManagedProperty(archiveProperty.id)
      toast.success('Proprietate arhivată', {
        description: 'Anunțul nu mai este public, iar istoricul rămâne păstrat.',
      })
      setArchiveProperty(null)
      await load()
    } catch (cause) {
      toast.error('Proprietatea nu a putut fi arhivată', {
        description: cause instanceof Error ? cause.message : 'Încearcă din nou.',
      })
    } finally {
      setArchiving(false)
    }
  }

  if (authLoading || loading) {
    return <div className="flex min-h-[65vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" aria-label="Se încarcă proprietățile" /></div>
  }
  if (!user || !profile) {
    return (
      <PageShell>
        <PageContainer className="py-8">
          <PageSurface className="mx-auto max-w-lg p-8 text-center">
            <Building2 className="mx-auto h-10 w-10 text-primary" />
            <h1 className="mt-4 text-2xl font-bold">Autentificare necesară</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Portofoliul de proprietăți conține date private despre anunțuri, status și performanță.
            </p>
            <Button className="mt-6" onClick={() => navigateTo('login')}>Autentificare</Button>
          </PageSurface>
        </PageContainer>
      </PageShell>
    )
  }
  if (profile && !canManagePortfolio) {
    return <RoleAccessDenied currentRole={profile.role} allowedRoles={['OWNER', 'AGENT', 'ADMIN']} />
  }

  return (
    <PageShell>
      <PageHero
        variant="border"
        icon={Building2}
        title={isAdminPortfolio ? 'Portofoliu proprietăți' : role === 'AGENT' ? 'Proprietăți gestionate' : 'Proprietățile mele'}
        description={isAdminPortfolio
          ? 'Auditează anunțurile platformei, statusul, calitatea și acțiunile care necesită intervenție.'
          : 'Administrează anunțurile într-un singur loc și vezi imediat ce necesită atenție.'}
        breadcrumb={[{ label: 'Cont', page: 'dashboard' }, { label: isAdminPortfolio ? 'Portofoliu proprietăți' : 'Proprietățile mele' }]}
      >
        <Button onClick={() => navigateTo('adauga-proprietate')} className="gap-2">
          <Plus className="h-4 w-4" /> Adaugă proprietate
        </Button>
      </PageHero>

      <PageContainer className="space-y-6 py-6 sm:py-8">
        {!error && canManagePortfolio && (
          <ListingImportExportPanel
            properties={properties}
            userId={user.id}
            email={user.email ?? null}
            role={role as 'OWNER' | 'AGENT' | 'ADMIN'}
            onImported={() => void load()}
          />
        )}
        {(role === 'OWNER' || role === 'AGENT') && (
          <RentLedgerPanel userId={user.id} properties={properties} />
        )}
        {error ? (
          <PageSurface className="p-6 text-center sm:p-10">
            <RefreshCw className="mx-auto h-8 w-8 text-primary" />
            <h2 className="mt-3 text-lg font-semibold">Proprietățile nu sunt disponibile</h2>
            <p className="mt-1 text-sm text-muted-foreground">{error}</p>
            <Button className="mt-5" onClick={() => void load()}>Reîncearcă</Button>
          </PageSurface>
        ) : properties.length === 0 ? (
          <PageSurface className="overflow-hidden p-6 sm:p-10">
            <div className="mx-auto max-w-xl text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Building2 className="h-7 w-7" />
              </span>
              <h2 className="mt-4 text-xl font-semibold">
                {isAdminPortfolio ? 'Nu există proprietăți de auditat' : 'Publică prima proprietate'}
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {isAdminPortfolio
                  ? 'Când apar proprietăți publicate sau în lucru, le vei putea verifica aici fără să schimbi rolul contului.'
                  : 'Creezi anunțul o singură dată, apoi urmărești aici starea, calitatea și performanța lui.'}
              </p>
              <Button className="mt-6 gap-2" onClick={() => navigateTo('adauga-proprietate')}>
                <Plus className="h-4 w-4" /> Începe publicarea
              </Button>
            </div>
          </PageSurface>
        ) : (
          <>
            <section aria-label="Rezumat cozi de lucru" className="grid grid-cols-2 gap-x-6 gap-y-4 border-y py-5 lg:grid-cols-4">
              {[
                { label: 'Publicate', value: properties.filter((item) => item.status === 'PUBLISHED').length, detail: 'anunțuri vizibile în catalog' },
                { label: 'Calitate sub 70/100', value: properties.filter((item) => getPublishedPropertyQuality(item).score < 70).length, detail: 'criterii de completat în anunț' },
                { label: 'Fără actualizare de 30+ zile', value: properties.filter((item) => item.status === 'PUBLISHED' && (daysOnMarket(String(item.updated_at || '')) ?? 0) >= 30).length, detail: 'publicate și neactualizate recent' },
                { label: 'Ciorne', value: properties.filter((item) => item.status === 'DRAFT').length, detail: 'nepublicate încă' },
              ].map((item) => (
                <div key={item.label}>
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">{item.value}</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.detail}</p>
                </div>
              ))}
              <p className="col-span-2 text-xs leading-5 text-muted-foreground lg:col-span-4">
                Coach de calitate: {coachSummary.complete} complete, {coachSummary.needingFix} de
                reparat din {coachSummary.assessed} evaluate
                {coachSummary.averageScore !== null && <> · scor mediu {coachSummary.averageScore}/100</>}
                {coachSummary.demoSuspect > 0 && (
                  <> · {coachSummary.demoSuspect} suspecte demo, excluse din agregate</>
                )}
                {coachSummary.topNextFixes.length > 0 && (
                  <>
                    {' '}· următorul pas cel mai frecvent:{' '}
                    {coachSummary.topNextFixes.map((fix) => `${fix.fixTitle} (${fix.count})`).join(', ')}
                  </>
                )}
                . Fiecare anunț are mai jos pașii de reparare și lista de verificare foto.
              </p>
              <p className="col-span-2 text-xs leading-5 text-muted-foreground lg:col-span-4">
                Coada de anunțuri învechite (vechime plus lipsa cererilor și vizionărilor), feedbackul, poziționarea de preț și evoluția în timp (7/30/90 de zile, preț/m² față de mediana zonei) sunt în{' '}
                <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => navigateTo('owner-dashboard')}>Performanță</button>.
              </p>
            </section>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Caută după titlu sau adresă"
                  aria-label={isAdminPortfolio ? 'Caută în portofoliul administrat' : 'Caută în proprietățile mele'}
                  className="pl-9"
                />
              </div>
              <p className="text-sm text-muted-foreground">
                {visibleProperties.length} din {properties.length} {properties.length === 1 ? 'proprietate' : 'proprietăți'}
              </p>
            </div>

            {visibleProperties.length === 0 ? (
              <PageSurface className="p-8 text-center">
                <Search className="mx-auto h-7 w-7 text-muted-foreground" />
                <h2 className="mt-3 font-semibold">Nicio proprietate găsită</h2>
                <p className="mt-1 text-sm text-muted-foreground">Schimbă termenul de căutare.</p>
              </PageSurface>
            ) : (
              <section aria-label="Lista proprietăților" className="space-y-4">
                {visibleProperties.map((property) => {
                  const quality = getPublishedPropertyQuality(property)
                  const image = coverUrl(property)
                  return (
                    <PageSurface key={property.id} as="article" className="overflow-hidden">
                      <div className="flex min-h-44 flex-col sm:flex-row">
                        <div className="relative min-h-44 bg-muted sm:w-40 sm:shrink-0">
                          {image ? (
                            <FallbackImage variant="thumb" sizes="(min-width: 640px) 160px, 100vw" loading="lazy" decoding="async" src={image} alt={`Coperta proprietății ${String(property.title)}`} className="absolute inset-0 h-full w-full object-cover" />
                          ) : (
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                              <ImageOff className="h-7 w-7" />
                              <span className="text-xs">Fără fotografie</span>
                            </div>
                          )}
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <StatusBadge status={property.status || 'DRAFT'} />
                            <p className="text-xs tabular-nums text-muted-foreground">
                              Calitate {quality.score}/100 · {quality.criteria.filter((criterion) => criterion.passed).length}/{quality.criteria.length} criterii
                              {daysOnMarket(String(property.created_at || '')) !== null && <> · {daysOnMarket(String(property.created_at || ''))} zile pe piață</>}
                            </p>
                          </div>
                          <h2 className="mt-3 line-clamp-2 text-lg font-semibold">{String(property.title)}</h2>
                          <p className="mt-1 flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {propertyLocation(property)}
                          </p>
                          <p className="mt-3 text-lg font-bold text-primary">{formatPrice(property)}</p>
                          <ListingQualityCoach
                            property={property as unknown as CoachPropertyRow}
                            onFix={(target) => { setEditFocus(target); setEditProperty(property) }}
                          />
                          <div className="mt-auto flex flex-wrap gap-2 pt-4">
                            <Button size="sm" className="gap-1.5" onClick={() => { setEditFocus(null); setEditProperty(property) }}>
                              <Pencil className="h-3.5 w-3.5" /> Editează
                            </Button>
                            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigateTo('owner-dashboard')}>
                              <BarChart3 className="h-3.5 w-3.5" /> Performanță
                            </Button>
                            <Button size="sm" variant="ghost" className="gap-1.5 text-muted-foreground hover:text-amber-700" onClick={() => setArchiveProperty(property)}>
                              <Archive className="h-3.5 w-3.5" /> Arhivează
                            </Button>
                          </div>
                        </div>
                      </div>
                    </PageSurface>
                  )
                })}
              </section>
            )}
          </>
        )}
      </PageContainer>

      <EditPropertyDialog
        open={Boolean(editProperty)}
        onOpenChange={(open) => { if (!open) { setEditProperty(null); setEditFocus(null) } }}
        property={editProperty}
        focusTarget={editFocus}
        onSaved={() => { setEditProperty(null); setEditFocus(null); void load() }}
      />

      <Dialog open={Boolean(archiveProperty)} onOpenChange={(open) => { if (!open && !archiving) setArchiveProperty(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Arhivezi această proprietate?</DialogTitle>
            <DialogDescription>
              „{String(archiveProperty?.title || '')}” nu va mai apărea public. Istoricul și datele tranzacției rămân păstrate.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline" disabled={archiving}>Păstrează proprietatea</Button></DialogClose>
            <Button variant="destructive" disabled={archiving} onClick={() => void confirmArchive()}>
              {archiving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Archive className="mr-2 h-4 w-4" />}
              Arhivează
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}
