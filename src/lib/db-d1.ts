/**
 * Cloudflare D1 Database Adapter
 * Provides a Prisma-compatible API for Cloudflare Edge Runtime across all 15 schema models.
 */

type D1Result<T = Record<string, unknown>> = {
  results: T[]
  success: boolean
  meta?: { changes?: number; duration?: number }
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  all<T = D1Result>(): Promise<T>
  first<T = Record<string, unknown>>(): Promise<T | null>
  run(): Promise<unknown>
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement
}

interface TableMeta {
  hasCreatedAt: boolean
  hasUpdatedAt: boolean
  booleans: readonly string[]
}

const TABLE_META: Record<string, TableMeta> = {
  User: { hasCreatedAt: true, hasUpdatedAt: true, booleans: [] },
  Post: { hasCreatedAt: true, hasUpdatedAt: true, booleans: ['published'] },
  Property: { hasCreatedAt: true, hasUpdatedAt: true, booleans: ['featured'] },
  PropertyAnalytics: { hasCreatedAt: false, hasUpdatedAt: false, booleans: [] },
  MarketData: { hasCreatedAt: false, hasUpdatedAt: false, booleans: [] },
  Zone: { hasCreatedAt: true, hasUpdatedAt: false, booleans: [] },
  ContactSubmission: { hasCreatedAt: true, hasUpdatedAt: false, booleans: [] },
  NewsletterSubscription: { hasCreatedAt: true, hasUpdatedAt: false, booleans: [] },
  PriceAlert: { hasCreatedAt: true, hasUpdatedAt: false, booleans: ['active'] },
  Vizionare: { hasCreatedAt: true, hasUpdatedAt: true, booleans: [] },
  UserProfile: { hasCreatedAt: true, hasUpdatedAt: true, booleans: [] },
  StaffMember: { hasCreatedAt: true, hasUpdatedAt: true, booleans: ['isActive'] },
  Lead: { hasCreatedAt: true, hasUpdatedAt: true, booleans: [] },
  LeadActivity: { hasCreatedAt: true, hasUpdatedAt: false, booleans: [] },
  Offer: { hasCreatedAt: true, hasUpdatedAt: true, booleans: [] },
  AlertNotification: { hasCreatedAt: true, hasUpdatedAt: true, booleans: [] },
  NotificationLog: { hasCreatedAt: true, hasUpdatedAt: true, booleans: [] },
}

type RelationSpec =
  | { kind: 'many'; table: string; fk: string }
  | { kind: 'belongsTo'; table: string; localKey: string }

const RELATIONS: Record<string, Record<string, RelationSpec>> = {
  Property: {
    analytics: { kind: 'many', table: 'PropertyAnalytics', fk: 'propertyId' },
    leads: { kind: 'many', table: 'Lead', fk: 'propertyId' },
    offers: { kind: 'many', table: 'Offer', fk: 'propertyId' },
  },
  StaffMember: {
    leads: { kind: 'many', table: 'Lead', fk: 'assignedToId' },
    offers: { kind: 'many', table: 'Offer', fk: 'agentId' },
  },
  Lead: {
    property: { kind: 'belongsTo', table: 'Property', localKey: 'propertyId' },
    assignedTo: { kind: 'belongsTo', table: 'StaffMember', localKey: 'assignedToId' },
    activities: { kind: 'many', table: 'LeadActivity', fk: 'leadId' },
    offers: { kind: 'many', table: 'Offer', fk: 'leadId' },
  },
  LeadActivity: {
    lead: { kind: 'belongsTo', table: 'Lead', localKey: 'leadId' },
  },
  Offer: {
    property: { kind: 'belongsTo', table: 'Property', localKey: 'propertyId' },
    lead: { kind: 'belongsTo', table: 'Lead', localKey: 'leadId' },
    agent: { kind: 'belongsTo', table: 'StaffMember', localKey: 'agentId' },
    parentOffer: { kind: 'belongsTo', table: 'Offer', localKey: 'parentOfferId' },
    counterOffers: { kind: 'many', table: 'Offer', fk: 'parentOfferId' },
  },
}

const STRING_ONLY_COLUMNS = new Set([
  'id',
  'slug',
  'email',
  'buyerEmail',
  'userEmail',
  'phone',
  'buyerPhone',
  'title',
  'propertyTitle',
  'name',
  'buyerName',
  'userName',
  'staffName',
  'actorName',
  'fullName',
  'description',
  'notes',
  'body',
  'message',
  'conditions',
  'responseNote',
  'lostReason',
  'address',
  'zone',
  'propertyZone',
  'sector',
  'city',
  'week',
  'date',
  'startTime',
  'endTime',
  'to',
  'dedupeKey',
  'alertId',
  'propertyId',
  'propertySlug',
  'userId',
  'leadId',
  'agentId',
  'assignedToId',
  'clientUserId',
  'buyerUserId',
  'authorId',
  'parentOfferId',
  'cadastralNumber',
  'energyCertificateNumber',
])

