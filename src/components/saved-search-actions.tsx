'use client'

import { useId, useState } from 'react'
import { Check, CopyPlus, Pencil, Share2, X } from 'lucide-react'
import { toast } from 'sonner'
import { v4 as uuidv4 } from 'uuid'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  ALERT_PREFERENCE_OPTIONS,
  buildSavedSearchShareUrl,
  duplicateSavedSearch,
  normalizeAlertPreference,
  normalizeSavedSearchFolder,
  normalizeSavedSearchTags,
  parseSavedSearchTagsInput,
  readSavedSearches,
  savedSearchFolderError,
  SAVED_SEARCH_FOLDER_MAX,
  setSavedSearchOrganization,
  renameSavedSearch,
  savedSearchNameError,
  savedSearchShareError,
  SAVED_SEARCH_NAME_MAX,
  setSavedSearchAlertPreference,
  updateSavedSearches,
} from '@/lib/saved-searches'
import {
  pushSavedSearchAlertPreference,
  pushSavedSearchOrganization,
  pushSavedSearchRename,
  syncSavedSearches,
} from '@/lib/shortlist-sync-client'
import type { ShortlistSyncState } from '@/lib/shortlist-sync'
import type { SavedSearch, SavedSearchAlertPreference } from '@/lib/types'
import { SavedSearchPreview } from '@/components/saved-search-preview'

interface SavedSearchActionsProps {
  search: SavedSearch
  userId: string | null
  onSyncState?: (state: ShortlistSyncState) => void
  /** Called when the preference cannot reach the database yet. */
  onAlertPreferencePending?: () => void
  /** Called when folder/tags cannot reach the database yet (Phase 52). */
  onOrganizationPending?: () => void
  /** The panel stays compact; the page shows the full preference control. */
  showAlertPreference?: boolean
  /** The page shows the folder/tags editor; the panel only lists them. */
  showOrganization?: boolean
}

/**
 * Share / duplicate / rename / alert-mode controls for one saved search
 * (Phase 23), shared by the saved-searches page and the panel.
 *
 * Sharing copies a catalog link with the filters only — name, id, alert
 * mode and check history never leave the account/browser. Rename and
 * preference changes write locally first, then push to the account row;
 * a failed push is labelled, never silently synced over (see
 * pushSavedSearchRename for why syncing after a failed rename would
 * duplicate the search).
 */
