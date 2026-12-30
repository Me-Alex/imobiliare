'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  parseReducedDataPreference,
  resolveReducedData,
  serializeReducedDataPreference,
  type ReducedDataState,
} from '@/lib/accessibility'
import { LS_KEYS } from '@/lib/constants'
import { readBrowserPreference, writeBrowserPreference } from '@/lib/storage'

export interface UseReducedData extends ReducedDataState {
  /** False until the browser preference/Save-Data signal was read. */
  ready: boolean
  /** Explicit user choice, or null when following Save-Data/default. */
  manual: boolean | null
  setManual: (manual: boolean | null) => void
}

function readState(): { manual: boolean | null; saveData: boolean | undefined } {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  return {
    manual: parseReducedDataPreference(readBrowserPreference(LS_KEYS.REDUCED_DATA)),
    saveData: typeof connection?.saveData === 'boolean' ? connection.saveData : undefined,
  }
}

/**
 * Reduced-data mode (Phase 28): manual toggle wins, otherwise the
 * browser's Save-Data signal (`navigator.connection.saveData`, where
 * exposed) enables it. Stored only in this browser; synced across
 * tabs/components through the storage event that
 * `writeBrowserPreference` dispatches.
 */
export function useReducedData(): UseReducedData {
  const [ready, setReady] = useState(false)
  const [manual, setManualState] = useState<boolean | null>(null)
  const [saveData, setSaveData] = useState<boolean | undefined>(undefined)

  useEffect(() => {
    const sync = () => {
      const next = readState()
      setManualState(next.manual)
      setSaveData(next.saveData)
      setReady(true)
    }
    sync()
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === LS_KEYS.REDUCED_DATA) sync()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const setManual = useCallback((next: boolean | null) => {
    writeBrowserPreference(LS_KEYS.REDUCED_DATA, serializeReducedDataPreference(next))
    setManualState(next)
  }, [])

  return { ...resolveReducedData({ manual, saveData }), ready, manual, setManual }
}