function toBindParam(value: unknown): unknown {
  if (value === undefined || value === null) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (value instanceof Date) return value.toISOString()
  return value
}

function normalizeDbError(error: unknown): never {
  if (error instanceof Error) {
    const msg = error.message || ''
    if (/UNIQUE constraint failed/i.test(msg)) {
      ;(error as Error & { code?: string }).code = 'P2002'
    } else if (/FOREIGN KEY constraint failed/i.test(msg)) {
      ;(error as Error & { code?: string }).code = 'P2003'
    }
  }
  throw error
}

function deserializeRow<T>(row: Record<string, unknown>, tableName?: string): T {
  const meta = tableName ? TABLE_META[tableName] : undefined
  const boolSet = new Set(meta?.booleans ?? [])
  const result: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(row)) {
    if (value === null || value === undefined) {
      result[key] = null
    } else if (boolSet.has(key)) {
      result[key] = value === true || value === 1 || value === '1'
    } else if (
      typeof value === 'string' &&
      !STRING_ONLY_COLUMNS.has(key) &&
      /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)
    ) {
      result[key] = Number(value)
    } else {
      result[key] = value
    }
  }
  return result as T
}

function pickSelectedColumns(
  row: Record<string, unknown>,
  select?: Record<string, boolean>,
): Record<string, unknown> {
  if (!select) return row
  const picked: Record<string, unknown> = {}
  for (const [col, enabled] of Object.entries(select)) {
    if (enabled && col in row) picked[col] = row[col]
  }
  return picked
}

type WhereClause = Record<string, unknown>

export function buildWhereClause(
  where: WhereClause,
  params: unknown[],
): { sql: string; params: unknown[] } {
  if (!where || Object.keys(where).length === 0) return { sql: '', params }

  const conditions: string[] = []

  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue

    if (key === 'OR' && Array.isArray(value)) {
      const sub = (value as WhereClause[])
        .map((w) => buildWhereClause(w, params).sql)
        .filter(Boolean)
      if (sub.length > 0) {
        conditions.push(`(${sub.join(' OR ')})`)
      }
      continue
    }

    if (key === 'AND' && Array.isArray(value)) {
      const sub = (value as WhereClause[])
        .map((w) => buildWhereClause(w, params).sql)
        .filter(Boolean)
      if (sub.length > 0) {
        conditions.push(`(${sub.join(' AND ')})`)
      }
      continue
    }

    if (key === 'NOT' && typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const sub = buildWhereClause(value as WhereClause, params).sql
      if (sub) conditions.push(`NOT (${sub})`)
      continue
    }

    if (value instanceof Date) {
      params.push(value.toISOString())
      conditions.push(`${key} = ?${params.length}`)
      continue
    }

    if (typeof value === 'object' && value !== null) {
      const ops = value as Record<string, unknown>

      if ('contains' in ops && ops.contains !== undefined) {
        params.push(`%${ops.contains}%`)
        conditions.push(`${key} LIKE ?${params.length}`)
      } else if ('startsWith' in ops && ops.startsWith !== undefined) {
        params.push(`${ops.startsWith}%`)
        conditions.push(`${key} LIKE ?${params.length}`)
      } else if ('endsWith' in ops && ops.endsWith !== undefined) {
        params.push(`%${ops.endsWith}`)
        conditions.push(`${key} LIKE ?${params.length}`)
      } else if ('in' in ops && Array.isArray(ops.in)) {
        const values = ops.in
        if (values.length === 0) {
          conditions.push('1 = 0')
        } else {
          const placeholders = values.map((v) => {
            params.push(toBindParam(v))
            return `?${params.length}`
          })
          conditions.push(`${key} IN (${placeholders.join(', ')})`)
        }
      } else if ('notIn' in ops && Array.isArray(ops.notIn)) {
        const values = ops.notIn
        if (values.length > 0) {
          const placeholders = values.map((v) => {
            params.push(toBindParam(v))
            return `?${params.length}`
          })
          conditions.push(`${key} NOT IN (${placeholders.join(', ')})`)
        }
      } else {
        let matchedRangeOrEq = false
        if ('gte' in ops && ops.gte !== undefined) {
          params.push(toBindParam(ops.gte))
          conditions.push(`${key} >= ?${params.length}`)
          matchedRangeOrEq = true
        }
        if ('lte' in ops && ops.lte !== undefined) {
          params.push(toBindParam(ops.lte))
          conditions.push(`${key} <= ?${params.length}`)
          matchedRangeOrEq = true
        }
        if ('gt' in ops && ops.gt !== undefined) {
          params.push(toBindParam(ops.gt))
          conditions.push(`${key} > ?${params.length}`)
          matchedRangeOrEq = true
        }
        if ('lt' in ops && ops.lt !== undefined) {
          params.push(toBindParam(ops.lt))
          conditions.push(`${key} < ?${params.length}`)
          matchedRangeOrEq = true
        }
        if ('not' in ops && ops.not !== undefined) {
          if (ops.not === null) {
            conditions.push(`${key} IS NOT NULL`)
          } else {
            params.push(toBindParam(ops.not))
            conditions.push(`${key} != ?${params.length}`)
          }
          matchedRangeOrEq = true
        }
        if ('equals' in ops && ops.equals !== undefined) {
          if (ops.equals === null) {
            conditions.push(`${key} IS NULL`)
          } else {
            params.push(toBindParam(ops.equals))
            conditions.push(`${key} = ?${params.length}`)
          }
          matchedRangeOrEq = true
        }

        if (!matchedRangeOrEq) {
          if ('AND' in ops && Array.isArray(ops.AND)) {
            const sub = (ops.AND as WhereClause[])
              .map((w) => buildWhereClause(w, params).sql)
              .filter(Boolean)
            if (sub.length > 0) conditions.push(`(${sub.join(' AND ')})`)
          } else if ('OR' in ops && Array.isArray(ops.OR)) {
            const sub = (ops.OR as WhereClause[])
              .map((w) => buildWhereClause(w, params).sql)
              .filter(Boolean)
            if (sub.length > 0) conditions.push(`(${sub.join(' OR ')})`)
          }
        }
      }
    } else if (value === null) {
      conditions.push(`${key} IS NULL`)
    } else {
      params.push(toBindParam(value))
      conditions.push(`${key} = ?${params.length}`)
    }
  }

  return { sql: conditions.join(' AND '), params }
}

