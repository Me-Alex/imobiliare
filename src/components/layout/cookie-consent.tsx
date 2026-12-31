'use client'

import { useCallback, useSyncExternalStore } from 'react'
import { Cookie } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LS_KEYS } from '@/lib/constants'
import { readBrowserPreference, writeBrowserPreference } from '@/lib/storage'

const STORAGE_KEY = LS_KEYS.COOKIES_ACCEPTED

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback)
  return () => window.removeEventListener('storage', callback)
}

function getSnapshot() {
  return readBrowserPreference(STORAGE_KEY)
}

function getServerSnapshot() {
  return 'all' // On server, assume accepted to prevent flash
}

export function CookieConsent() {
  const accepted = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const visible = !accepted

  const handleAccept = useCallback((value: 'all' | 'necessary') => {
    writeBrowserPreference(STORAGE_KEY, value)
  }, [])

  return (
    <>
      {visible && (
        <div className="animate-slide-up-in fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 sm:inset-x-6 lg:bottom-3">
          <div className="mx-auto max-w-3xl overflow-hidden rounded-lg border border-border bg-card shadow-md">
            <div className="px-4 py-3 sm:px-5 sm:py-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Cookie className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Nu folosim cookie-uri de urmărire sau marketing. Păstrăm local, în browser, ce e necesar funcționării: sesiune, preferințe, favorite. Opțional, poți accepta statistici anonime agregate (numărători pe zi, fără identificatori și fără date personale) care ne arată unde se blochează vizitatorii.{' '}
                    <a href="/confidentialitate" className="font-medium text-foreground underline-offset-4 hover:underline">Detalii</a>
                  </p>
                </div>
                <div className="grid w-full shrink-0 gap-2 sm:flex sm:w-auto sm:items-center">
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11 w-full sm:w-auto"
                    onClick={() => handleAccept('necessary')}
                  >
                    Doar necesare
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    className="min-h-11 w-full sm:w-auto"
                    onClick={() => handleAccept('all')}
                  >
                    Accept și statisticile anonime
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
