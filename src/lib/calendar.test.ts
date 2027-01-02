import { describe, expect, it } from 'vitest'
import {
  buildGoogleCalendarUrl,
  generateViewingICS,
  resolveViewingLocalStamps,
} from './calendar'

describe('calendar integration helpers', () => {
  it('formats local date and time stamps in Europe/Bucharest format', () => {
    const stamps = resolveViewingLocalStamps({
      id: 'viz-123',
      propertyTitle: 'Apartament 3 camere Floreasca',
      agentName: 'Maria Ionescu',
      date: '2026-08-26',
      startTime: '10:00',
      endTime: '11:00',
    })
    expect(stamps.dtStartLocal).toBe('20260826T100000')
    expect(stamps.dtEndLocal).toBe('20260826T110000')
  })

  it('generates RFC 5545 compliant ICS with 24h and 2h VALARM reminders', () => {
    const ics = generateViewingICS(
      {
        id: 'viz-456',
        propertyTitle: 'Vila Interbelică, Dorobanți',
        propertyAddress: 'Str. General Ioan Culcer 22, București',
        agentName: 'Andrei Popa',
        agentPhone: '+40 721 000 111',
        date: '2026-09-15',
        startTime: '14:30',
        endTime: '15:30',
        notes: 'Acces prin curtea principală',
      },
      new Date('2026-09-01T08:00:00Z'),
    )

    expect(ics).toContain('BEGIN:VCALENDAR\r\n')
    expect(ics).toContain('UID:viewing-viz-456@hqsimobiliare.ro\r\n')
    expect(ics).toContain('DTSTART;TZID=Europe/Bucharest:20260915T143000\r\n')
    expect(ics).toContain('DTEND;TZID=Europe/Bucharest:20260915T153000\r\n')
    expect(ics).toContain('SUMMARY:Vizionare HQS: Vila Interbelică\\, Dorobanți\r\n')
    expect(ics).toContain('TRIGGER:-PT24H\r\n')
    expect(ics).toContain('TRIGGER:-PT2H\r\n')
    expect(ics).toContain('END:VCALENDAR\r\n')
  })

  it('builds a Google Calendar TEMPLATE deep-link with Europe/Bucharest ctz', () => {
    const url = buildGoogleCalendarUrl({
      id: 'viz-789',
      propertyTitle: 'Penthouse Panoramic Floreasca',
      agentName: 'Maria Ionescu',
      date: '2026-10-03',
      startTime: '11:00',
      endTime: '12:00',
    })

    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe('https://calendar.google.com/calendar/render')
    expect(parsed.searchParams.get('action')).toBe('TEMPLATE')
    expect(parsed.searchParams.get('ctz')).toBe('Europe/Bucharest')
    expect(parsed.searchParams.get('dates')).toBe('20261003T110000/20261003T120000')
    expect(parsed.searchParams.get('text')).toContain('Penthouse Panoramic Floreasca')
  })
})