function buildOrderByClause(orderBy: unknown): string {
  if (!orderBy) return ''
  if (typeof orderBy === 'string') return `ORDER BY ${orderBy}`

  const orders = Array.isArray(orderBy) ? orderBy : [orderBy]
  const clauses = orders
    .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
    .map((o) => {
      const [field, dir] = Object.entries(o)[0] as [string, unknown]
      return `${field} ${dir === 'desc' ? 'DESC' : 'ASC'}`
    })
  return clauses.length > 0 ? `ORDER BY ${clauses.join(', ')}` : ''
}

type QueryOptions = {
  where?: WhereClause
  orderBy?: unknown
  take?: number
  skip?: number
  select?: Record<string, boolean>
  include?: Record<string, unknown>
  distinct?: string[]
}

type AggregateOptions = {
  _avg?: Record<string, boolean>
  _count?: true | Record<string, boolean> | { _all: boolean }
  _min?: Record<string, boolean>
  _max?: Record<string, boolean>
  _sum?: Record<string, boolean>
  where?: WhereClause
}

type GroupByOptions = {
  by: string[]
  _avg?: Record<string, boolean>
  _count?: true | Record<string, boolean> | { _all: boolean }
  _min?: Record<string, boolean>
  _max?: Record<string, boolean>
  _sum?: Record<string, boolean>
  where?: WhereClause
  orderBy?: unknown
  having?: WhereClause
  take?: number
}

