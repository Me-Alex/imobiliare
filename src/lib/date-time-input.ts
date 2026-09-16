/** Date/time controls display wall-clock time in the user's browser timezone. */
export function formatLocalDateTimeInput(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Empty clears a deadline; invalid or non-existent local times must not become a different deadline. */
export function parseLocalDateTimeInput(value: string): string | null {
  if (!value.trim()) return null
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('Introdu o dată și o oră valide pentru termen.')
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || formatLocalDateTimeInput(date.toISOString()) !== value) {
    throw new Error('Data sau ora nu este validă în fusul tău orar. Alege alt termen.')
  }
  return date.toISOString()
}
