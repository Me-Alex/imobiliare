import { describe, expect, it } from 'vitest'
import { buildWhereClause, createD1Client, type D1Database } from './db-d1'
import { hasLegacyCrmModels } from './legacy-crm'

interface QueryCall {
  sql: string
  params: unknown[]
}

function createRecordingD1(options?: {
  onRun?: (sql: string, params: unknown[]) => void
  rowsByTable?: Record<string, Record<string, unknown>[]>
}): { d1: D1Database; calls: QueryCall[] } {
  const calls: QueryCall[] = []
  const store = options?.rowsByTable ?? {}

  const d1: D1Database = {
    prepare(sql: string) {
      let bound: unknown[] = []
      const stmt = {
        bind(...values: unknown[]) {
          bound = values
          return stmt
        },
        async all() {
          calls.push({ sql, params: bound })
          const tableMatch = sql.match(/FROM\s+([A-Za-z0-9_]+)/i)
          const table = tableMatch?.[1] || ''
          const rows = store[table] ?? []
          return { results: rows, success: true } as never
        },
        async first() {
          calls.push({ sql, params: bound })
          if (/COUNT\(\*\)/i.test(sql)) {
            const tableMatch = sql.match(/FROM\s+([A-Za-z0-9_]+)/i)
            const table = tableMatch?.[1] || ''
            return { count: (store[table] ?? []).length } as never
          }
          const tableMatch = sql.match(/FROM\s+([A-Za-z0-9_]+)/i)
          const table = tableMatch?.[1] || ''
          return ((store[table] ?? [])[0] ?? null) as never
        },
        async run() {
          calls.push({ sql, params: bound })
          options?.onRun?.(sql, bound)
          return { success: true }
        },
      }
      return stmt
    },
  }

  return { d1, calls }
}