function createModelAdapter(tableName: string, d1: D1Database) {
  const tableMeta = TABLE_META[tableName] ?? {
    hasCreatedAt: true,
    hasUpdatedAt: false,
    booleans: [],
  }
  const tableRelations = RELATIONS[tableName] ?? {}

  async function insertNestedRelation(
    parentId: string,
    relName: string,
    nestedPayload: unknown,
  ): Promise<void> {
    const relSpec = tableRelations[relName]
    if (!relSpec || relSpec.kind !== 'many') return
    if (!nestedPayload || typeof nestedPayload !== 'object') return

    const createPayload = (nestedPayload as { create?: unknown }).create
    if (!createPayload) return

    const items = Array.isArray(createPayload) ? createPayload : [createPayload]
    const childAdapter = createModelAdapter(relSpec.table, d1)

    for (const item of items) {
      if (item && typeof item === 'object') {
        await childAdapter.create({
          data: {
            ...(item as Record<string, unknown>),
            [relSpec.fk]: parentId,
          },
        })
      }
    }
  }

  async function applyIncludes(
    row: Record<string, unknown>,
    includes: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const result = { ...row }
    const parentId = row.id as string | undefined

    for (const [relationName, relOptions] of Object.entries(includes)) {
      if (!relOptions) continue

      if (relationName === '_count' && parentId) {
        const countSelect =
          typeof relOptions === 'object' && relOptions !== null && 'select' in relOptions
            ? ((relOptions as { select?: Record<string, boolean> }).select ?? {})
            : {}
        const counts: Record<string, number> = {}
        for (const [countRelName, enabled] of Object.entries(countSelect)) {
          if (!enabled) continue
          const spec = tableRelations[countRelName]
          if (spec && spec.kind === 'many') {
            const cntRow = await d1
              .prepare(`SELECT COUNT(*) as count FROM ${spec.table} WHERE ${spec.fk} = ?1`)
              .bind(parentId)
              .first<{ count: number }>()
            counts[countRelName] = Number(cntRow?.count || 0)
          }
        }
        result._count = counts
        continue
      }

      const spec = tableRelations[relationName]
      const relOpts = (
        typeof relOptions === 'object' && relOptions !== null ? relOptions : {}
      ) as QueryOptions

      if (spec?.kind === 'belongsTo') {
        const fkVal = row[spec.localKey]
        if (!fkVal) {
          result[relationName] = null
          continue
        }
        const targetRow = await d1
          .prepare(`SELECT * FROM ${spec.table} WHERE id = ?1 LIMIT 1`)
          .bind(toBindParam(fkVal))
          .first<Record<string, unknown>>()
        if (!targetRow) {
          result[relationName] = null
        } else {
          const deserialized = deserializeRow<Record<string, unknown>>(targetRow, spec.table)
          result[relationName] = pickSelectedColumns(deserialized, relOpts.select)
        }
        continue
      }

      if (!parentId) continue
      const targetTable = spec?.kind === 'many' ? spec.table : relationName
      const fkColumn = spec?.kind === 'many' ? spec.fk : `${tableName === 'Property' ? 'propertyId' : 'id'}`

      const params: unknown[] = [parentId]
      let sql = `SELECT * FROM ${targetTable} WHERE ${fkColumn} = ?1`
      if (relOpts.where) {
        const sub = buildWhereClause(relOpts.where, params)
        if (sub.sql) sql += ` AND (${sub.sql})`
      }
      if (relOpts.orderBy) sql += ' ' + buildOrderByClause(relOpts.orderBy)
      if (relOpts.take) sql += ` LIMIT ${relOpts.take}`

      const relResult = await d1.prepare(sql).bind(...params).all<D1Result>()
      result[relationName] = (relResult.results || []).map((r) => {
        const deserialized = deserializeRow<Record<string, unknown>>(r, targetTable)
        return pickSelectedColumns(deserialized, relOpts.select)
      })
    }

    return result
  }

  return {
    async findMany<T extends Record<string, unknown> = Record<string, unknown>>(
      options: QueryOptions = {},
    ): Promise<T[]> {
      const params: unknown[] = []
      let sql = 'SELECT '

      if (options.select) {
        const cols = Object.entries(options.select)
          .filter(([, v]) => v)
          .map(([k]) => k)
        sql += cols.length > 0 ? cols.join(', ') : '*'
      } else {
        sql += '*'
      }

      sql += ` FROM ${tableName}`

      if (options.where) {
        const { sql: whereSql } = buildWhereClause(options.where, params)
        if (whereSql) sql += ` WHERE ${whereSql}`
      }

      if (options.orderBy) {
        sql += ' ' + buildOrderByClause(options.orderBy)
      }

      if (options.take) sql += ` LIMIT ${options.take}`
      if (options.skip) sql += ` OFFSET ${options.skip}`

      const result = await d1.prepare(sql).bind(...params).all<D1Result<T>>()
      let rows = (result.results || []).map((r) => deserializeRow<T>(r, tableName))

      if (options.include) {
        rows = (await Promise.all(
          rows.map((row) => applyIncludes(row as Record<string, unknown>, options.include!)),
        )) as T[]
      }

      return rows
    },

    async findFirst<T extends Record<string, unknown> = Record<string, unknown>>(
      options: QueryOptions = {},
    ): Promise<T | null> {
      const results = await this.findMany<T>({ ...options, take: 1 })
      return results[0] || null
    },

    async findUnique<T extends Record<string, unknown> = Record<string, unknown>>(options: {
      where: WhereClause
      select?: Record<string, boolean>
      include?: Record<string, unknown>
    }): Promise<T | null> {
      const params: unknown[] = []
      let selectCols = '*'
      if (options.select) {
        const cols = Object.entries(options.select)
          .filter(([, v]) => v)
          .map(([k]) => k)
        if (cols.length > 0) selectCols = cols.join(', ')
      }

      let sql = `SELECT ${selectCols} FROM ${tableName} WHERE `
      const conditions: string[] = []
      for (const [key, value] of Object.entries(options.where)) {
        params.push(toBindParam(value))
        conditions.push(`${key} = ?${params.length}`)
      }
      sql += conditions.join(' AND ') + ' LIMIT 1'

      const result = await d1.prepare(sql).bind(...params).all<D1Result<T>>()
      const rows = (result.results || []).map((r) => deserializeRow<T>(r, tableName))
      let row = rows[0] || null

      if (row && options.include) {
        row = (await applyIncludes(row as Record<string, unknown>, options.include)) as T
      }

      return row
    },

    async create<T extends Record<string, unknown> = Record<string, unknown>>(options: {
      data: Record<string, unknown>
      include?: Record<string, unknown>
      select?: Record<string, boolean>
    }): Promise<T> {
      const scalarEntries: Array<[string, unknown]> = []
      const nestedEntries: Array<[string, unknown]> = []

      for (const [key, value] of Object.entries(options.data)) {
        if (key in tableRelations && typeof value === 'object' && value !== null && !(value instanceof Date)) {
          nestedEntries.push([key, value])
        } else if (value !== undefined) {
          scalarEntries.push([key, value])
        }
      }

      const keys = scalarEntries.map(([k]) => k)
      const values = scalarEntries.map(([, v]) => toBindParam(v))
      const id = (options.data.id as string | undefined) || crypto.randomUUID()
      const nowIso = new Date().toISOString()

      if (!keys.includes('id')) {
        keys.push('id')
        values.push(id)
      }
      if (tableMeta.hasCreatedAt && !keys.includes('createdAt')) {
        keys.push('createdAt')
        values.push(nowIso)
      }
      if (tableMeta.hasUpdatedAt && !keys.includes('updatedAt')) {
        keys.push('updatedAt')
        values.push(nowIso)
      }

      const placeholders = keys.map((_, i) => `?${i + 1}`)
      const sql = `INSERT INTO ${tableName} (${keys.map((k) => `"${k}"`).join(', ')}) VALUES (${placeholders.join(', ')})`

      try {
        await d1.prepare(sql).bind(...values).run()
      } catch (error) {
        normalizeDbError(error)
      }

      for (const [relName, payload] of nestedEntries) {
        await insertNestedRelation(id, relName, payload)
      }

      const created = await this.findUnique<T>({
        where: { id },
        select: options.select,
        include: options.include,
      })

      if (created) return created

      const fallbackObj: Record<string, unknown> = { id }
      keys.forEach((k, idx) => {
        fallbackObj[k] = values[idx]
      })
      return deserializeRow<T>(fallbackObj, tableName)
    },

    async update<T extends Record<string, unknown> = Record<string, unknown>>(options: {
      where: WhereClause
      data: Record<string, unknown>
      include?: Record<string, unknown>
      select?: Record<string, boolean>
    }): Promise<T | null> {
      const setKeys: string[] = []
      const setValues: unknown[] = []
      const nestedEntries: Array<[string, unknown]> = []

      for (const [key, value] of Object.entries(options.data)) {
        if (key in tableRelations && typeof value === 'object' && value !== null && !(value instanceof Date)) {
          nestedEntries.push([key, value])
        } else if (value !== undefined) {
          setKeys.push(key)
          setValues.push(toBindParam(value))
        }
      }

      if (tableMeta.hasUpdatedAt && !setKeys.includes('updatedAt')) {
        setKeys.push('updatedAt')
        setValues.push(new Date().toISOString())
      }

      if (setKeys.length > 0) {
        const params: unknown[] = [...setValues]
        let sql = `UPDATE ${tableName} SET `
        sql += setKeys.map((k, i) => `"${k}" = ?${i + 1}`).join(', ')

        const conditions: string[] = []
        for (const [key, value] of Object.entries(options.where)) {
          params.push(toBindParam(value))
          conditions.push(`${key} = ?${params.length}`)
        }
        sql += ` WHERE ${conditions.join(' AND ')}`

        try {
          await d1.prepare(sql).bind(...params).run()
        } catch (error) {
          normalizeDbError(error)
        }
      }

      const targetId = typeof options.where.id === 'string' ? options.where.id : undefined
      if (targetId && nestedEntries.length > 0) {
        for (const [relName, payload] of nestedEntries) {
          await insertNestedRelation(targetId, relName, payload)
        }
      }

      return this.findUnique<T>({
        where: options.where,
        select: options.select,
        include: options.include,
      })
    },

    async delete(options: { where: WhereClause }): Promise<void> {
      const params: unknown[] = []
      let sql = `DELETE FROM ${tableName} WHERE `

      const conditions: string[] = []
      for (const [key, value] of Object.entries(options.where)) {
        params.push(toBindParam(value))
        conditions.push(`${key} = ?${params.length}`)
      }
      sql += conditions.join(' AND ')

      if (tableName === 'Lead' && typeof options.where.id === 'string') {
        await d1.prepare('DELETE FROM LeadActivity WHERE leadId = ?1').bind(options.where.id).run()
      }

      await d1.prepare(sql).bind(...params).run()
    },

    async updateMany(options: {
      where?: WhereClause
      data: Record<string, unknown>
    }): Promise<{ count: number }> {
      const setKeys = Object.keys(options.data)
      const setValues = Object.values(options.data).map(toBindParam)
      if (TABLE_META[tableName]?.hasUpdatedAt && !setKeys.includes('updatedAt')) {
        setKeys.push('updatedAt')
        setValues.push(new Date().toISOString())
      }

      const params: unknown[] = [...setValues]
      let sql = `UPDATE ${tableName} SET `
      sql += setKeys.map((k, i) => `"${k}" = ?${i + 1}`).join(', ')

      if (options.where) {
        const { sql: whereSql } = buildWhereClause(options.where, params)
        if (whereSql) sql += ` WHERE ${whereSql}`
      }

      const result = (await d1.prepare(sql).bind(...params).run()) as {
        meta?: { changes?: number }
      } | null
      return { count: result?.meta?.changes ?? 0 }
    },

    async deleteMany(options: { where?: WhereClause } = {}): Promise<{ count: number }> {
      const params: unknown[] = []
      let sql = `DELETE FROM ${tableName}`
      if (options.where) {
        const { sql: whereSql } = buildWhereClause(options.where, params)
        if (whereSql) sql += ` WHERE ${whereSql}`
      }
      await d1.prepare(sql).bind(...params).run()
      return { count: 0 }
    },

    async count(options: { where?: WhereClause } = {}): Promise<number> {
      const params: unknown[] = []
      let sql = `SELECT COUNT(*) as count FROM ${tableName}`

      if (options.where) {
        const { sql: whereSql } = buildWhereClause(options.where, params)
        if (whereSql) sql += ` WHERE ${whereSql}`
      }

      const result = await d1.prepare(sql).bind(...params).first<{ count: number }>()
      return Number(result?.count || 0)
    },

    async aggregate(options: AggregateOptions): Promise<Record<string, unknown>> {
      const params: unknown[] = []
      const selects: string[] = []

      if (options._avg) {
        for (const [field] of Object.entries(options._avg)) {
          selects.push(`AVG(CAST(${field} AS REAL)) as _avg_${field}`)
        }
      }
      if (options._count) {
        if (options._count === true || (typeof options._count === 'object' && '_all' in options._count)) {
          selects.push('COUNT(*) as _count')
        } else if (typeof options._count === 'object') {
          for (const [field] of Object.entries(options._count)) {
            selects.push(`COUNT(${field}) as _count_${field}`)
          }
        }
      }
      if (options._min) {
        for (const [field] of Object.entries(options._min)) {
          selects.push(`MIN(CAST(${field} AS REAL)) as _min_${field}`)
        }
      }
      if (options._max) {
        for (const [field] of Object.entries(options._max)) {
          selects.push(`MAX(CAST(${field} AS REAL)) as _max_${field}`)
        }
      }
      if (options._sum) {
        for (const [field] of Object.entries(options._sum)) {
          selects.push(`SUM(CAST(${field} AS REAL)) as _sum_${field}`)
        }
      }

      let sql = `SELECT ${selects.join(', ')} FROM ${tableName}`

      if (options.where) {
        const { sql: whereSql } = buildWhereClause(options.where, params)
        if (whereSql) sql += ` WHERE ${whereSql}`
      }

      const result = await d1.prepare(sql).bind(...params).first<Record<string, unknown>>()

      const output: Record<string, unknown> = {}
      if (options._avg) {
        output._avg = {}
        for (const field of Object.keys(options._avg)) {
          const val = result?.[`_avg_${field}`]
          ;(output._avg as Record<string, unknown>)[field] = val != null ? Number(val) : null
        }
      }
      if (options._count) {
        if (options._count === true || (typeof options._count === 'object' && '_all' in options._count)) {
          output._count = Number(result?._count || 0)
        } else {
          output._count = {}
          for (const field of Object.keys(options._count as Record<string, unknown>)) {
            ;(output._count as Record<string, unknown>)[field] = Number(result?.[`_count_${field}`] || 0)
          }
        }
      }
      if (options._min) {
        output._min = {}
        for (const field of Object.keys(options._min)) {
          const val = result?.[`_min_${field}`]
          ;(output._min as Record<string, unknown>)[field] = val != null ? Number(val) : null
        }
      }
      if (options._max) {
        output._max = {}
        for (const field of Object.keys(options._max)) {
          const val = result?.[`_max_${field}`]
          ;(output._max as Record<string, unknown>)[field] = val != null ? Number(val) : null
        }
      }
      if (options._sum) {
        output._sum = {}
        for (const field of Object.keys(options._sum)) {
          const val = result?.[`_sum_${field}`]
          ;(output._sum as Record<string, unknown>)[field] = val != null ? Number(val) : null
        }
      }

      return output
    },

    async groupBy(options: GroupByOptions): Promise<Record<string, unknown>[]> {
      const params: unknown[] = []
      const selects: string[] = [...options.by]

      if (options._avg) {
        for (const [field] of Object.entries(options._avg)) {
          selects.push(`AVG(CAST(${field} AS REAL)) as _avg_${field}`)
        }
      }
      if (options._count) {
        if (options._count === true || (typeof options._count === 'object' && '_all' in options._count)) {
          selects.push('COUNT(*) as _count')
        } else if (typeof options._count === 'object') {
          for (const [field] of Object.entries(options._count)) {
            selects.push(`COUNT(${field}) as _count_${field}`)
          }
        }
      }
      if (options._min) {
        for (const [field] of Object.entries(options._min)) {
          selects.push(`MIN(CAST(${field} AS REAL)) as _min_${field}`)
        }
      }
      if (options._max) {
        for (const [field] of Object.entries(options._max)) {
          selects.push(`MAX(CAST(${field} AS REAL)) as _max_${field}`)
        }
      }
      if (options._sum) {
        for (const [field] of Object.entries(options._sum)) {
          selects.push(`SUM(CAST(${field} AS REAL)) as _sum_${field}`)
        }
      }

      let sql = `SELECT ${selects.join(', ')} FROM ${tableName}`

      if (options.where) {
        const { sql: whereSql } = buildWhereClause(options.where, params)
        if (whereSql) sql += ` WHERE ${whereSql}`
      }

      sql += ` GROUP BY ${options.by.join(', ')}`

      if (options.having) {
        const { sql: havingSql } = buildWhereClause(options.having, params)
        if (havingSql) sql += ` HAVING ${havingSql}`
      }

      if (options.orderBy) {
        sql += ' ' + buildOrderByClause(options.orderBy)
      }

      if (options.take) sql += ` LIMIT ${options.take}`

      const result = await d1.prepare(sql).bind(...params).all<D1Result>()

      return (result.results || []).map((row) => deserializeRow<Record<string, unknown>>(row, tableName))
    },
  }
}

