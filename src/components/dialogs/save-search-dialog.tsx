'use client'

import { useId, useState, type FormEvent } from 'react'
import { Bookmark, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/auth-context'
import { syncSavedSearches } from '@/lib/shortlist-sync-client'
import { useAppStore } from '@/store/use-app-store'
import { ALERT_PREFERENCE_OPTIONS, describeSavedSearch, normalizeSavedSearchFolder, parseSavedSearchTagsInput, readSavedSearches, savedSearchFilterError, savedSearchFolderError, savedSearchNameError, updateSavedSearches } from '@/lib/saved-searches'
import { toast } from 'sonner'
import { SavedSearchPreview } from '@/components/saved-search-preview'
import { v4 as uuidv4 } from 'uuid'
import type { SavedSearch, SavedSearchAlertPreference } from '@/lib/types'

interface SaveSearchDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SaveSearchDialog({ open, onOpenChange }: SaveSearchDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogClose asChild><Button variant="ghost" size="icon" className="absolute right-2 top-2 size-11" aria-label="Închide salvarea căutării"><X className="size-4" /></Button></DialogClose>
        {open && <SaveSearchForm onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

// Mount a fresh form for every opening, including openings controlled by the parent.
function SaveSearchForm({ onClose }: { onClose: () => void }) {
  const id = useId()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [nameError, setNameError] = useState(false)
  const [alertPreference, setAlertPreference] = useState<SavedSearchAlertPreference>('runner')
  const [folder, setFolder] = useState('')
  const [tags, setTags] = useState('')
  const { user } = useAuth()
  const { selectedType, selectedZone, priceRange, rooms, transaction, featuredOnly, sort, minArea, maxArea, searchQuery, virtualTourFilter, mapPolygon } = useAppStore()
  const filters: SavedSearch['filters'] = {
    selectedType, selectedZone, priceRange, priceRangeVersion: 2, rooms, transaction,
    featuredOnly, sort, minArea, maxArea, searchQuery, virtualTourFilter,
    ...(mapPolygon ? { mapPolygon } : {}),
  }
  const filterError = savedSearchFilterError(filters)
  const summary = describeSavedSearch(filters)

  function handleSave(event: FormEvent) {
    event.preventDefault()
    let existing: SavedSearch[] = []
    try { existing = readSavedSearches() } catch { existing = [] }
    const duplicateNameError = savedSearchNameError(name, existing)
    if (duplicateNameError) {
      setNameError(true)
      setError(duplicateNameError)
      document.getElementById(id)?.focus()
      return
    }
    if (filterError) return
    const parsedTags = parseSavedSearchTagsInput(tags)
    const organizationError = savedSearchFolderError(folder) ?? parsedTags.error
    if (organizationError) {
      setError(organizationError)
      return
    }
    try {
      const normalizedFolder = normalizeSavedSearchFolder(folder)
      const search: SavedSearch = {
        id: uuidv4(),
        name: name.trim(),
        filters,
        alertPreference,
        ...(normalizedFolder ? { folder: normalizedFolder } : {}),
        ...(parsedTags.tags.length ? { tags: parsedTags.tags } : {}),
        createdAt: new Date().toISOString(),
      }
      updateSavedSearches(current => [search, ...current])
      if (user) {
        void syncSavedSearches(user.id).then((result) => {
          toast.success(
            result.state === 'synced'
              ? result.alertPreferenceMigrationPending || result.organizationMigrationPending
                ? 'Căutare salvată în cont. Preferința de alertă și/sau dosarul cu etichete se aplică după activarea lor în baza de date; până atunci rămân în acest browser.'
                : 'Căutare salvată în contul tău.'
              : 'Căutare salvată în acest browser.',
          )
        })
      } else {
        toast.success('Căutare salvată în acest browser.')
      }
      onClose()
    } catch {
      setError('Căutarea nu a fost salvată. Verifică dacă browserul permite stocarea datelor și încearcă din nou. Căutările existente nu au fost modificate.')
    }
  }

  return (
    <form onSubmit={handleSave} className="min-w-0 space-y-5">
      <DialogHeader className="pr-7 text-left">
        <DialogTitle className="leading-snug">Salvează căutarea</DialogTitle>
        <DialogDescription>Revino la aceste filtre din „Căutări salvate”. Autentificat, se sincronizează în cont; altfel rămân în acest browser.</DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor={id}>Numele căutării</Label>
        <Input id={id} className="min-h-11" placeholder="Ex.: Apartament în Dorobanți" value={name} maxLength={50} autoFocus aria-invalid={nameError} aria-describedby={error ? `${id}-error` : undefined}
          onChange={event => { setName(event.target.value); setNameError(false); setError('') }} />
        <p className="text-xs text-muted-foreground">Alege un nume ușor de recunoscut. Maximum 50 de caractere.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-alert`}>Alertă pentru această căutare</Label>
        <select
          id={`${id}-alert`}
          className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
          value={alertPreference}
          onChange={event => setAlertPreference(event.target.value as SavedSearchAlertPreference)}
        >
          {ALERT_PREFERENCE_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          {ALERT_PREFERENCE_OPTIONS.find(option => option.value === alertPreference)?.description}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${id}-folder`}>Dosar (opțional)</Label>
          <Input id={`${id}-folder`} className="min-h-11" placeholder="Ex.: Investiții" maxLength={40} value={folder} onChange={event => { setFolder(event.target.value); setError('') }} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-tags`}>Etichete (opțional)</Label>
          <Input id={`${id}-tags`} className="min-h-11" placeholder="Ex.: urgent, cu curte" value={tags} onChange={event => { setTags(event.target.value); setError('') }} />
        </div>
        <p className="text-xs text-muted-foreground sm:col-span-2">Dosarul și etichetele sunt private și te ajută să organizezi căutările salvate. Maximum 8 etichete, separate prin virgulă.</p>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">Ce se salvează</p>
        <ul className="space-y-1 text-sm text-muted-foreground" aria-label="Criteriile căutării">
          {summary.map((label, index) => <li key={index} className="[overflow-wrap:anywhere]">{label}</li>)}
        </ul>
      </div>
      {!filterError && <SavedSearchPreview filters={filters} />}
      {(error || filterError) && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error || filterError}{filterError && ' Revino la filtre pentru a modifica valorile.'}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>{filterError ? 'Înapoi la filtre' : 'Anulează'}</Button>
        <Button type="submit" className="min-h-11" disabled={!!filterError}><Bookmark className="size-4" />Salvează</Button>
      </DialogFooter>
    </form>
  )
}