describe('db-d1 adapter', () => {
  it('exposes all 15 Prisma models including CRM lead and offer models', () => {
    const { d1 } = createRecordingD1()
    const client = createD1Client(d1)
    expect(hasLegacyCrmModels(client)).toBe(true)
    expect(client.staffMember).toBeDefined()
    expect(client.leadActivity).toBeDefined()
    expect(client.notificationLog).toBeDefined()
  })

  it('builds top-level OR and combined gte/lte range WHERE clauses properly', () => {
    const params: unknown[] = []
    const { sql } = buildWhereClause(
      {
        status: 'PUBLISHED',
        price: { gte: 100_000, lte: 350_000 },
        OR: [
          { title: { contains: 'Floreasca' } },
          { zone: { contains: 'Floreasca' } },
        ],
      },
      params,
    )

    expect(sql).toBe('status = ?1 AND price >= ?2 AND price <= ?3 AND (title LIKE ?4 OR zone LIKE ?5)')
    expect(params).toEqual(['PUBLISHED', 100_000, 350_000, '%Floreasca%', '%Floreasca%'])
  })

  it('does not inject updatedAt on tables without an updatedAt column (NewsletterSubscription, ContactSubmission, PriceAlert)', async () => {
    const { d1, calls } = createRecordingD1()
    const client = createD1Client(d1)

    await client.newsletterSubscription.create({
      data: { email: 'client@hqsimobiliare.ro' },
    })
    await client.contactSubmission.create({
      data: {
        name: 'Ion Popescu',
        email: 'ion@exemplu.ro',
        phone: '0721123456',
        message: 'Doresc detalii despre apartament.',
      },
    })

    const insertSqls = calls.filter((c) => c.sql.startsWith('INSERT')).map((c) => c.sql)
    expect(insertSqls).toHaveLength(2)
    expect(insertSqls[0]).not.toContain('updatedAt')
    expect(insertSqls[1]).not.toContain('updatedAt')
  })

  it('maps SQLite UNIQUE constraint violations to Prisma P2002 error code', async () => {
    const { d1 } = createRecordingD1({
      onRun() {
        throw new Error('D1_ERROR: UNIQUE constraint failed: NewsletterSubscription.email')
      },
    })
    const client = createD1Client(d1)

    await expect(
      client.newsletterSubscription.create({ data: { email: 'dup@exemplu.ro' } }),
    ).rejects.toMatchObject({ code: 'P2002' })
  })

  it('creates nested LeadActivity rows when creating a Lead and preserves leading-zero phone strings', async () => {
    const { d1, calls } = createRecordingD1({
      rowsByTable: {
        Lead: [
          {
            id: 'lead-1',
            name: 'Elena Marin',
            email: 'elena@exemplu.ro',
            phone: '0722998877',
            status: 'NEW',
            priority: 'HIGH',
            propertyId: 'prop-1',
            assignedToId: 'staff-1',
          },
        ],
        Property: [{ id: 'prop-1', title: 'Vila Dorobanti', slug: 'vila-dorobanti', featured: 1 }],
        StaffMember: [{ id: 'staff-1', name: 'Andrei Agent', email: 'andrei@hqs.ro', isActive: 1 }],
        LeadActivity: [{ id: 'act-1', leadId: 'lead-1', type: 'NOTE', body: 'Creat' }],
      },
    })
    const client = createD1Client(d1)

    const created = await client.lead.create({
      data: {
        id: 'lead-1',
        name: 'Elena Marin',
        email: 'elena@exemplu.ro',
        phone: '0722998877',
        activities: {
          create: {
            type: 'NOTE',
            body: 'Lead creat din formular.',
            actorName: 'system',
          },
        },
      },
      include: {
        property: { select: { id: true, title: true, slug: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
        _count: { select: { activities: true, offers: true } },
      },
    })

    const activityInsert = calls.find((c) => c.sql.startsWith('INSERT INTO LeadActivity'))
    expect(activityInsert).toBeDefined()
    expect(created.phone).toBe('0722998877')
    expect((created.property as Record<string, unknown>)?.title).toBe('Vila Dorobanti')
    expect((created.assignedTo as Record<string, unknown>)?.name).toBe('Andrei Agent')
    expect((created._count as Record<string, number>)?.activities).toBe(1)
  })

  it('supports alertNotification model and updateMany without injecting updatedAt on tables that lack it', async () => {
    const { d1, calls } = createRecordingD1()
    const client = createD1Client(d1)

    await client.alertNotification.create({
      data: {
        email: 'client@hqsimobiliare.ro',
        alertId: '00123',
        propertyId: '00456',
        propertySlug: 'apt-1',
        kind: 'PRICE_DROP',
        title: 'Scădere preț',
        message: 'Prețul a scăzut',
        dedupeKey: '00123:00456',
      },
    })
    await client.priceAlert.update({
      where: { id: 'alert-1' },
      data: { active: false },
    })
    await client.alertNotification.updateMany({
      where: { email: 'client@hqsimobiliare.ro' },
      data: { readAt: new Date('2027-01-02T00:00:00.000Z') },
    })

    const alertInsert = calls.find((c) => c.sql.startsWith('INSERT INTO AlertNotification'))
    const priceAlertUpdate = calls.find((c) => c.sql.startsWith('UPDATE PriceAlert'))
    const alertUpdateMany = calls.find((c) => c.sql.startsWith('UPDATE AlertNotification'))
    expect(alertInsert?.sql).toContain('updatedAt')
    expect(priceAlertUpdate?.sql).not.toContain('updatedAt')
    expect(alertUpdateMany?.sql).toContain('updatedAt')
  })

  it('preserves numeric-looking strings in ID, phone, and cadastral columns', async () => {
    const { d1 } = createRecordingD1({
      rowsByTable: {
        ContactSubmission: [
          {
            id: '009876',
            name: '12345',
            email: 'test@hqsimobiliare.ro',
            phone: '0722111222',
            message: '42',
            propertyTitle: '100',
            createdAt: '2027-01-02T00:00:00.000Z',
          },
        ],
        Property: [
          {
            id: '123456',
            slug: '999',
            title: 'Apartament',
            price: '148000',
            areaSqm: '72.5',
            featured: 1,
            cadastralNumber: '204512',
            energyCertificateNumber: '00192',
          },
        ],
      },
    })
    const client = createD1Client(d1)

    const contact = await client.contactSubmission.findFirst<Record<string, unknown>>()
    expect(contact?.id).toBe('009876')
    expect(contact?.phone).toBe('0722111222')
    expect(contact?.name).toBe('12345')
    expect(contact?.message).toBe('42')

    const prop = await client.property.findFirst<Record<string, unknown>>()
    expect(prop?.id).toBe('123456')
    expect(prop?.slug).toBe('999')
    expect(prop?.price).toBe(148000)
    expect(prop?.areaSqm).toBe(72.5)
    expect(prop?.featured).toBe(true)
    expect(prop?.cadastralNumber).toBe('204512')
    expect(prop?.energyCertificateNumber).toBe('00192')
  })
})

describe('db-d1 adapter against real live D1 schema (db/migrations/0001_live_d1_schema.sql)', () => {
  it('writes and reads ContactSubmission, NewsletterSubscription, PriceAlert, AlertNotification, and NotificationLog against the live DDL', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { createRequire } = await import('node:module')
    const req = createRequire(import.meta.url)
    const { DatabaseSync } = req('node:sqlite') as typeof import('node:sqlite')

    const sqlDdl = readFileSync(
      join(process.cwd(), 'db/migrations/0001_live_d1_schema.sql'),
      'utf8',
    )
    const sqlite = new DatabaseSync(':memory:')
    sqlite.exec(sqlDdl)

    const liveD1: D1Database = {
      prepare(sql: string) {
        let params: unknown[] = []
        const stmt = {
          bind(...values: unknown[]) {
            params = values
            return stmt
          },
          async all<T>() {
            const rows = sqlite.prepare(sql).all(...(params as never[])) as Record<string, unknown>[]
            return { results: rows, success: true } as unknown as T
          },
          async first<T>() {
            const row = sqlite.prepare(sql).get(...(params as never[])) as Record<string, unknown> | undefined
            return (row ?? null) as unknown as T | null
          },
          async run() {
            const info = sqlite.prepare(sql).run(...(params as never[]))
            return { success: true, meta: { changes: Number(info.changes ?? 0) } }
          },
        }
        return stmt
      },
    }

    const client = createD1Client(liveD1)

    const contact = await client.contactSubmission.create<Record<string, unknown>>({
      data: {
        name: 'Maria Ionescu',
        email: 'maria@exemplu.ro',
        phone: '0721000111',
        message: 'Solicit o vizionare.',
        propertyTitle: 'Apartament Floreasca',
      },
    })
    expect(contact.id).toBeTruthy()
    const savedContact = await client.contactSubmission.findFirst<Record<string, unknown>>({
      where: { email: 'maria@exemplu.ro' },
    })
    expect(savedContact?.phone).toBe('0721000111')

    await client.newsletterSubscription.create({ data: { email: 'news@exemplu.ro' } })
    await expect(
      client.newsletterSubscription.create({ data: { email: 'news@exemplu.ro' } }),
    ).rejects.toMatchObject({ code: 'P2002' })

    const alert = await client.priceAlert.create<Record<string, unknown>>({
      data: { email: 'alert@exemplu.ro', zone: 'Floreasca', maxPrice: 200000, active: true },
    })
    await client.priceAlert.update({
      where: { id: String(alert.id) },
      data: { active: false },
    })
    const updatedAlert = await client.priceAlert.findUnique<Record<string, unknown>>({
      where: { id: String(alert.id) },
    })
    expect(updatedAlert?.active).toBe(false)

    await client.alertNotification.create({
      data: {
        email: 'alert@exemplu.ro',
        alertId: String(alert.id),
        propertyId: '001234',
        propertySlug: 'apt-floreasca',
        kind: 'PRICE_DROP',
        title: 'Preț redus',
        message: 'Scădere de 5%',
        dedupeKey: `${alert.id}:001234`,
      },
    })
    const markRead = await client.alertNotification.updateMany({
      where: { email: 'alert@exemplu.ro' },
      data: { readAt: new Date('2027-01-02T00:00:00.000Z') },
    })
    expect(markRead.count).toBe(1)

    await client.notificationLog.create({
      data: {
        channel: 'email',
        to: 'alert@exemplu.ro',
        subject: 'Alertă',
        body: 'Test',
      },
    })

    sqlite.close()
  })
})
