import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CONTEXT_SHORTCUTS,
  GLOBAL_SHORTCUTS,
  KEYBOARD_SHORTCUTS,
  isEditableTarget,
  matchGlobalShortcut,
  parseShortcutsPreference,
  serializeShortcutsPreference,
} from './keyboard-shortcuts'

const body = { tagName: 'BODY' }
const open = { enabled: true, overlayOpen: false, target: body }

describe('shortcut registry', () => {
  it('ids and global keys are unique, descriptions bilingual', () => {
    expect(new Set(KEYBOARD_SHORTCUTS.map((s) => s.id)).size).toBe(KEYBOARD_SHORTCUTS.length)
    const keys = GLOBAL_SHORTCUTS.map((s) => s.key)
    expect(keys.every(Boolean)).toBe(true)
    expect(new Set(keys).size).toBe(keys.length)
    for (const shortcut of KEYBOARD_SHORTCUTS) {
      expect(shortcut.descriptionRo.length).toBeGreaterThan(0)
      expect(shortcut.descriptionEn.length).toBeGreaterThan(0)
      expect(shortcut.display.length).toBeGreaterThan(0)
    }
    // Context shortcuts are owned by their components, never matched globally.
    expect(CONTEXT_SHORTCUTS.every((s) => s.key === undefined)).toBe(true)
  })

  it('help renders the registry and handler matches against it (no drift)', () => {
    const source = readFileSync(
      path.join(process.cwd(), 'src/components/layout/keyboard-shortcuts.tsx'),
      'utf8',
    )
    expect(source).toContain('GLOBAL_SHORTCUTS')
    expect(source).toContain('CONTEXT_SHORTCUTS')
    expect(source).toContain('matchGlobalShortcut')
    // Every global id has an action branch or navigation mapping.
    for (const shortcut of GLOBAL_SHORTCUTS) {
      expect(source).toContain(shortcut.id)
    }
  })

  it('search shortcut has real marked targets', () => {
    for (const file of [
      'src/components/marketing/hero-section.tsx',
      'src/components/property/property-filters.tsx',
    ]) {
      expect(readFileSync(path.join(process.cwd(), file), 'utf8')).toContain('data-shortcut-search')
    }
  })
})

describe('matchGlobalShortcut', () => {
  it('matches plain single keys, ? with shift', () => {
    expect(matchGlobalShortcut({ key: '?' , shiftKey: true }, open)).toBe('help')
    expect(matchGlobalShortcut({ key: '/' }, open)).toBe('search')
    expect(matchGlobalShortcut({ key: 'h' }, open)).toBe('home')
    expect(matchGlobalShortcut({ key: 'p' }, open)).toBe('properties')
    expect(matchGlobalShortcut({ key: 'z' }, open)).toBe('zones')
    expect(matchGlobalShortcut({ key: 'f' }, open)).toBe('favorites')
    expect(matchGlobalShortcut({ key: 'x' }, open)).toBeNull()
  })

  it('never fires with Ctrl/Meta/Alt, Shift+letter, repeat, or IME', () => {
    expect(matchGlobalShortcut({ key: 'h', ctrlKey: true }, open)).toBeNull()
    expect(matchGlobalShortcut({ key: 'h', metaKey: true }, open)).toBeNull()
    expect(matchGlobalShortcut({ key: 'h', altKey: true }, open)).toBeNull()
    expect(matchGlobalShortcut({ key: 'H', shiftKey: true }, open)).toBeNull()
    expect(matchGlobalShortcut({ key: 'h', repeat: true }, open)).toBeNull()
    expect(matchGlobalShortcut({ key: 'h', isComposing: true }, open)).toBeNull()
  })

  it('never fires while typing or when disabled / overlay open', () => {
    for (const target of [
      { tagName: 'INPUT' },
      { tagName: 'TEXTAREA' },
      { tagName: 'SELECT' },
      { tagName: 'DIV', isContentEditable: true },
      { tagName: 'DIV', closest: () => ({}) },
    ]) {
      expect(matchGlobalShortcut({ key: 'h' }, { ...open, target })).toBeNull()
    }
    expect(matchGlobalShortcut({ key: '?' }, { ...open, enabled: false })).toBeNull()
    expect(matchGlobalShortcut({ key: 'h' }, { ...open, overlayOpen: true })).toBeNull()
  })
})

describe('isEditableTarget / preference', () => {
  it('classifies targets structurally', () => {
    expect(isEditableTarget(null)).toBe(false)
    expect(isEditableTarget({ tagName: 'BUTTON' })).toBe(false)
    expect(isEditableTarget({ tagName: 'input' })).toBe(true)
    expect(isEditableTarget({ tagName: 'DIV', closest: () => null })).toBe(false)
  })

  it('opt-out round-trips, default on', () => {
    expect(parseShortcutsPreference(null)).toBe(true)
    expect(parseShortcutsPreference('1')).toBe(true)
    expect(parseShortcutsPreference('0')).toBe(false)
    expect(parseShortcutsPreference(serializeShortcutsPreference(false))).toBe(false)
    expect(parseShortcutsPreference(serializeShortcutsPreference(true))).toBe(true)
  })
})
