'use client'

import { useCallback, useSyncExternalStore } from 'react'
import { X } from 'lucide-react'
import { LS_KEYS } from '@/lib/constants'
import { readBrowserPreference, writeBrowserPreference } from '@/lib/storage'

const STORAGE_KEY = LS_KEYS.ANNOUNCEMENT_DISMISSED

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback)
  return () => window.removeEventListener('storage', callback)
}

function getSnapshot() {
  return readBrowserPreference(STORAGE_KEY)
}

function getServerSnapshot() {
  return 'true' // On server, assume dismissed to prevent flash
}

export function AnnouncementBanner() {
  const dismissed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const visible = !dismissed

  const handleDismiss = useCallback(() => {
    writeBrowserPreference(STORAGE_KEY, 'true')
  }, [])

  if (!visible) return null

  return (
    <div className="border-b border-border bg-accent">
      <div className="relative mx-auto flex max-w-7xl items-center justify-center gap-2 px-4 py-2 sm:px-6 lg:px-8">
        <p className="pr-8 text-center text-xs text-accent-foreground sm:text-sm">
          Vinzi sau închiriezi o proprietate? Vezi serviciile pentru proprietari și pașii de publicare.{' '}
          <a href="/servicii" className="font-semibold underline underline-offset-4 hover:text-primary">
            Vezi serviciile
          </a>
        </p>
        <button
          type="button"
          onClick={handleDismiss}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-accent-foreground transition-colors hover:bg-background/60"
          aria-label="Închide anunțul"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
