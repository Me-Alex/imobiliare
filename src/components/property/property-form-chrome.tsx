'use client'

/**
 * Property-form chrome extracted from property-form.tsx (Phase 7
 * slice 9): exact JSX moves, no copy/behaviour change. The form
 * component keeps all state; these receive plain props.
 */

import {
  AlertTriangle,
  Eye,
  Loader2,
  MapPin,
  Plus,
  Save,
  Trash2,
} from 'lucide-react'
import { PageSurface } from '@/components/layout/page-shell'
import { formatFormPrice } from '@/components/property/property-form-section'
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
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import type { PropertyFormData } from '@/lib/property-form-data'
import type { PublicationRequiredItem } from '@/lib/property-publication-readiness'

export function RestoredDraftBanner({
  draftTimeLabel,
  omittedLocalAssets,
  onDiscard,
}: {
  draftTimeLabel: string | null
  omittedLocalAssets: number
  onDiscard: () => void
}) {
  return (
      
        <PageSurface tone="subtle" className="mb-6 rounded-xl border-primary/20 bg-primary/[0.04] p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Save className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold">Ai reluat ciorna salvată automat</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Datele anunțului au fost restaurate
                  {draftTimeLabel ? ` din ${draftTimeLabel}` : ''}.
                  {omittedLocalAssets > 0
                    ? ` Reatașează ${omittedLocalAssets} ${omittedLocalAssets === 1 ? 'fișier local' : 'fișiere locale'} înainte de publicare.`
                    : ' Poți continua exact de unde ai rămas.'}
                </p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" className="shrink-0 gap-2" onClick={onDiscard}>
              <Trash2 className="h-4 w-4" />
              Începe de la zero
            </Button>
          </div>
        </PageSurface>
  )
}

export function TransientAssetsNotice({ count }: { count: number }) {
  return (
      
        <div className="mb-6 flex gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold text-amber-900 dark:text-amber-100">
              {count} {count === 1 ? 'fișier rămâne' : 'fișiere rămân'} doar în această sesiune
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Detaliile text sunt salvate automat, dar fotografiile și panoramele alese de pe dispozitiv se încarcă în cloud doar la publicare. Nu închide pagina înainte să publici.
            </p>
          </div>
        </div>
  )
}