export function createD1Client(d1: D1Database) {
  return {
    property: createModelAdapter('Property', d1),
    propertyAnalytics: createModelAdapter('PropertyAnalytics', d1),
    marketData: createModelAdapter('MarketData', d1),
    zone: createModelAdapter('Zone', d1),
    contactSubmission: createModelAdapter('ContactSubmission', d1),
    newsletterSubscription: createModelAdapter('NewsletterSubscription', d1),
    priceAlert: createModelAdapter('PriceAlert', d1),
    vizionare: createModelAdapter('Vizionare', d1),
    user: createModelAdapter('User', d1),
    userProfile: createModelAdapter('UserProfile', d1),
    post: createModelAdapter('Post', d1),
    staffMember: createModelAdapter('StaffMember', d1),
    lead: createModelAdapter('Lead', d1),
    leadActivity: createModelAdapter('LeadActivity', d1),
    offer: createModelAdapter('Offer', d1),
    alertNotification: createModelAdapter('AlertNotification', d1),
    notificationLog: createModelAdapter('NotificationLog', d1),
    $queryRaw: async <T extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
      ...params: unknown[]
    ): Promise<T[]> => {
      const result = await d1.prepare(sql).bind(...params.map(toBindParam)).all<D1Result<T>>()
      return (result.results || []).map((r) => deserializeRow<T>(r))
    },
    $executeRaw: async (sql: string, ...params: unknown[]): Promise<void> => {
      await d1.prepare(sql).bind(...params.map(toBindParam)).run()
    },
  }
}

