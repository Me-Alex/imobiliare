'use client'

import { useState, useEffect, useCallback, type FormEvent } from 'react'
import {
  Tag, Euro, Building2, MapPin, Ruler, BedDouble, Bath, Calendar,
  ImagePlus, Loader2, Pencil, ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { PROPERTY_TYPES, TRANSACTIONS, CURRENCIES, SECTOARE, ZONES } from '@/lib/constants'
import type { UserProperty } from '@/lib/types'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/auth-context'
import { savePropertyTrustFields, updateManagedProperty } from '@/lib/managed-properties'
import { TrustFieldsEditor } from '@/components/property/trust-fields-editor'
import { parseAmenitiesInput, type CoachEditTarget } from '@/lib/listing-quality-coach'
import { validateTrustFields } from '@/lib/trust-fields'
import { assessPublishGate } from '@/lib/publish-gate'
import { ImageEditor, emptyForm, propertyToForm, type EditFormData } from './edit-property-dialog-parts'

export interface EditPropertyDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  property: UserProperty | null
  onSaved: () => void
  /** Phase 43 coach deep link: section to scroll to, field to focus. */
  focusTarget?: CoachEditTarget | null
}

export function EditPropertyDialog({
  open,
  onOpenChange,
  property,
  onSaved,
  focusTarget = null,
}: EditPropertyDialogProps) {
  const { user, session } = useAuth()
  const [form, setForm] = useState<EditFormData>(emptyForm)
  const [isSaving, setIsSaving] = useState(false)
  const [initialized, setInitialized] = useState(false)

  // When property changes, populate the form
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!open) {
        setForm(emptyForm())
        setInitialized(false)
      } else if (property) {
        setForm(propertyToForm(property))
        setInitialized(true)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [open, property])

  // Phase 43: coach "Repară acum" lands on the exact section/field.
  useEffect(() => {
    if (!open || !initialized || !focusTarget?.sectionId) return
    const frame = requestAnimationFrame(() => {
      document
        .getElementById(focusTarget.sectionId as string)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      if (focusTarget.fieldId) {
        document.getElementById(focusTarget.fieldId)?.focus({ preventScroll: true })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [open, initialized, focusTarget])

  const updateField = useCallback(
    <K extends keyof EditFormData>(key: K, value: EditFormData[K]) => {
      setForm((prev) => ({ ...prev, [key]: value }))
    },
    [],
  )

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!property) return

    const price = parseFloat(form.price)
    const areaSqm = parseFloat(form.areaSqm)

    if (!form.title.trim()) {
      toast.error('Titlul este obligatoriu')
      return
    }
    if (!form.description.trim()) {
      toast.error('Descrierea este obligatorie')
      return
    }
    if (isNaN(price) || price <= 0) {
      toast.error('Pretul trebuie sa fie un numar pozitiv')
      return
    }
    if (isNaN(areaSqm) || areaSqm <= 0) {
      toast.error('Suprafata trebuie sa fie un numar pozitiv')
      return
    }

    // Phase 104: editing a live listing must not strip it below the
    // publish gate (e.g. deleting every photo). Drafts stay free.
    if (property.status === 'PUBLISHED') {
      const gate = assessPublishGate({
        title: form.title,
        description: form.description,
        type: form.type,
        transaction: form.transaction,
        price: Number.isFinite(price) ? price : null,
        currency: form.currency,
        areaSqm: Number.isFinite(areaSqm) ? areaSqm : null,
        rooms: parseInt(form.rooms) || null,
        zone: form.zone,
        sector: form.sector,
        address: form.address,
        lat: property.lat ?? null,
        lng: property.lng ?? null,
        photoCount: form.galleryUrls.filter((url) => url.trim()).length,
        yearBuilt: form.yearBuilt !== '' ? parseInt(form.yearBuilt) : null,
        trust: validateTrustFields(form.trust).value,
        trustKnown: true,
      })
      if (!gate.canPublish) {
        toast.error('Anunțul publicat ar deveni incomplet', {
          description: gate.blockers.map((issue) => issue.message).join(' '),
        })
        return
      }
    }

    const trustValidation = validateTrustFields(form.trust)
    if (!trustValidation.ok) {
      toast.error('Verifică datele de transparență', {
        description: trustValidation.errors.join(' '),
      })
      return
    }

    setIsSaving(true)
    try {
      if (!user) {
        throw new Error('Trebuie sa fii autentificat pentru a edita proprietatea.')
      }

      await updateManagedProperty({
        propertyId: property.id,
        userId: user.id,
        values: {
          title: form.title.trim(),
          description: form.description.trim(),
          type: form.type,
          transaction: form.transaction,
          price,
          currency: form.currency,
          areaSqm,
          rooms: parseInt(form.rooms) || 0,
          bathrooms: parseInt(form.bathrooms) || 0,
          floor: form.floor !== '' ? parseInt(form.floor) : null,
          totalFloors: form.totalFloors !== '' ? parseInt(form.totalFloors) : null,
          yearBuilt: form.yearBuilt !== '' ? parseInt(form.yearBuilt) : null,
          address: form.address.trim(),
          zone: form.zone,
          sector: form.sector,
          featured: form.featured,
          galleryUrls: form.galleryUrls,
          galleryBlurUrls: form.galleryBlurUrls,
          amenities: parseAmenitiesInput(form.amenities),
        },
      })

      try {
        if (!session?.access_token) throw new Error('Sesiunea a expirat. Autentifică-te din nou.')
        await savePropertyTrustFields({
          accessToken: session.access_token,
          propertyId: property.id,
          trust: trustValidation.value,
        })
      } catch (trustError) {
        toast.warning('Anunțul a fost salvat, dar datele de transparență nu', {
          description: trustError instanceof Error ? trustError.message : 'Reîncearcă salvarea.',
        })
      }

      toast.success('Proprietate actualizata cu succes!', {
        description: `"${form.title}" a fost salvata.`,
      })
      onSaved()
      onOpenChange(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Eroare necunoscuta'
      console.error('Edit save error:', err)
      toast.error('Eroare la salvare', { description: msg })
    } finally {
      setIsSaving(false)
    }
  }

  // Compute live price/sqm for display
  const priceVal = parseFloat(form.price)
  const areaVal = parseFloat(form.areaSqm)
  const showPricePerSqm = !isNaN(priceVal) && priceVal > 0 && !isNaN(areaVal) && areaVal > 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] p-0 gap-0 overflow-hidden flex flex-col">
        {/* Header */}
        <DialogHeader className="px-6 pt-6 pb-0 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Pencil className="h-4.5 w-4.5" />
            </div>
            Editeaza Proprietatea
          </DialogTitle>
          <DialogDescription>
            Modifica detaliile proprietatii si salveaza schimbarile.
          </DialogDescription>
        </DialogHeader>

        {/* Scrollable form body */}
        {initialized && (
          <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
            <div className="max-h-[70vh] overflow-y-auto px-6 py-4 space-y-6">
              {/* ── Basic Info ── */}
              <section
                id="edit-section-basic"
                className="animate-rise-in rounded-xl border bg-muted/20 p-4 space-y-4"
              >
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Tag className="h-4 w-4 text-primary" />
                  Informatii de Baza
                </h3>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-title" className="text-xs">
                    Titlu <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="edit-title"
                    placeholder="Apartament 3 camere in Dorobanti, decomandat"
                    value={form.title}
                    onChange={(e) => updateField('title', e.target.value)}
                    className="h-10"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-description" className="text-xs">
                    Descriere <span className="text-destructive">*</span>
                  </Label>
                  <Textarea
                    id="edit-description"
                    placeholder="Descrie proprietatea detaliat..."
                    value={form.description}
                    onChange={(e) => updateField('description', e.target.value)}
                    className="min-h-[100px] resize-y text-sm"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Tip Proprietate <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      value={form.type}
                      onValueChange={(v) => updateField('type', v)}
                      required
                    >
                      <SelectTrigger className="h-10">
                        <SelectValue placeholder="Selecteaza tipul" />
                      </SelectTrigger>
                      <SelectContent>
                        {PROPERTY_TYPES.map((t) => (
                          <SelectItem key={t} value={t}>
                            {t}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Tranzactie</Label>
                    <Select
                      value={form.transaction}
                      onValueChange={(v) => updateField('transaction', v)}
                    >
                      <SelectTrigger className="h-10">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TRANSACTIONS.map((t) => (
                          <SelectItem key={t.value} value={t.value}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </section>

              {/* ── Pricing & Size ── */}
              <section
                id="edit-section-price"
                className="animate-rise-in rounded-xl border bg-muted/20 p-4 space-y-4"
                style={{ animationDelay: '40ms' }}
              >
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Euro className="h-4 w-4 text-primary" />
                  Pret si Dimensiuni
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-price" className="text-xs">
                      Pret <span className="text-destructive">*</span>
                    </Label>
                    <div className="relative">
                      <Euro className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                      <Input
                        id="edit-price"
                        type="number"
                        min="0"
                        step="1000"
                        placeholder="95000"
                        value={form.price}
                        onChange={(e) => updateField('price', e.target.value)}
                        className="pl-9 h-10 text-sm"
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Moneda</Label>
                    <Select
                      value={form.currency}
                      onValueChange={(v) => updateField('currency', v)}
                    >
                      <SelectTrigger className="h-10">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CURRENCIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-area" className="text-xs">
                      Suprafata (m²) <span className="text-destructive">*</span>
                    </Label>
                    <div className="relative">
                      <Ruler className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                      <Input
                        id="edit-area"
                        type="number"
                        min="1"
                        placeholder="75"
                        value={form.areaSqm}
                        onChange={(e) => updateField('areaSqm', e.target.value)}
                        className="pl-9 h-10 text-sm"
                        required
                      />
                    </div>
                  </div>
                </div>

                {showPricePerSqm && (
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-primary/5 border border-primary/10">
                    <span className="text-xs text-muted-foreground">Preț/m²:</span>
                    <span className="text-xs font-semibold text-primary">
                      {Math.round(priceVal / areaVal).toLocaleString('ro-RO')}{' '}
                      {form.currency}/m²
                    </span>
                  </div>
                )}
              </section>

              {/* ── Rooms & Details ── */}
              <section
                id="edit-section-details"
                className="animate-rise-in rounded-xl border bg-muted/20 p-4 space-y-4"
                style={{ animationDelay: '80ms' }}
              >
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-primary" />
                  Detalii Imobil
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-rooms" className="text-xs">
                      Camere <span className="text-destructive">*</span>
                    </Label>
                    <div className="relative">
                      <BedDouble className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                      <Input
                        id="edit-rooms"
                        type="number"
                        min="0"
                        placeholder="3"
                        value={form.rooms}
                        onChange={(e) => updateField('rooms', e.target.value)}
                        className="pl-9 h-10 text-sm"
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-bathrooms" className="text-xs">Bai</Label>
                    <div className="relative">
                      <Bath className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                      <Input
                        id="edit-bathrooms"
                        type="number"
                        min="0"
                        placeholder="1"
                        value={form.bathrooms}
                        onChange={(e) => updateField('bathrooms', e.target.value)}
                        className="pl-9 h-10 text-sm"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-floor" className="text-xs">Etaj</Label>
                    <Input
                      id="edit-floor"
                      type="number"
                      min="0"
                      placeholder="3"
                      value={form.floor}
                      onChange={(e) => updateField('floor', e.target.value)}
                      className="h-10 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-totalFloors" className="text-xs">
                      Etaje Total
                    </Label>
                    <Input
                      id="edit-totalFloors"
                      type="number"
                      min="1"
                      placeholder="8"
                      value={form.totalFloors}
                      onChange={(e) => updateField('totalFloors', e.target.value)}
                      className="h-10 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-yearBuilt" className="text-xs">
                      An Constructie
                    </Label>
                    <div className="relative">
                      <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                      <Input
                        id="edit-yearBuilt"
                        type="number"
                        min="1900"
                        max={new Date().getFullYear()}
                        placeholder="2020"
                        value={form.yearBuilt}
                        onChange={(e) => updateField('yearBuilt', e.target.value)}
                        className="pl-9 h-10 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex items-end pb-1">
                    <div className="flex items-center justify-between w-full gap-3">
                      <Label className="text-xs">Proprietate Evidentiata</Label>
                      <Switch
                        checked={form.featured}
                        onCheckedChange={(v) => updateField('featured', v)}
                        aria-label="Marcheaza ca featured"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* ── Location ── */}
              <section
                id="edit-section-location"
                className="animate-rise-in rounded-xl border bg-muted/20 p-4 space-y-4"
                style={{ animationDelay: '120ms' }}
              >
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-primary" />
                  Locatie
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Sector</Label>
                    <Select
                      value={form.sector}
                      onValueChange={(v) => updateField('sector', v)}
                    >
                      <SelectTrigger className="h-10">
                        <SelectValue placeholder="Selecteaza sectorul" />
                      </SelectTrigger>
                      <SelectContent>
                        {SECTOARE.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Zona</Label>
                    <Select
                      value={form.zone}
                      onValueChange={(v) => updateField('zone', v)}
                    >
                      <SelectTrigger className="h-10">
                        <SelectValue placeholder="Selecteaza zona" />
                      </SelectTrigger>
                      <SelectContent>
                        {ZONES.map((z) => (
                          <SelectItem key={z} value={z}>
                            {z}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-address" className="text-xs">
                    Adresa exacta
                  </Label>
                  <Input
                    id="edit-address"
                    placeholder="Str. Example nr. 10, Bl. A3, Sc. 2, Et. 4, Ap. 12"
                    value={form.address}
                    onChange={(e) => updateField('address', e.target.value)}
                    className="h-10 text-sm"
                  />
                </div>
              </section>

              {/* ── Images ── */}
              <section
                id="edit-section-images"
                className="animate-rise-in rounded-xl border bg-muted/20 p-4 space-y-4"
                style={{ animationDelay: '160ms' }}
              >
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <ImagePlus className="h-4 w-4 text-primary" />
                  Imagini ({form.galleryUrls.length})
                </h3>
                <ImageEditor
                  urls={form.galleryUrls}
                  blurUrls={form.galleryBlurUrls}
                  onChange={(urls, blurUrls) => {
                    updateField('galleryUrls', urls)
                    updateField('galleryBlurUrls', blurUrls)
                  }}
                />
              </section>

              {/* ── Facilități (Phase 43 coach) ── */}
              <section
                id="edit-section-amenities"
                className="animate-rise-in rounded-xl border bg-muted/20 p-4 space-y-4"
                style={{ animationDelay: '180ms' }}
              >
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Facilități
                </h3>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-amenities" className="text-xs">
                    Facilități, separate prin virgulă
                  </Label>
                  <Input
                    id="edit-amenities"
                    placeholder="parcare, lift, balcon, centrală proprie"
                    value={form.amenities}
                    onChange={(e) => updateField('amenities', e.target.value)}
                    className="h-10 text-sm"
                  />
                  <p className="text-xs leading-5 text-muted-foreground">
                    Scrie doar dotările reale ale proprietății. Rubrica de calitate
                    numără minimum 4 facilități salvate.
                  </p>
                </div>
              </section>

              {/* ── Transparență ── */}
              <section
                id="edit-section-trust"
                className="animate-rise-in rounded-xl border bg-muted/20 p-4 space-y-4"
                style={{ animationDelay: '200ms' }}
              >
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Transparență: comision, costuri, acte
                </h3>
                <TrustFieldsEditor
                  idPrefix="edit-trust"
                  value={form.trust}
                  onChange={(trust) => updateField('trust', trust)}
                  showRentalTerms={['INCHIRIERE', 'RENT', 'Inchiriere'].includes(form.transaction)}
                />
              </section>
            </div>

            {/* ── Footer ── */}
            <Separator />
            <DialogFooter className="px-6 py-4 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSaving}
              >
                Anuleaza
              </Button>
              <Button type="submit" disabled={isSaving} className="gap-2 min-w-[140px]">
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Se salveaza...
                  </>
                ) : (
                  <>
                    <Pencil className="h-4 w-4" />
                    Salveaza Modificarile
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
