'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createEmptyPropertyFormData,
  type PropertyFormData,
} from '@/lib/property-form-data'
import {
  countTransientPropertyAssets,
  loadPropertyPublicationDraft,
  savePropertyPublicationDraft,
  type PropertyPublicationDraft,
} from '@/lib/property-publication-draft'

/**
 * Draft state + autosave for PropertyForm, extracted verbatim
 * (Phase 6 slice 4). Behavior identical: 650 ms debounced save,
 * beforeunload warning while transient assets exist.
 */
export function usePropertyFormDraft(draftStorageKey?: string) {
  const [restoredDraft, setRestoredDraft] = useState<PropertyPublicationDraft | null>(() => (
    draftStorageKey ? loadPropertyPublicationDraft(draftStorageKey) : null
  ))
  const [form, setForm] = useState<PropertyFormData>(() => (
    restoredDraft?.data || createEmptyPropertyFormData()
  ))
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(restoredDraft?.savedAt || null)
  const [draftSaveError, setDraftSaveError] = useState(false)
  const skipInitialDraftSave = useRef(true)
  const transientAssetCount = countTransientPropertyAssets(form)

  useEffect(() => {
    if (!draftStorageKey) return
    if (skipInitialDraftSave.current) {
      skipInitialDraftSave.current = false
      return
    }

    const timer = window.setTimeout(() => {
      try {
        const savedDraft = savePropertyPublicationDraft(draftStorageKey, form)
        setLastSavedAt(savedDraft?.savedAt || null)
        setDraftSaveError(false)
      } catch {
        setDraftSaveError(true)
      }
    }, 650)

    return () => window.clearTimeout(timer)
  }, [draftStorageKey, form])

  useEffect(() => {
    if (transientAssetCount === 0) return

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [transientAssetCount])

  const updateField = useCallback(<K extends keyof PropertyFormData>(
    key: K,
    value: PropertyFormData[K],
  ) => {
    setForm((previous) => ({ ...previous, [key]: value }))
  }, [])

  const updateFields = useCallback((fields: Partial<PropertyFormData>) => {
    setForm((previous) => ({ ...previous, ...fields }))
  }, [])

  return {
    restoredDraft,
    setRestoredDraft,
    form,
    setForm,
    lastSavedAt,
    setLastSavedAt,
    draftSaveError,
    setDraftSaveError,
    transientAssetCount,
    updateField,
    updateFields,
  }
}
