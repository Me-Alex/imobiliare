'use client'

import { useEffect, useState } from 'react'
import { Download, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const INSTALL_DISMISSED_KEY = 'hqs-pwa-install-dismissed'

/**
 * Service-worker registration + honest install/update prompts
 * (Phase 8 slice 2). Production only. The install banner appears
 * only when the browser actually offers installation
 * (beforeinstallprompt) and stays dismissed once closed; the update
 * banner appears only when a new worker is waiting, and applying it
 * is the user's click — never a surprise reload.
 */
export function PwaManager() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null)

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (!('serviceWorker' in navigator)) return

    let registration: ServiceWorkerRegistration | null = null
    const onControllerChange = () => window.location.reload()

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        registration = reg
        if (reg.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(reg.waiting)
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing
          if (!installing) return
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setWaitingWorker(installing)
            }
          })
        })
      })
      .catch(() => {
        // Registration failure (unsupported/private mode) is not an
        // error worth surfacing; the site works without the worker.
      })

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      try {
        if (window.localStorage.getItem(INSTALL_DISMISSED_KEY)) return
      } catch {
        // Storage unavailable — still offer, dismissal just won't persist.
      }
      setInstallPrompt(event as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      void registration
    }
  }, [])

  if (!installPrompt && !waitingWorker) return null

  return (
    <div
      role="region"
      aria-label="Aplicație HQS Imobiliare"
      className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md rounded-lg border border-border bg-card p-4 shadow-md sm:inset-x-auto sm:right-4 lg:bottom-4"
    >
      {waitingWorker ? (
        <div className="flex items-start gap-3">
          <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Actualizare disponibilă</p>
            <p className="mt-1 text-sm text-muted-foreground">
              O versiune nouă a site-ului este pregătită. Reîncarcă atunci când îți convine.
            </p>
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                onClick={() => waitingWorker.postMessage({ type: 'SKIP_WAITING' })}
              >
                Reîncarcă acum
              </Button>
              <Button size="sm" variant="outline" onClick={() => setWaitingWorker(null)}>
                Mai târziu
              </Button>
            </div>
          </div>
        </div>
      ) : installPrompt ? (
        <div className="flex items-start gap-3">
          <Download className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Instalează HQS Imobiliare</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Acces rapid de pe ecranul principal. Anunțurile se încarcă în continuare
              de pe server, la zi — nimic nu este salvat local.
            </p>
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                onClick={async () => {
                  await installPrompt.prompt()
                  await installPrompt.userChoice
                  setInstallPrompt(null)
                }}
              >
                Instalează
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  try {
                    window.localStorage.setItem(INSTALL_DISMISSED_KEY, '1')
                  } catch {
                    // ignore
                  }
                  setInstallPrompt(null)
                }}
              >
                Nu acum
              </Button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Închide"
            className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground"
            onClick={() => setInstallPrompt(null)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  )
}
