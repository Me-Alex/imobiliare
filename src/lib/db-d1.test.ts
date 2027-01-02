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
})
