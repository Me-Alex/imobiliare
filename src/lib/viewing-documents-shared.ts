/**
 * Shared helpers for the legacy viewing-documents pipeline, split out so
 * `viewing-documents.ts` (viewings) and `viewing-legal-documents.ts`
 * (documents + legal templates) can both use them without a cycle.
 */
export const DOCUMENT_BUCKET = 'client-documents'

export function relationRow(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return (value[0] as Record<string, unknown> | undefined) ?? null
  return value && typeof value === 'object' ? value as Record<string, unknown> : null
}

export function cleanViewingNotesForDocument(value: string | null | undefined): string {
  const notes = String(value || '').trim()
  if (!notes) return 'Fără observații.'
  if (!notes.startsWith('[ClientFlow]')) return notes

  const raw = notes.slice('[ClientFlow]'.length).trim()
  try {
    const parsed = JSON.parse(raw) as { values?: Record<string, unknown>; stageId?: string }
    const values = parsed.values || {}
    const safeDetails: string[] = []
    const addValue = (label: string, key: string) => {
      const field = values[key]
      if (typeof field === 'string' && field.trim()) safeDetails.push(`${label}: ${field.trim()}`)
      if (typeof field === 'number' && Number.isFinite(field)) safeDetails.push(`${label}: ${field}`)
      if (typeof field === 'boolean' && field) safeDetails.push(label)
    }

    addValue('Data estimata de mutare', 'moveInDate')
    addValue('Numar persoane', 'occupants')
    addValue('Animale de companie', 'hasPets')
    addValue('Tip finantare', 'financing')
    addValue('Buget maxim EUR', 'budgetMax')
    addValue('Conditii oferta', 'conditions')
    addValue('Alte detalii client', 'notes')

    return [
      'Datele personale au fost completate prin fluxul digital si sunt pastrate in dosarul securizat.',
      ...safeDetails,
    ].join('\n')
  } catch {
    return 'Datele au fost completate prin fluxul digital si sunt pastrate in dosarul securizat.'
  }
}