export function SavedSearchActions({
  search,
  userId,
  onSyncState,
  onAlertPreferencePending,
  onOrganizationPending,
  showAlertPreference = false,
  showOrganization = false,
}: SavedSearchActionsProps) {
  const id = useId()
  const [editing, setEditing] = useState(false)
  const [draftName, setDraftName] = useState(search.name)
  const [nameError, setNameError] = useState('')
  const [manualUrl, setManualUrl] = useState('')
  const [draftFolder, setDraftFolder] = useState(search.folder ?? '')
  const [draftTags, setDraftTags] = useState((search.tags ?? []).join(', '))
  const [organizationError, setOrganizationError] = useState('')
  const preference = normalizeAlertPreference(search.alertPreference)
  const preferenceOption = ALERT_PREFERENCE_OPTIONS.find(
    (option) => option.value === preference,
  )

  async function handleShare() {
    const url = buildSavedSearchShareUrl(search, window.location.origin)
    if (!url) {
      toast.error(savedSearchShareError(search.filters) ?? 'Căutarea nu poate fi distribuită ca link.')
      return
    }
    setManualUrl('')
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: 'Căutare de proprietăți', url })
        return
      } catch {
        // Cancelled or unavailable: do not fall through to clipboard unasked
        // when the user dismissed the sheet; a real failure still leaves
        // the copy button below reachable via a second tap on browsers
        // without the share API.
        return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copiat. Conține doar filtrele căutării, fără numele sau datele contului tău.')
    } catch {
      setManualUrl(url)
      toast.error('Link-ul nu a putut fi copiat automat. Copiază-l manual de mai jos.')
    }
  }

  function handleDuplicate() {
    try {
      let copyName = ''
      updateSavedSearches((current) => {
        const source = current.find((item) => item.id === search.id) ?? search
        const copy = duplicateSavedSearch(source, current, uuidv4(), new Date().toISOString())
        copyName = copy.name
        return [copy, ...current]
      })
      toast.success(`Căutare duplicată: „${copyName}”. Verificarea ei pornește de la zero.`)
      if (userId) {
        void syncSavedSearches(userId).then((result) => {
          onSyncState?.(result.state)
          if (result.alertPreferenceMigrationPending) onAlertPreferencePending?.()
          if (result.organizationMigrationPending) onOrganizationPending?.()
        })
      }
    } catch {
      toast.error('Căutarea nu a putut fi duplicată. Verifică stocarea browserului.')
    }
  }

  async function handleRename() {
    let current: SavedSearch[]
    try {
      current = readSavedSearches()
    } catch {
      setNameError('Căutările salvate nu pot fi citite acum.')
      return
    }
    const error = savedSearchNameError(draftName, current, search.id)
    if (error) {
      setNameError(error)
      return
    }
    try {
      updateSavedSearches((list) => renameSavedSearch(list, search.id, draftName) ?? list)
    } catch {
      setNameError('Redenumirea nu a putut fi salvată în acest browser.')
      return
    }
    setEditing(false)
    setNameError('')
    const state = await pushSavedSearchRename(userId, search.id, draftName.trim())
    if (state === 'local-only' && userId) {
      // No server row yet: uploading now carries the new name.
      const result = await syncSavedSearches(userId)
      onSyncState?.(result.state)
      if (result.alertPreferenceMigrationPending) onAlertPreferencePending?.()
      if (result.organizationMigrationPending) onOrganizationPending?.()
      toast.success('Căutare redenumită.')
    } else if (state === 'synced' || state === 'signed-out' || state === 'local-only') {
      if (state === 'synced') onSyncState?.(state)
      toast.success('Căutare redenumită.')
    } else {
      // Do not sync: the account still holds the old name and a sync
      // would upload this as a second search.
      onSyncState?.(state)
      toast.warning('Redenumită în acest browser. Contul păstrează numele vechi până la o sincronizare reușită.')
    }
  }

  async function handlePreference(next: SavedSearchAlertPreference) {
    try {
      updateSavedSearches((list) => setSavedSearchAlertPreference(list, search.id, next) ?? list)
    } catch {
      toast.error('Preferința nu a putut fi salvată în acest browser.')
      return
    }
    const state = await pushSavedSearchAlertPreference(userId, search.id, next)
    if (state === 'synced') {
      onSyncState?.(state)
      toast.success('Preferință de alertă salvată în cont.')
    } else if (state === 'migration-pending') {
      onAlertPreferencePending?.()
      toast.warning(
        'Preferință salvată în acest browser. Se aplică verificării programate după activarea ei în baza de date; până atunci verificarea se comportă ca înainte.',
      )
    } else if (state === 'local-only' && userId) {
      const result = await syncSavedSearches(userId)
      onSyncState?.(result.state)
      if (result.organizationMigrationPending) onOrganizationPending?.()
      if (result.alertPreferenceMigrationPending) {
        onAlertPreferencePending?.()
        toast.warning('Preferință salvată în acest browser; activarea în baza de date e în așteptare.')
      } else {
        toast.success('Preferință de alertă salvată.')
      }
    } else if (state === 'signed-out' || state === 'local-only') {
      toast.success('Preferință de alertă salvată în acest browser.')
    } else {
      onSyncState?.(state)
      toast.warning('Preferință salvată în acest browser; sincronizarea în cont nu a reușit acum.')
    }
  }

  async function handleOrganization() {
    const folderError = savedSearchFolderError(draftFolder)
    const parsed = parseSavedSearchTagsInput(draftTags)
    const error = folderError ?? parsed.error
    if (error) {
      setOrganizationError(error)
      return
    }
    setOrganizationError('')
    const organization = {
      ...(normalizeSavedSearchFolder(draftFolder)
        ? { folder: normalizeSavedSearchFolder(draftFolder) }
        : {}),
      tags: parsed.tags,
    }
    try {
      updateSavedSearches((list) => setSavedSearchOrganization(list, search.id, organization) ?? list)
    } catch {
      setOrganizationError('Organizarea nu a putut fi salvată în acest browser.')
      return
    }
    const state = await pushSavedSearchOrganization(userId, search.id, organization)
    if (state === 'synced') {
      onSyncState?.(state)
      toast.success('Dosar și etichete salvate în cont.')
    } else if (state === 'migration-pending') {
      onOrganizationPending?.()
      toast.warning(
        'Dosar și etichete salvate în acest browser. Se sincronizează în cont după activarea lor în baza de date.',
      )
    } else if (state === 'local-only' && userId) {
      const result = await syncSavedSearches(userId)
      onSyncState?.(result.state)
      if (result.organizationMigrationPending) {
        onOrganizationPending?.()
        toast.warning('Organizare salvată în acest browser; activarea în baza de date e în așteptare.')
      } else if (result.state === 'synced') {
        toast.success('Dosar și etichete salvate.')
      } else {
        toast.warning('Organizare salvată în acest browser; sincronizarea în cont nu a reușit acum.')
      }
    } else if (state === 'signed-out' || state === 'local-only') {
      toast.success('Dosar și etichete salvate în acest browser.')
    } else {
      onSyncState?.(state)
      toast.warning('Organizare salvată în acest browser; sincronizarea în cont nu a reușit acum.')
    }
  }

  const folder = normalizeSavedSearchFolder(search.folder)
  const tags = normalizeSavedSearchTags(search.tags)

  return (
    <div className="space-y-3">
      {editing ? (
        <div className="space-y-2">
          <Label htmlFor={`${id}-name`}>Nume nou pentru căutare</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id={`${id}-name`}
              className="min-h-11 min-w-0 flex-1"
              value={draftName}
              maxLength={SAVED_SEARCH_NAME_MAX}
              autoFocus
              aria-invalid={!!nameError}
              aria-describedby={nameError ? `${id}-name-error` : undefined}
              onChange={(event) => {
                setDraftName(event.target.value)
                setNameError('')
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void handleRename()
                if (event.key === 'Escape') setEditing(false)
              }}
            />
            <Button className="min-h-11" onClick={() => void handleRename()}>
              <Check className="size-4" aria-hidden="true" />
              Salvează numele
            </Button>
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setEditing(false)
                setDraftName(search.name)
                setNameError('')
              }}
            >
              <X className="size-4" aria-hidden="true" />
              Renunță
            </Button>
          </div>
          {nameError && (
            <p id={`${id}-name-error`} role="alert" className="text-sm text-destructive">
              {nameError}
            </p>
          )}
          <SavedSearchPreview filters={search.filters} />
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => void handleShare()}
            aria-label={`Distribuie căutarea „${search.name}” ca link cu filtrele ei`}
          >
            <Share2 className="size-4" aria-hidden="true" />
            Distribuie linkul
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            onClick={handleDuplicate}
            aria-label={`Duplică căutarea „${search.name}”`}
          >
            <CopyPlus className="size-4" aria-hidden="true" />
            Duplică
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => {
              setDraftName(search.name)
              setEditing(true)
            }}
            aria-label={`Redenumește căutarea „${search.name}”`}
          >
            <Pencil className="size-4" aria-hidden="true" />
            Redenumește
          </Button>
        </div>
      )}
      {manualUrl && (
        <div className="space-y-1">
          <Label htmlFor={`${id}-url`}>Link de distribuit (doar filtrele)</Label>
          <Input id={`${id}-url`} className="min-h-11" value={manualUrl} readOnly onFocus={(event) => event.target.select()} />
        </div>
      )}
      {showAlertPreference && (
        <div className="space-y-1">
          <Label htmlFor={`${id}-alert`}>Alertă pentru această căutare</Label>
          <select
            id={`${id}-alert`}
            className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
            value={preference}
            onChange={(event) =>
              void handlePreference(event.target.value as SavedSearchAlertPreference)
            }
          >
            {ALERT_PREFERENCE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {preferenceOption && (
            <p className="text-xs text-muted-foreground">{preferenceOption.description}</p>
          )}
        </div>
      )}
      {(folder || tags.length > 0) && (
        <p className="flex flex-wrap gap-1.5 text-xs" aria-label="Organizare">
          {folder && (
            <span className="rounded-sm border px-1.5 py-0.5 font-medium">Dosar: {folder}</span>
          )}
          {tags.map((tag) => (
            <span key={tag} className="rounded-sm bg-muted px-1.5 py-0.5">
              #{tag}
            </span>
          ))}
        </p>
      )}
      {showOrganization && (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`${id}-folder`}>Dosar (opțional)</Label>
              <Input
                id={`${id}-folder`}
                className="min-h-11"
                value={draftFolder}
                maxLength={SAVED_SEARCH_FOLDER_MAX}
                placeholder="Ex.: Investiții"
                onChange={(event) => {
                  setDraftFolder(event.target.value)
                  setOrganizationError('')
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${id}-tags`}>Etichete (separate prin virgulă)</Label>
              <Input
                id={`${id}-tags`}
                className="min-h-11"
                value={draftTags}
                placeholder="Ex.: urgent, cu curte"
                aria-invalid={!!organizationError}
                aria-describedby={organizationError ? `${id}-org-error` : undefined}
                onChange={(event) => {
                  setDraftTags(event.target.value)
                  setOrganizationError('')
                }}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Dosarul și etichetele sunt private: nu intră în linkul de distribuire și nu se trimit
            prin e-mail. Maximum 8 etichete, fiecare de maximum 24 de caractere. Lasă gol ca să
            scoți căutarea din dosar sau să-i ștergi etichetele.
          </p>
          {organizationError && (
            <p id={`${id}-org-error`} role="alert" className="text-sm text-destructive">
              {organizationError}
            </p>
          )}
          <Button variant="outline" className="min-h-11" onClick={() => void handleOrganization()}>
            Salvează organizarea
          </Button>
        </div>
      )}
    </div>
  )
}
