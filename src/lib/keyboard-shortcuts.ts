/**
 * Keyboard shortcuts registry + matching rules (Phase 67).
 *
 * Single source of truth: the help dialog renders this registry and
 * the global handler matches against it, so the help can never list
 * a global shortcut that does not work (guard-tested). Context
 * entries describe shortcuts implemented by their own components
 * (lightbox, gallery, suggestions, dialogs, Leaflet map) — each was
 * verified in code before being listed; do not add an entry here
 * without wiring/verifying the behaviour first.
 *
 * Safety rules for single-key global shortcuts:
 * - never while typing (input/textarea/select/contentEditable or
 *   textbox/combobox/slider/spinbutton roles),
 * - never with Ctrl/Meta/Alt (browser/OS combos win), never on key
 *   repeat or during IME composition,
 * - never while a modal dialog/menu/listbox is open,
 * - user can disable them entirely (help dialog toggle, persisted
 *   in this browser); the footer button still opens the help.
 */

export type ShortcutScope = 'global' | 'context'

export interface KeyboardShortcut {
  id: string
  /** Human key label shown in help, e.g. "?" or "← / →". */
  display: string
  /** `KeyboardEvent.key` value for global matching (lowercase). */
  key?: string
  scope: ShortcutScope
  descriptionRo: string
  descriptionEn: string
}

export const KEYBOARD_SHORTCUTS: readonly KeyboardShortcut[] = [
  // ── Global (implemented by KeyboardShortcutsHelp) ──
  { id: 'help', display: '?', key: '?', scope: 'global', descriptionRo: 'Deschide ajutorul pentru scurtături de tastatură', descriptionEn: 'Open keyboard shortcuts help' },
  { id: 'search', display: '/', key: '/', scope: 'global', descriptionRo: 'Mergi la câmpul de căutare, când pagina are unul', descriptionEn: 'Go to the search field, when the page has one' },
  { id: 'home', display: 'H', key: 'h', scope: 'global', descriptionRo: 'Mergi la pagina principală', descriptionEn: 'Go to the home page' },
  { id: 'properties', display: 'P', key: 'p', scope: 'global', descriptionRo: 'Mergi la proprietăți', descriptionEn: 'Go to properties' },
  { id: 'zones', display: 'Z', key: 'z', scope: 'global', descriptionRo: 'Mergi la zone', descriptionEn: 'Go to zones' },
  { id: 'favorites', display: 'F', key: 'f', scope: 'global', descriptionRo: 'Mergi la favorite', descriptionEn: 'Go to favorites' },
  // ── Context (implemented by the named component) ──
  { id: 'lightbox-arrows', display: '← / →', scope: 'context', descriptionRo: 'În galeria foto mărită: fotografia anterioară / următoare', descriptionEn: 'In the enlarged photo gallery: previous / next photo' },
  { id: 'lightbox-escape', display: 'Esc', scope: 'context', descriptionRo: 'În galeria foto mărită: ieși din zoom, apoi închide galeria', descriptionEn: 'In the enlarged photo gallery: exit zoom, then close the gallery' },
  { id: 'gallery-arrows', display: '← / →', scope: 'context', descriptionRo: 'Cu focalizarea în galeria proprietății: fotografia anterioară / următoare', descriptionEn: 'With focus inside the property gallery: previous / next photo' },
  { id: 'suggestions', display: '↑ / ↓, Enter, Esc', scope: 'context', descriptionRo: 'În căutarea de pe pagina principală: alege o sugestie, confirmă sau închide lista', descriptionEn: 'In home-page search: choose a suggestion, confirm, or close the list' },
  { id: 'dialog-escape', display: 'Esc', scope: 'context', descriptionRo: 'În dialoguri și panouri: închide și revine la elementul care le-a deschis', descriptionEn: 'In dialogs and panels: close and return to the element that opened them' },
  { id: 'map-keys', display: '← ↑ ↓ →, + / −', scope: 'context', descriptionRo: 'Cu focalizarea pe hartă: săgețile deplasează harta, + și − schimbă zoomul', descriptionEn: 'With focus on the map: arrows pan the map, + and − change zoom' },
]

export const GLOBAL_SHORTCUTS: readonly KeyboardShortcut[] =
  KEYBOARD_SHORTCUTS.filter((shortcut) => shortcut.scope === 'global')

export const CONTEXT_SHORTCUTS: readonly KeyboardShortcut[] =
  KEYBOARD_SHORTCUTS.filter((shortcut) => shortcut.scope === 'context')

/** Stored opt-out: '0' = disabled, '1' = enabled, else default on. */
export function parseShortcutsPreference(raw: string | null | undefined): boolean {
  return raw !== '0'
}

export function serializeShortcutsPreference(enabled: boolean): string {
  return enabled ? '1' : '0'
}

export interface ShortcutEventLike {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  repeat?: boolean
  isComposing?: boolean
}

interface EditableTargetLike {
  tagName?: unknown
  isContentEditable?: unknown
  closest?: unknown
}

/**
 * True when the event target is a place where single keys mean
 * typing or value adjustment, so global shortcuts must not fire.
 */
export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false
  const candidate = target as EditableTargetLike
  const tag = typeof candidate.tagName === 'string' ? candidate.tagName.toUpperCase() : ''
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (candidate.isContentEditable === true) return true
  if (typeof candidate.closest === 'function') {
    const closest = candidate.closest as (selector: string) => unknown
    try {
      return Boolean(closest.call(
        target,
        '[contenteditable="true"], [role="textbox"], [role="combobox"], [role="slider"], [role="spinbutton"]',
      ))
    } catch {
      return false
    }
  }
  return false
}

export interface ShortcutMatchContext {
  enabled: boolean
  /** A modal dialog / menu / listbox is open: globals stay silent. */
  overlayOpen: boolean
  target: unknown
}

/**
 * Resolve a keydown to a global shortcut id, or null when it must
 * not fire. Shift is allowed only for "?" (which needs Shift on
 * most layouts); Shift+letter stays ordinary typing/selection.
 */
export function matchGlobalShortcut(
  event: ShortcutEventLike,
  context: ShortcutMatchContext,
): string | null {
  if (!context.enabled || context.overlayOpen) return null
  if (event.ctrlKey || event.metaKey || event.altKey) return null
  if (event.repeat || event.isComposing) return null
  if (isEditableTarget(context.target)) return null
  const key = event.key.toLowerCase()
  if (event.shiftKey && key !== '?') return null
  const shortcut = GLOBAL_SHORTCUTS.find((entry) => entry.key === key)
  return shortcut ? shortcut.id : null
}