export function ListingPreviewAside({
  form,
  isLand,
  requiredItems,
  isSubmitting,
  onPreview,
  onFeaturedChange,
}: {
  form: PropertyFormData
  isLand: boolean
  requiredItems: PublicationRequiredItem[]
  isSubmitting: boolean
  onPreview: () => void
  onFeaturedChange: (value: boolean) => void
}) {
  return (
        <aside className="hidden lg:block" aria-label="Rezumatul anunțului">
          <PageSurface className="sticky top-24 overflow-hidden rounded-xl">
              <div className="relative aspect-[16/10] overflow-hidden bg-muted/50">
                {form.galleryUrls[0] ? (
                  <img loading="lazy" decoding="async"
                    src={form.galleryUrls[0]}
                    alt="Coperta selectată pentru anunț"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-xs text-muted-foreground">
                    Adaugă o fotografie pentru coperta anunțului
                  </div>
                )}
              </div>

              <div className="p-4">
                <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span>{form.transaction === 'INCHIRIERE' ? 'Închiriere' : 'Vânzare'}</span>
                  <span className="truncate">{form.type || 'Tip nespecificat'}</span>
                </div>
                <p className="mt-2 line-clamp-2 text-base font-semibold leading-6">
                  {form.title.trim() || 'Titlul proprietății tale'}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" />
                  <span className="truncate">{form.zone || 'Zona'}{form.sector ? `, ${form.sector}` : ''}</span>
                </p>
                <p className="mt-3 text-lg font-semibold">
                  {formatFormPrice(form.price, form.currency)}
                  {form.transaction === 'INCHIRIERE' && Number(form.price) > 0 ? (
                    <span className="text-xs font-medium text-muted-foreground"> / lună</span>
                  ) : null}
                </p>
                <div className="mt-4 grid grid-cols-3 gap-2 border-t pt-3 text-center">
                  <div>
                    <p className="truncate text-sm font-semibold">{isLand ? (form.type || '—') : (form.rooms || '—')}</p>
                    <p className="text-[10px] text-muted-foreground">{isLand ? 'categorie' : 'camere'}</p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{form.areaSqm ? `${form.areaSqm} m²` : '—'}</p>
                    <p className="text-[10px] text-muted-foreground">suprafață</p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{form.galleryUrls.length || '—'}</p>
                    <p className="text-[10px] text-muted-foreground">fotografii</p>
                  </div>
                </div>
                <div className="mt-4 border-t pt-3">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-muted-foreground">Stare publicare</span>
                    <span className={requiredItems.length === 0 ? 'font-medium text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground'}>
                      {requiredItems.length === 0
                        ? 'Pregătit'
                        : `${requiredItems.length} ${requiredItems.length === 1 ? 'câmp rămas' : 'câmpuri rămase'}`}
                    </span>
                  </div>
                  {requiredItems.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => document.getElementById(requiredItems[0]?.sectionId ?? '')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                      className="mt-2 w-full rounded-md bg-muted/50 px-3 py-2 text-left text-xs leading-5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      Completează: {requiredItems.slice(0, 3).map((item) => item.label).join(', ')}
                    </button>
                  ) : null}
                </div>

              <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3">
                <div>
                  <Label htmlFor="featured-listing" className="text-xs font-medium">Evidențiază anunțul</Label>
                  <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">Apare primul în selecția de pe pagina principală; nu schimbă ordinea din catalog și nu e contra cost.</p>
                </div>
                <Switch
                  id="featured-listing"
                  checked={form.featured}
                  onCheckedChange={onFeaturedChange}
                  aria-label="Evidențiază anunțul"
                />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 gap-2"
                  onClick={onPreview}
                >
                  <Eye className="h-4 w-4" />
                  Previzualizează
                </Button>
                <Button type="submit" className="h-10 gap-2" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {isSubmitting ? 'Se publică…' : 'Publică'}
                </Button>
              </div>

              <p className="mt-4 border-t pt-3 text-[11px] leading-5 text-muted-foreground">
                Prin publicare confirmi că informațiile sunt corecte și că ai dreptul să promovezi proprietatea.
              </p>
              </div>
          </PageSurface>
        </aside>
  )
}

export function MobilePublishBar({
  qualityPercent,
  isSubmitting,
  onPreview,
}: {
  qualityPercent: number
  isSubmitting: boolean
  onPreview: () => void
}) {
  return (
      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-sm backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-2">
          <div className="min-w-[54px] text-center">
            <p className="text-sm font-semibold tabular-nums">{qualityPercent}%</p>
            <p className="text-[9px] text-muted-foreground">calitate</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-11 w-11 shrink-0"
            onClick={onPreview}
            aria-label="Previzualizează anunțul"
          >
            <Eye className="h-4 w-4" />
          </Button>
          <Button type="submit" className="h-11 flex-1 gap-2" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {isSubmitting ? 'Se publică…' : 'Publică proprietatea'}
          </Button>
        </div>
      </div>
  )
}

export function DiscardDraftDialog({
  open,
  onOpenChange,
  onDiscard,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDiscard: () => void
}) {
  return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ștergi ciorna proprietății?</DialogTitle>
            <DialogDescription>
              Toate detaliile completate în acest formular vor fi eliminate. Acțiunea nu poate fi anulată.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">Păstrează ciorna</Button>
            </DialogClose>
            <Button type="button" variant="destructive" onClick={onDiscard}>
              <Trash2 className="mr-2 h-4 w-4" />
              Șterge ciorna
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
  )
}
