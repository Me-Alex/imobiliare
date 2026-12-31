'use client'

import { useCallback, useEffect, useState } from 'react'
import { Keyboard } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  CONTEXT_SHORTCUTS,
  GLOBAL_SHORTCUTS,
  matchGlobalShortcut,
  parseShortcutsPreference,
  serializeShortcutsPreference,
  type KeyboardShortcut,
} from '@/lib/keyboard-shortcuts'
import { LS_KEYS } from '@/lib/constants'
import { readBrowserPreference, writeBrowserPreference } from '@/lib/storage'
import { useAppStore, type PageKey } from '@/store/use-app-store'

/** Footer (and any other) button opens the help via this event, so
 *  the help stays reachable even when single-key shortcuts are off. */
export const OPEN_SHORTCUTS_HELP_EVENT = 'hqs:open-shortcuts-help'

const NAVIGATION_SHORTCUTS: Readonly<Record<string, PageKey>> = {
  home: 'acasa',
  properties: 'proprietati',
  zones: 'zone',
  favorites: 'favorite',
}

function overlayOpen(): boolean {
  return Boolean(document.querySelector(
    '[data-slot="dialog-content"][data-state="open"], [data-slot="sheet-content"][data-state="open"], [role="dialog"], [role="menu"], [role="listbox"]',
  ))
}

function ShortcutRows({ shortcuts }: { shortcuts: readonly KeyboardShortcut[] }) {
  return (
    <ul className="divide-y divide-border">
      {shortcuts.map((shortcut) => (
        <li key={shortcut.id} className="flex items-center justify-between gap-4 py-2.5">
          <span className="text-sm">{shortcut.descriptionRo}</span>
          <kbd className="shrink-0 rounded-md border border-border bg-muted px-2 py-1 font-mono text-xs font-semibold">
            {shortcut.display}
          </kbd>
        </li>
      ))}
    </ul>
  )
}

/**
 * Global single-key shortcuts + help dialog (Phase 67). The dialog
 * renders the same registry the handler matches against, so help
 * and behaviour cannot drift apart. Shortcuts never fire while
 * typing, with Ctrl/Meta/Alt, or while a dialog/menu/listbox is
 * open, and can be disabled entirely below (persisted locally).
 */
export function KeyboardShortcutsHelp() {
  const [open, setOpen] = useState(false)
  const [enabled, setEnabled] = useState(true)
  const navigateTo = useAppStore((state) => state.navigateTo)

  useEffect(() => {
    const sync = () => setEnabled(parseShortcutsPreference(readBrowserPreference(LS_KEYS.KEYBOARD_SHORTCUTS)))
    sync()
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === LS_KEYS.KEYBOARD_SHORTCUTS) sync()
    }
    const onOpenHelp = () => setOpen(true)
    window.addEventListener('storage', onStorage)
    window.addEventListener(OPEN_SHORTCUTS_HELP_EVENT, onOpenHelp)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(OPEN_SHORTCUTS_HELP_EVENT, onOpenHelp)
    }
  }, [])

  const setEnabledPersisted = useCallback((next: boolean) => {
    writeBrowserPreference(LS_KEYS.KEYBOARD_SHORTCUTS, serializeShortcutsPreference(next))
    setEnabled(next)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const id = matchGlobalShortcut(event, {
        enabled,
        overlayOpen: overlayOpen(),
        target: event.target,
      })
      if (!id) return
      if (id === 'help') {
        event.preventDefault()
        setOpen(true)
        return
      }
      if (id === 'search') {
        const field = document.querySelector<HTMLElement>('[data-shortcut-search]')
        // No search field on this page: leave the key to the browser
        // (e.g. Firefox quick-find) instead of swallowing it.
        if (!field || field.getClientRects().length === 0) return
        event.preventDefault()
        field.focus()
        field.scrollIntoView({ block: 'center' })
        return
      }
      const page = NAVIGATION_SHORTCUTS[id]
      if (page) {
        event.preventDefault()
        navigateTo(page)
        // Keyboard navigation lands on the main landmark, not on
        // whatever button happened to hold focus on the old page.
        requestAnimationFrame(() => {
          document.getElementById('main-content')?.focus({ preventScroll: true })
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled, navigateTo])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="h-5 w-5" aria-hidden="true" />
            Scurtături de tastatură
          </DialogTitle>
          <DialogDescription>
            Scurtăturile cu o singură tastă funcționează oriunde în platformă,
            dar niciodată în timp ce scrii într-un câmp, împreună cu Ctrl, Alt
            sau Cmd, ori cât timp un dialog este deschis.
          </DialogDescription>
        </DialogHeader>

        <div>
          <h3 className="text-sm font-semibold">Oriunde în platformă</h3>
          <ShortcutRows shortcuts={GLOBAL_SHORTCUTS} />
        </div>
        <div>
          <h3 className="text-sm font-semibold">În context</h3>
          <ShortcutRows shortcuts={CONTEXT_SHORTCUTS} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-sm">
            Scurtături cu o singură tastă:{' '}
            <strong>{enabled ? 'pornite' : 'oprite'}</strong>
            {!enabled && (
              <span className="block text-xs text-muted-foreground">
                Ajutorul rămâne disponibil din butonul „Scurtături de tastatură” din subsolul paginii.
              </span>
            )}
          </p>
          <button
            type="button"
            aria-pressed={enabled}
            onClick={() => setEnabledPersisted(!enabled)}
            className="inline-flex min-h-11 items-center rounded-md border border-input px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {enabled ? 'Oprește scurtăturile' : 'Pornește scurtăturile'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
