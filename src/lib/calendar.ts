/**
 * Calendar integration utilities for HQS Imobiliare viewings.
 * Supports RFC 5545 (.ics) downloads (Apple Calendar, Outlook, Thunderbird)
 * and zero-OAuth Google Calendar deep-links in the Europe/Bucharest timezone.
 */

export interface CalendarViewingInput {
  id: string
  propertyTitle: string
  propertyAddress?: string | null
  agentName: string
  agentPhone?: string | null
  /** YYYY-MM-DD local Bucharest date (used by Vizionare). */
  date?: string
  /** HH:mm start time (used by Vizionare). */
  startTime?: string
  /** HH:mm end time (used by Vizionare). */
  endTime?: string
  /** ISO timestamp start (used by Appointment v2). */
  scheduledAt?: string | null
  /** ISO timestamp end (used by Appointment v2). */
  scheduledEnd?: string | null
  notes?: string | null
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatUtcTimestamp(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  )
}

function formatLocalStampFromDateAndTime(dateStr: string, timeStr: string): string {
  const cleanDate = dateStr.replace(/-/g, '').slice(0, 8)
  const [hh = '10', mm = '00'] = timeStr.split(':')
  return `${cleanDate}T${pad2(Number(hh) || 0)}${pad2(Number(mm) || 0)}00`
}

function formatBucharestLocalStamp(iso: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) {
    return '20260101T100000'
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(parsed)

  const map: Record<string, string> = {}
  for (const part of parts) {
    map[part.type] = part.value
  }
  const hour = map.hour === '24' ? '00' : (map.hour || '10')
  return `${map.year}${map.month}${map.day}T${hour}${map.minute || '00'}${map.second || '00'}`
}

export function resolveViewingLocalStamps(input: CalendarViewingInput): {
  dtStartLocal: string
  dtEndLocal: string
} {
  if (input.date && input.startTime) {
    const dtStartLocal = formatLocalStampFromDateAndTime(input.date, input.startTime)
    const dtEndLocal = input.endTime
      ? formatLocalStampFromDateAndTime(input.date, input.endTime)
      : formatLocalStampFromDateAndTime(
          input.date,
          `${pad2(((Number(input.startTime.split(':')[0]) || 10) + 1) % 24)}:${input.startTime.split(':')[1] || '00'}`,
        )
    return { dtStartLocal, dtEndLocal }
  }

  if (input.scheduledAt) {
    const startMs = new Date(input.scheduledAt).getTime()
    const endIso =
      input.scheduledEnd ||
      new Date((Number.isFinite(startMs) ? startMs : Date.now()) + 60 * 60 * 1_000).toISOString()
    return {
      dtStartLocal: formatBucharestLocalStamp(input.scheduledAt),
      dtEndLocal: formatBucharestLocalStamp(endIso),
    }
  }

  return {
    dtStartLocal: '20260101T100000',
    dtEndLocal: '20260101T110000',
  }
}

export function generateViewingICS(
  input: CalendarViewingInput,
  now: Date = new Date(),
): string {
  const { dtStartLocal, dtEndLocal } = resolveViewingLocalStamps(input)
  const summary = `Vizionare HQS: ${input.propertyTitle}`
  const location = input.propertyAddress?.trim() || `${input.propertyTitle}, București`
  const descriptionLines = [
    `Proprietate: ${input.propertyTitle}`,
    `Agent HQS Imobiliare: ${input.agentName}${input.agentPhone ? ` (${input.agentPhone})` : ''}`,
    input.notes?.trim() ? `Notițe: ${input.notes.trim()}` : null,
    'Gestionare programare: https://hqsimobiliare.ro/?page=vizionarile-mele',
  ].filter(Boolean) as string[]

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HQS Imobiliare//Vizionari//RO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:viewing-${input.id}@hqsimobiliare.ro`,
    `DTSTAMP:${formatUtcTimestamp(now)}`,
    `DTSTART;TZID=Europe/Bucharest:${dtStartLocal}`,
    `DTEND;TZID=Europe/Bucharest:${dtEndLocal}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join('\n'))}`,
    `LOCATION:${escapeIcsText(location)}`,
    'URL:https://hqsimobiliare.ro/?page=vizionarile-mele',
    'STATUS:CONFIRMED',
    'BEGIN:VALARM',
    'TRIGGER:-PT24H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Reminder 24h: ${summary}`)}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Reminder 2h: ${summary}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]

  return lines.join('\r\n') + '\r\n'
}

export function buildGoogleCalendarUrl(input: CalendarViewingInput): string {
  const { dtStartLocal, dtEndLocal } = resolveViewingLocalStamps(input)
  const title = `Vizionare HQS: ${input.propertyTitle}`
  const location = input.propertyAddress?.trim() || `${input.propertyTitle}, București`
  const details = [
    `Proprietate: ${input.propertyTitle}`,
    `Agent HQS Imobiliare: ${input.agentName}${input.agentPhone ? ` (${input.agentPhone})` : ''}`,
    input.notes?.trim() ? `Notițe: ${input.notes.trim()}` : null,
    'Detalii și documente: https://hqsimobiliare.ro/?page=vizionarile-mele',
  ]
    .filter(Boolean)
    .join('\n')

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${dtStartLocal}/${dtEndLocal}`,
    ctz: 'Europe/Bucharest',
    details,
    location,
  })

  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

export function downloadViewingICS(input: CalendarViewingInput): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const icsContent = generateViewingICS(input)
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const slug = input.propertyTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40)

  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `vizionare-${slug || input.id}.ics`
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}