export const D1_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS User (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Post (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT,
  published INTEGER NOT NULL DEFAULT 0,
  authorId TEXT NOT NULL,
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Property (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  type TEXT NOT NULL,
  transaction TEXT NOT NULL,
  price REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  areaSqm REAL NOT NULL,
  rooms INTEGER NOT NULL,
  bathrooms INTEGER NOT NULL,
  floor INTEGER,
  yearBuilt INTEGER,
  address TEXT NOT NULL,
  zone TEXT NOT NULL,
  sector TEXT,
  city TEXT NOT NULL DEFAULT 'Bucuresti',
  lat REAL,
  lng REAL,
  status TEXT NOT NULL DEFAULT 'PUBLISHED',
  featured INTEGER NOT NULL DEFAULT 0,
  coverUrl TEXT,
  galleryUrls TEXT DEFAULT '[]',
  pricePerSqm REAL,
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS PropertyAnalytics (
  id TEXT PRIMARY KEY,
  propertyId TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  inquiries INTEGER NOT NULL DEFAULT 0,
  saves INTEGER NOT NULL DEFAULT 0,
  week TEXT NOT NULL,
  recordedAt TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(propertyId, week)
);

CREATE TABLE IF NOT EXISTS MarketData (
  id TEXT PRIMARY KEY,
  zone TEXT NOT NULL,
  type TEXT NOT NULL,
  avgPriceSqm REAL NOT NULL,
  avgAreaSqm REAL NOT NULL,
  totalListed INTEGER NOT NULL DEFAULT 0,
  soldCount INTEGER NOT NULL DEFAULT 0,
  week TEXT NOT NULL,
  recordedAt TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(zone, type, week)
);

CREATE TABLE IF NOT EXISTS Zone (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  sector TEXT,
  description TEXT,
  avgPriceSqm REAL,
  demand TEXT NOT NULL DEFAULT 'Moderata',
  popularFor TEXT DEFAULT '[]',
  sortOrder INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ContactSubmission (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  message TEXT NOT NULL,
  propertyTitle TEXT,
  createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS NewsletterSubscription (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS PriceAlert (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  userId TEXT,
  zone TEXT,
  propertyType TEXT,
  minPrice REAL,
  maxPrice REAL,
  minRooms INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Vizionare (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  userEmail TEXT NOT NULL,
  userName TEXT,
  propertyId TEXT NOT NULL,
  propertyTitle TEXT NOT NULL,
  propertyZone TEXT,
  staffId TEXT,
  staffName TEXT,
  date TEXT NOT NULL,
  startTime TEXT NOT NULL,
  endTime TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS UserProfile (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  fullName TEXT,
  phone TEXT,
  bio TEXT,
  notificationPreferences TEXT DEFAULT '{}',
  displayPreferences TEXT DEFAULT '{}',
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS StaffMember (
  id TEXT PRIMARY KEY,
  userId TEXT UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'AGENT',
  isActive INTEGER NOT NULL DEFAULT 1,
  avatarUrl TEXT,
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Lead (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'website',
  status TEXT NOT NULL DEFAULT 'NEW',
  priority TEXT NOT NULL DEFAULT 'NORMAL',
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  notes TEXT NOT NULL DEFAULT '',
  budgetMin REAL,
  budgetMax REAL,
  preferredZones TEXT NOT NULL DEFAULT '[]',
  preferredTypes TEXT NOT NULL DEFAULT '[]',
  transaction TEXT,
  propertyId TEXT,
  assignedToId TEXT,
  clientUserId TEXT,
  lostReason TEXT,
  nextFollowUpAt TEXT,
  lastContactedAt TEXT,
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS LeadActivity (
  id TEXT PRIMARY KEY,
  leadId TEXT NOT NULL,
  actorId TEXT,
  actorName TEXT,
  type TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  metadata TEXT NOT NULL DEFAULT '{}',
  createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Offer (
  id TEXT PRIMARY KEY,
  propertyId TEXT NOT NULL,
  leadId TEXT,
  buyerUserId TEXT,
  buyerName TEXT NOT NULL,
  buyerEmail TEXT NOT NULL,
  buyerPhone TEXT,
  agentId TEXT,
  status TEXT NOT NULL DEFAULT 'SUBMITTED',
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  message TEXT NOT NULL DEFAULT '',
  conditions TEXT NOT NULL DEFAULT '',
  validUntil TEXT,
  parentOfferId TEXT,
  respondedAt TEXT,
  responseNote TEXT,
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS NotificationLog (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  "to" TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  template TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  error TEXT,
  metadata TEXT NOT NULL DEFAULT '{}',
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  sentAt TEXT
);

CREATE INDEX IF NOT EXISTS idx_property_zone ON Property(zone);
CREATE INDEX IF NOT EXISTS idx_property_type ON Property(type);
CREATE INDEX IF NOT EXISTS idx_property_transaction ON Property(transaction);
CREATE INDEX IF NOT EXISTS idx_property_status ON Property(status);
CREATE INDEX IF NOT EXISTS idx_property_featured ON Property(featured);
CREATE INDEX IF NOT EXISTS idx_property_sector ON Property(sector);
CREATE INDEX IF NOT EXISTS idx_property_price ON Property(price);
CREATE INDEX IF NOT EXISTS idx_vizionare_userId ON Vizionare(userId);
CREATE INDEX IF NOT EXISTS idx_vizionare_status ON Vizionare(status);
CREATE INDEX IF NOT EXISTS idx_priceAlert_email ON PriceAlert(email);
CREATE INDEX IF NOT EXISTS idx_newsletter_email ON NewsletterSubscription(email);
CREATE INDEX IF NOT EXISTS idx_lead_status ON Lead(status);
CREATE INDEX IF NOT EXISTS idx_lead_assignedToId ON Lead(assignedToId);
CREATE INDEX IF NOT EXISTS idx_leadActivity_leadId ON LeadActivity(leadId);
CREATE INDEX IF NOT EXISTS idx_offer_propertyId ON Offer(propertyId);
CREATE INDEX IF NOT EXISTS idx_offer_leadId ON Offer(leadId);
`
