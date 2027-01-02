import type { D1Database } from '@/lib/db-d1'
import { LEGAL_DOCUMENT_DEFINITIONS } from '@/lib/legal-documents'
import { hashPassword, randomHex } from './crypto'

export interface AuthUserRecord {
  id: string
  email: string
  password_hash: string
  user_metadata: Record<string, unknown>
  app_metadata: Record<string, unknown>
  email_confirmed_at: string | null
  created_at: string
  updated_at: string
}

export interface AuthSessionRecord {
  id: string
  user_id: string
  token_hash: string
  expires_at: string
  revoked_at: string | null
  created_at: string
}

export interface AuthTokenRecord {
  id: string
  user_id: string | null
  email: string
  type: 'recovery' | 'signup' | 'oauth_state'
  token_hash: string
  redirect_to: string | null
  expires_at: string
  used_at: string | null
  created_at: string
}

export interface StoredObjectRecord {
  bucket: string
  path: string
  content_type: string
  data_base64: string
  byte_size: number
  created_at: string
}

export interface SbStore {
  ensureInitialized(): Promise<void>
  getJwtSecret(): Promise<string>
  findUserByEmail(email: string): Promise<AuthUserRecord | null>
  findUserById(id: string): Promise<AuthUserRecord | null>
  createUser(user: AuthUserRecord): Promise<void>
  updateUser(id: string, patch: Partial<Pick<AuthUserRecord, 'email' | 'password_hash' | 'user_metadata' | 'app_metadata' | 'email_confirmed_at' | 'updated_at'>>): Promise<AuthUserRecord | null>
  createSession(session: AuthSessionRecord): Promise<void>
  findSessionById(id: string): Promise<AuthSessionRecord | null>
  findSessionByTokenHash(tokenHash: string): Promise<AuthSessionRecord | null>
  revokeSessionById(id: string): Promise<void>
  revokeSessionByTokenHash(tokenHash: string): Promise<void>
  revokeSessionsForUser(userId: string): Promise<void>
  createAuthToken(token: AuthTokenRecord): Promise<void>
  findAuthTokenByHash(tokenHash: string): Promise<AuthTokenRecord | null>
  consumeAuthToken(tokenHash: string): Promise<void>
  listTableRecords(table: string): Promise<Record<string, unknown>[]>
  upsertTableRecord(table: string, id: string, record: Record<string, unknown>): Promise<Record<string, unknown>>
  deleteTableRecord(table: string, id: string): Promise<void>
  putStorageObject(obj: StoredObjectRecord): Promise<void>
  getStorageObject(bucket: string, path: string): Promise<StoredObjectRecord | null>
  deleteStorageObject(bucket: string, path: string): Promise<void>
}

export const HQS_DEMO_ACCOUNTS = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    email: 'client@hqsimobiliare.ro',
    fullName: 'Elena Marinescu',
    role: 'CLIENT',
    label: 'Client',
    description: 'Programări vizionări, favorite, alerte și HQS Monede',
    initialCoins: 120,
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    email: 'proprietar@hqsimobiliare.ro',
    fullName: 'Mihai Dumitrescu',
    role: 'OWNER',
    label: 'Proprietar',
    description: 'Publicare proprietăți, performanță anunțuri și oferte',
    initialCoins: 160,
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    email: 'agent@hqsimobiliare.ro',
    fullName: 'Andrei Ionescu',
    role: 'AGENT',
    label: 'Agent HQS',
    description: 'CRM lead-uri, Deal Room și confirmare vizionări',
    initialCoins: 100,
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    email: 'admin@hqsimobiliare.ro',
    fullName: 'Administrare HQS',
    role: 'ADMIN',
    label: 'Admin',
    description: 'Control Center, utilizatori, șabloane juridice și audit',
    initialCoins: 250,
  },
] as const

export const HQS_DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD || 'HqsDemo2026!'

const DEFAULT_REWARDS = [
  {
    id: 'reward_valuation',
    title: 'Raport extins de evaluare zonă',
    description: 'Prioritizare analiză comparativă detaliată cu consultant HQS.',
    cost: 80,
    icon: 'BadgeDollarSign',
    category: 'service',
    value: '1 raport',
  },
  {
    id: 'reward_priority',
    title: 'Prioritate la programarea vizionării',
    description: 'Confirmare prioritară pe intervalele de seară și weekend.',
    cost: 60,
    icon: 'CalendarCheck',
    category: 'service',
    duration: '14 zile',
  },
  {
    id: 'reward_featured',
    title: 'Evidențiere anunț în selecția HQS',
    description: 'Afișare evidențiată în catalogul public pentru proprietarii activi.',
    cost: 150,
    icon: 'Sparkles',
    category: 'listing',
    duration: '7 zile',
  },
  {
    id: 'reward_voucher_5',
    title: 'Reducere 5% pachet foto & tur 360°',
    description: 'Voucher aplicabil serviciilor media HQS Imobiliare.',
    cost: 100,
    icon: 'Percent',
    category: 'discount',
    value: '5% reducere',
  },
]

export function getDefaultCoinRewards() {
  return DEFAULT_REWARDS
}

function buildBaselineAgencyProfile(nowIso: string): Record<string, unknown> {
  return {
    id: '22222222-2222-4222-8222-222222222201',
    is_current: true,
    status: 'ACTIVE',
    legal_name: 'HQS IMOBILIARE SRL',
    trade_name: 'HQS Imobiliare',
    legal_form: 'SRL',
    cui: '52014343',
    trade_registry_number: 'J2025044682007',
    registered_office: 'Str. Sg. Constantin Moise nr. 5D, Sector 6, București, România',
    correspondence_address: 'București, Sector 1, România',
    email: 'contact@hqsimobiliare.ro',
    phone: '+40 721 000 000',
    representative_name: 'Administrare HQS Imobiliare',
    representative_capacity: 'Administrator',
    iban: null,
    bank_name: null,
    privacy_notice_url: 'https://hqsimobiliare.ro/confidentialitate',
    privacy_notice_version: '2026-09-01',
    consumer_notice_version: '2026-09-01',
    created_at: nowIso,
    updated_at: nowIso,
  }
}

function buildBaselineLegalTemplates(nowIso: string): Array<{ id: string; row: Record<string, unknown> }> {
  const entries = Object.values(LEGAL_DOCUMENT_DEFINITIONS)
  return entries.map((def, index) => {
    const id = `33333333-3333-4333-8333-33333333330${index + 1}`
    const requiredFields = def.fields.filter((f) => f.required).map((f) => f.key)
    const fieldLines = def.fields
      .map((f) => `${f.label}: {{${f.key}}}`)
      .join('\n')

    const body = [
      `${def.title.toUpperCase()}`,
      `Referință document: {{document_reference}} | Versiune juridică: {{legal_version}}`,
      '',
      '1. PĂRȚILE ȘI IDENTIFICAREA AGENȚIEI',
      'Agenția imobiliară {{agency_legal_name}}, CUI {{agency_cui}}, înregistrată la Registrul Comerțului sub nr. {{agency_trade_registry}}, cu sediul în {{agency_registered_office}}, reprezentată prin {{agency_representative}}, telefon {{agency_phone}}, e-mail {{agency_email}}.',
      '',
      '2. DATELE PĂRȚILOR, PROPRIETĂȚII ȘI CONDIȚIILE SPECIFICE',
      fieldLines,
      '',
      '3. CLAUZE PRIVIND PROTECȚIA DATELOR ȘI TRASABILITATEA DIGITALĂ HQS',
      'Prezentul document a fost generat în platforma digitală HQS Imobiliare, cu verificarea identității contului autentificat și păstrarea amprentei criptografice SHA-256 în dosarul tranzacției. Informarea privind prelucrarea datelor cu caracter personal este disponibilă la {{privacy_notice_url}} (versiunea {{privacy_notice_version}}).',
    ].join('\n')

    return {
      id,
      row: {
        id,
        name: def.title,
        type: def.templateType,
        status: 'ACTIVE',
        version: 1,
        legal_version: 'HQS-RO-2026.1',
        body,
        required_fields: requiredFields,
        legal_basis: ['Codul civil român (art. 2096–2102 / art. 1777 și urm.)', 'Regulamentul (UE) 2016/679 (GDPR)', 'Regulamentul (UE) nr. 910/2014 (eIDAS)'],
        signer_roles: ['CLIENT', 'AGENT'],
        signature_requirement: def.signatureRequirement,
        consumer_withdrawal_required: def.consumerWithdrawalRequired,
        legal_review_status: 'APPROVED',
        legal_reviewed_by: '11111111-1111-4111-8111-111111111104',
        legal_reviewer_name: 'Departament Juridic HQS',
        legal_reviewed_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      },
    }
  })
}

async function seedStoreDefaults(store: SbStore, checkExistingUser: (id: string) => Promise<boolean>) {
  const nowIso = new Date().toISOString()

  const existingProfiles = await store.listTableRecords('agency_legal_profiles')
  if (existingProfiles.length === 0) {
    const agency = buildBaselineAgencyProfile(nowIso)
    await store.upsertTableRecord('agency_legal_profiles', String(agency.id), agency)
  }

  const existingTemplates = await store.listTableRecords('admin_document_templates')
  if (existingTemplates.length === 0) {
    for (const tpl of buildBaselineLegalTemplates(nowIso)) {
      await store.upsertTableRecord('admin_document_templates', tpl.id, tpl.row)
    }
  }

  let sharedDemoHash: string | null = null
  for (const demo of HQS_DEMO_ACCOUNTS) {
    const exists = await checkExistingUser(demo.id)
    if (exists) continue
    if (!sharedDemoHash) {
      sharedDemoHash = await hashPassword(HQS_DEMO_PASSWORD, 100_000)
    }
    await store.createUser({
      id: demo.id,
      email: demo.email,
      password_hash: sharedDemoHash,
      user_metadata: {
        full_name: demo.fullName,
        name: demo.fullName,
        account_type: demo.role,
      },
      app_metadata: {
        provider: 'email',
        providers: ['email'],
      },
      email_confirmed_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    })

    await store.upsertTableRecord('profiles', demo.id, {
      id: demo.id,
      email: demo.email,
      name: demo.fullName,
      full_name: demo.fullName,
      phone: '+40 722 100 200',
      bio: `Cont ${demo.label} HQS Imobiliare`,
      avatar_url: '',
      company_name: demo.role === 'AGENT' || demo.role === 'ADMIN' ? 'HQS Imobiliare' : '',
      license_number: '',
      role: demo.role,
      is_active: true,
      notification_preferences: { email: true, price_alerts: true, viewings: true },
      display_preferences: {},
      created_at: nowIso,
      updated_at: nowIso,
    })

    await store.upsertTableRecord('coin_wallets', demo.id, {
      id: demo.id,
      user_id: demo.id,
      balance: demo.initialCoins,
      lifetime_earned: demo.initialCoins,
      lifetime_spent: 0,
      current_streak: 1,
      last_claim_date: '',
      created_at: nowIso,
      updated_at: nowIso,
    })

    const txId = `tx-welcome-${demo.id}`
    await store.upsertTableRecord('coin_transactions', txId, {
      id: txId,
      user_id: demo.id,
      type: 'welcome_bonus',
      amount: demo.initialCoins,
      balanceAfter: demo.initialCoins,
      description: 'Bonus de bun venit în contul HQS Imobiliare',
      timestamp: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    })
  }
}

function mapPrismaPropertyRowToSupabase(row: Record<string, unknown>): Record<string, unknown> {
  let gallery: string[] = []
  if (typeof row.galleryUrls === 'string') {
    try {
      const parsed = JSON.parse(row.galleryUrls)
      if (Array.isArray(parsed)) gallery = parsed.filter((item): item is string => typeof item === 'string')
    } catch {
      gallery = []
    }
  } else if (Array.isArray(row.gallery_urls)) {
    gallery = row.gallery_urls as string[]
  }

  return {
    id: String(row.id),
    title: String(row.title || ''),
    slug: String(row.slug || ''),
    description: row.description ?? '',
    type: String(row.type || 'APARTMENT'),
    transaction_type: String(row.transaction || row.transaction_type || 'SALE'),
    price: Number(row.price || 0),
    currency: String(row.currency || 'EUR'),
    area_sqm: Number(row.areaSqm ?? row.area_sqm ?? 0),
    rooms: Number(row.rooms ?? 0),
    bathrooms: Number(row.bathrooms ?? 0),
    floor: row.floor == null ? null : Number(row.floor),
    total_floors: row.total_floors == null ? null : Number(row.total_floors),
    year_built: row.yearBuilt == null ? (row.year_built == null ? null : Number(row.year_built)) : Number(row.yearBuilt),
    address: row.address ?? '',
    zone: row.zone ?? '',
    sector: row.sector ?? null,
    city: String(row.city || 'București'),
    lat: row.lat == null ? null : Number(row.lat),
    lng: row.lng == null ? null : Number(row.lng),
    status: String(row.status || 'PUBLISHED'),
    featured: Boolean(row.featured),
    cover_image_url: row.coverUrl ?? row.cover_image_url ?? gallery[0] ?? null,
    gallery_urls: gallery,
    amenities: [],
    owner_id: row.owner_id ?? '11111111-1111-4111-8111-111111111102',
    agent_id: row.agent_id ?? '11111111-1111-4111-8111-111111111103',
    published_at: String(row.createdAt || row.created_at || new Date().toISOString()),
    created_at: String(row.createdAt || row.created_at || new Date().toISOString()),
    updated_at: String(row.updatedAt || row.updated_at || new Date().toISOString()),
  }
}

let d1SchemaReadyPromise: Promise<void> | null = null
let cachedD1JwtSecret: string | null = null

export class D1SbStore implements SbStore {
  constructor(private readonly d1: D1Database) {}

  async ensureInitialized(): Promise<void> {
    if (!d1SchemaReadyPromise) {
      d1SchemaReadyPromise = this.initializeSchemaAndDefaults().catch((err) => {
        d1SchemaReadyPromise = null
        throw err
      })
    }
    await d1SchemaReadyPromise
  }

  private async initializeSchemaAndDefaults(): Promise<void> {
    const ddlStatements = [
      `CREATE TABLE IF NOT EXISTS sb_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS sb_auth_users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        user_metadata TEXT NOT NULL DEFAULT '{}',
        app_metadata TEXT NOT NULL DEFAULT '{}',
        email_confirmed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS sb_auth_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS sb_records (
        table_name TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (table_name, id)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_sb_records_table_updated ON sb_records (table_name, updated_at)`,
      `CREATE TABLE IF NOT EXISTS sb_auth_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        email TEXT NOT NULL,
        type TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        redirect_to TEXT,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_sb_auth_tokens_hash ON sb_auth_tokens (token_hash)`,
      `CREATE TABLE IF NOT EXISTS sb_storage_objects (
        bucket TEXT NOT NULL,
        path TEXT NOT NULL,
        content_type TEXT NOT NULL,
        data_base64 TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (bucket, path)
      )`,
    ]

    for (const sql of ddlStatements) {
      await this.d1.prepare(sql).run()
    }

    const generatedSecret = randomHex(32)
    await this.d1
      .prepare('INSERT OR IGNORE INTO sb_config (key, value) VALUES (?1, ?2)')
      .bind('jwt_secret', generatedSecret)
      .run()

    await seedStoreDefaults(this, async (userId) => {
      const existing = await this.d1
        .prepare('SELECT id FROM sb_auth_users WHERE id = ?1 LIMIT 1')
        .bind(userId)
        .first<{ id: string }>()
      return Boolean(existing)
    })
  }

  async getJwtSecret(): Promise<string> {
    await this.ensureInitialized()
    if (cachedD1JwtSecret) return cachedD1JwtSecret
    const row = await this.d1
      .prepare('SELECT value FROM sb_config WHERE key = ?1 LIMIT 1')
      .bind('jwt_secret')
      .first<{ value: string }>()
    if (!row?.value) throw new Error('Missing JWT signing key in D1')
    cachedD1JwtSecret = row.value
    return row.value
  }

  private parseUserRow(row: Record<string, unknown> | null): AuthUserRecord | null {
    if (!row) return null
    return {
      id: String(row.id),
      email: String(row.email),
      password_hash: String(row.password_hash),
      user_metadata: safeParseJsonObject(row.user_metadata),
      app_metadata: safeParseJsonObject(row.app_metadata),
      email_confirmed_at: row.email_confirmed_at ? String(row.email_confirmed_at) : null,
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    }
  }

  async findUserByEmail(email: string): Promise<AuthUserRecord | null> {
    await this.ensureInitialized()
    const normalized = email.trim().toLowerCase()
    const row = await this.d1
      .prepare('SELECT * FROM sb_auth_users WHERE LOWER(email) = ?1 LIMIT 1')
      .bind(normalized)
      .first<Record<string, unknown>>()
    return this.parseUserRow(row)
  }

  async findUserById(id: string): Promise<AuthUserRecord | null> {
    await this.ensureInitialized()
    const row = await this.d1
      .prepare('SELECT * FROM sb_auth_users WHERE id = ?1 LIMIT 1')
      .bind(id)
      .first<Record<string, unknown>>()
    return this.parseUserRow(row)
  }

  async createUser(user: AuthUserRecord): Promise<void> {
    await this.d1
      .prepare(
        `INSERT INTO sb_auth_users (id, email, password_hash, user_metadata, app_metadata, email_confirmed_at, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      )
      .bind(
        user.id,
        user.email.trim().toLowerCase(),
        user.password_hash,
        JSON.stringify(user.user_metadata || {}),
        JSON.stringify(user.app_metadata || {}),
        user.email_confirmed_at,
        user.created_at,
        user.updated_at,
      )
      .run()
  }

  async updateUser(
    id: string,
    patch: Partial<Pick<AuthUserRecord, 'email' | 'password_hash' | 'user_metadata' | 'app_metadata' | 'email_confirmed_at' | 'updated_at'>>,
  ): Promise<AuthUserRecord | null> {
    const existing = await this.findUserById(id)
    if (!existing) return null
    const updated: AuthUserRecord = {
      ...existing,
      email: patch.email ? patch.email.trim().toLowerCase() : existing.email,
      password_hash: patch.password_hash ?? existing.password_hash,
      user_metadata: patch.user_metadata ?? existing.user_metadata,
      app_metadata: patch.app_metadata ?? existing.app_metadata,
      email_confirmed_at: patch.email_confirmed_at !== undefined ? patch.email_confirmed_at : existing.email_confirmed_at,
      updated_at: patch.updated_at ?? new Date().toISOString(),
    }
    await this.d1
      .prepare(
        `UPDATE sb_auth_users
         SET email = ?1, password_hash = ?2, user_metadata = ?3, app_metadata = ?4, email_confirmed_at = ?5, updated_at = ?6
         WHERE id = ?7`,
      )
      .bind(
        updated.email,
        updated.password_hash,
        JSON.stringify(updated.user_metadata),
        JSON.stringify(updated.app_metadata),
        updated.email_confirmed_at,
        updated.updated_at,
        id,
      )
      .run()
    return updated
  }

  async createSession(session: AuthSessionRecord): Promise<void> {
    await this.ensureInitialized()
    await this.d1
      .prepare(
        `INSERT INTO sb_auth_sessions (id, user_id, token_hash, expires_at, revoked_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
      )
      .bind(
        session.id,
        session.user_id,
        session.token_hash,
        session.expires_at,
        session.revoked_at,
        session.created_at,
      )
      .run()
  }

  async findSessionById(id: string): Promise<AuthSessionRecord | null> {
    await this.ensureInitialized()
    const row = await this.d1
      .prepare('SELECT * FROM sb_auth_sessions WHERE id = ?1 LIMIT 1')
      .bind(id)
      .first<Record<string, unknown>>()
    if (!row) return null
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      token_hash: String(row.token_hash),
      expires_at: String(row.expires_at),
      revoked_at: row.revoked_at ? String(row.revoked_at) : null,
      created_at: String(row.created_at),
    }
  }

  async findSessionByTokenHash(tokenHash: string): Promise<AuthSessionRecord | null> {
    await this.ensureInitialized()
    const row = await this.d1
      .prepare('SELECT * FROM sb_auth_sessions WHERE token_hash = ?1 LIMIT 1')
      .bind(tokenHash)
      .first<Record<string, unknown>>()
    if (!row) return null
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      token_hash: String(row.token_hash),
      expires_at: String(row.expires_at),
      revoked_at: row.revoked_at ? String(row.revoked_at) : null,
      created_at: String(row.created_at),
    }
  }

  async revokeSessionById(id: string): Promise<void> {
    await this.ensureInitialized()
    await this.d1
      .prepare('UPDATE sb_auth_sessions SET revoked_at = ?1 WHERE id = ?2 AND revoked_at IS NULL')
      .bind(new Date().toISOString(), id)
      .run()
  }

  async revokeSessionByTokenHash(tokenHash: string): Promise<void> {
    await this.ensureInitialized()
    await this.d1
      .prepare('UPDATE sb_auth_sessions SET revoked_at = ?1 WHERE token_hash = ?2')
      .bind(new Date().toISOString(), tokenHash)
      .run()
  }

  async revokeSessionsForUser(userId: string): Promise<void> {
    await this.ensureInitialized()
    await this.d1
      .prepare('UPDATE sb_auth_sessions SET revoked_at = ?1 WHERE user_id = ?2 AND revoked_at IS NULL')
      .bind(new Date().toISOString(), userId)
      .run()
  }

  async createAuthToken(token: AuthTokenRecord): Promise<void> {
    await this.ensureInitialized()
    await this.d1
      .prepare(
        `INSERT INTO sb_auth_tokens (id, user_id, email, type, token_hash, redirect_to, expires_at, used_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
      )
      .bind(
        token.id,
        token.user_id,
        token.email,
        token.type,
        token.token_hash,
        token.redirect_to,
        token.expires_at,
        token.used_at,
        token.created_at,
      )
      .run()
  }

  async findAuthTokenByHash(tokenHash: string): Promise<AuthTokenRecord | null> {
    await this.ensureInitialized()
    const row = await this.d1
      .prepare('SELECT * FROM sb_auth_tokens WHERE token_hash = ?1 LIMIT 1')
      .bind(tokenHash)
      .first<Record<string, unknown>>()
    if (!row) return null
    return {
      id: String(row.id),
      user_id: row.user_id ? String(row.user_id) : null,
      email: String(row.email),
      type: String(row.type) as AuthTokenRecord['type'],
      token_hash: String(row.token_hash),
      redirect_to: row.redirect_to ? String(row.redirect_to) : null,
      expires_at: String(row.expires_at),
      used_at: row.used_at ? String(row.used_at) : null,
      created_at: String(row.created_at),
    }
  }

  async consumeAuthToken(tokenHash: string): Promise<void> {
    await this.ensureInitialized()
    await this.d1
      .prepare('UPDATE sb_auth_tokens SET used_at = ?1 WHERE token_hash = ?2 AND used_at IS NULL')
      .bind(new Date().toISOString(), tokenHash)
      .run()
  }

  async listTableRecords(table: string): Promise<Record<string, unknown>[]> {
    const res = await this.d1
      .prepare('SELECT data FROM sb_records WHERE table_name = ?1 ORDER BY updated_at DESC')
      .bind(table)
      .all<{ results: Array<{ data: string }> }>()
    const customRows = (res.results || []).map((r) => safeParseJsonObject(r.data))

    if (table === 'properties') {
      try {
        const legacyRes = await this.d1
          .prepare('SELECT * FROM Property ORDER BY updatedAt DESC')
          .all<{ results: Array<Record<string, unknown>> }>()
        const byId = new Map<string, Record<string, unknown>>()
        for (const legacy of legacyRes.results || []) {
          const mapped = mapPrismaPropertyRowToSupabase(legacy)
          byId.set(String(mapped.id), mapped)
        }
        for (const custom of customRows) {
          if (custom.id) byId.set(String(custom.id), custom)
        }
        return [...byId.values()]
      } catch {
        return customRows
      }
    }

    return customRows
  }

  async upsertTableRecord(
    table: string,
    id: string,
    record: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const nowIso = new Date().toISOString()
    const createdAt = typeof record.created_at === 'string' && record.created_at ? record.created_at : nowIso
    const updatedAt = typeof record.updated_at === 'string' && record.updated_at ? record.updated_at : nowIso
    const normalized = { ...record, id, created_at: createdAt, updated_at: updatedAt }

    await this.d1
      .prepare(
        `INSERT INTO sb_records (table_name, id, data, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(table_name, id) DO UPDATE SET
           data = excluded.data,
           updated_at = excluded.updated_at`,
      )
      .bind(table, id, JSON.stringify(normalized), createdAt, updatedAt)
      .run()

    return normalized
  }

  async deleteTableRecord(table: string, id: string): Promise<void> {
    await this.d1
      .prepare('DELETE FROM sb_records WHERE table_name = ?1 AND id = ?2')
      .bind(table, id)
      .run()
  }

  async putStorageObject(obj: StoredObjectRecord): Promise<void> {
    await this.ensureInitialized()
    await this.d1
      .prepare(
        `INSERT INTO sb_storage_objects (bucket, path, content_type, data_base64, byte_size, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(bucket, path) DO UPDATE SET
           content_type = excluded.content_type,
           data_base64 = excluded.data_base64,
           byte_size = excluded.byte_size`,
      )
      .bind(obj.bucket, obj.path, obj.content_type, obj.data_base64, obj.byte_size, obj.created_at)
      .run()
  }

  async getStorageObject(bucket: string, path: string): Promise<StoredObjectRecord | null> {
    await this.ensureInitialized()
    const row = await this.d1
      .prepare('SELECT * FROM sb_storage_objects WHERE bucket = ?1 AND path = ?2 LIMIT 1')
      .bind(bucket, path)
      .first<Record<string, unknown>>()
    if (!row) return null
    return {
      bucket: String(row.bucket),
      path: String(row.path),
      content_type: String(row.content_type),
      data_base64: String(row.data_base64),
      byte_size: Number(row.byte_size || 0),
      created_at: String(row.created_at),
    }
  }

  async deleteStorageObject(bucket: string, path: string): Promise<void> {
    await this.ensureInitialized()
    await this.d1
      .prepare('DELETE FROM sb_storage_objects WHERE bucket = ?1 AND path = ?2')
      .bind(bucket, path)
      .run()
  }
}

export class MemorySbStore implements SbStore {
  private initialized = false
  private initPromise: Promise<void> | null = null
  private readonly jwtSecret = randomHex(32)
  private readonly usersById = new Map<string, AuthUserRecord>()
  private readonly sessionsByHash = new Map<string, AuthSessionRecord>()
  private readonly tokensByHash = new Map<string, AuthTokenRecord>()
  private readonly tables = new Map<string, Map<string, Record<string, unknown>>>()
  private readonly storage = new Map<string, StoredObjectRecord>()

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return
    if (!this.initPromise) {
      this.initPromise = seedStoreDefaults(this, async (id) => this.usersById.has(id)).then(() => {
        this.initialized = true
      })
    }
    await this.initPromise
  }

  async getJwtSecret(): Promise<string> {
    await this.ensureInitialized()
    return this.jwtSecret
  }

  async findUserByEmail(email: string): Promise<AuthUserRecord | null> {
    await this.ensureInitialized()
    const normalized = email.trim().toLowerCase()
    for (const u of this.usersById.values()) {
      if (u.email.toLowerCase() === normalized) return { ...u }
    }
    return null
  }

  async findUserById(id: string): Promise<AuthUserRecord | null> {
    await this.ensureInitialized()
    const u = this.usersById.get(id)
    return u ? { ...u } : null
  }

  async createUser(user: AuthUserRecord): Promise<void> {
    const normalizedEmail = user.email.trim().toLowerCase()
    for (const existing of this.usersById.values()) {
      if (existing.email.toLowerCase() === normalizedEmail) {
        throw new Error('UNIQUE constraint failed: sb_auth_users.email')
      }
    }
    this.usersById.set(user.id, { ...user, email: normalizedEmail })
  }

  async updateUser(
    id: string,
    patch: Partial<Pick<AuthUserRecord, 'email' | 'password_hash' | 'user_metadata' | 'app_metadata' | 'email_confirmed_at' | 'updated_at'>>,
  ): Promise<AuthUserRecord | null> {
    const existing = this.usersById.get(id)
    if (!existing) return null
    const updated: AuthUserRecord = {
      ...existing,
      email: patch.email ? patch.email.trim().toLowerCase() : existing.email,
      password_hash: patch.password_hash ?? existing.password_hash,
      user_metadata: patch.user_metadata ?? existing.user_metadata,
      app_metadata: patch.app_metadata ?? existing.app_metadata,
      email_confirmed_at: patch.email_confirmed_at !== undefined ? patch.email_confirmed_at : existing.email_confirmed_at,
      updated_at: patch.updated_at ?? new Date().toISOString(),
    }
    this.usersById.set(id, updated)
    return { ...updated }
  }

  async createSession(session: AuthSessionRecord): Promise<void> {
    this.sessionsByHash.set(session.token_hash, { ...session })
  }

  async findSessionById(id: string): Promise<AuthSessionRecord | null> {
    for (const s of this.sessionsByHash.values()) {
      if (s.id === id) return { ...s }
    }
    return null
  }

  async findSessionByTokenHash(tokenHash: string): Promise<AuthSessionRecord | null> {
    const s = this.sessionsByHash.get(tokenHash)
    return s ? { ...s } : null
  }

  async revokeSessionById(id: string): Promise<void> {
    const nowIso = new Date().toISOString()
    for (const s of this.sessionsByHash.values()) {
      if (s.id === id && !s.revoked_at) {
        s.revoked_at = nowIso
      }
    }
  }

  async revokeSessionByTokenHash(tokenHash: string): Promise<void> {
    const s = this.sessionsByHash.get(tokenHash)
    if (s) {
      s.revoked_at = new Date().toISOString()
    }
  }

  async revokeSessionsForUser(userId: string): Promise<void> {
    const nowIso = new Date().toISOString()
    for (const s of this.sessionsByHash.values()) {
      if (s.user_id === userId && !s.revoked_at) {
        s.revoked_at = nowIso
      }
    }
  }

  async createAuthToken(token: AuthTokenRecord): Promise<void> {
    this.tokensByHash.set(token.token_hash, { ...token })
  }

  async findAuthTokenByHash(tokenHash: string): Promise<AuthTokenRecord | null> {
    const t = this.tokensByHash.get(tokenHash)
    return t ? { ...t } : null
  }

  async consumeAuthToken(tokenHash: string): Promise<void> {
    const t = this.tokensByHash.get(tokenHash)
    if (t && !t.used_at) {
      t.used_at = new Date().toISOString()
    }
  }

  async listTableRecords(table: string): Promise<Record<string, unknown>[]> {
    const map = this.tables.get(table)
    if (!map) return []
    return [...map.values()].map((r) => structuredClone(r))
  }

  async upsertTableRecord(
    table: string,
    id: string,
    record: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    let map = this.tables.get(table)
    if (!map) {
      map = new Map()
      this.tables.set(table, map)
    }
    const nowIso = new Date().toISOString()
    const createdAt = typeof record.created_at === 'string' && record.created_at ? record.created_at : nowIso
    const updatedAt = typeof record.updated_at === 'string' && record.updated_at ? record.updated_at : nowIso
    const normalized = { ...structuredClone(record), id, created_at: createdAt, updated_at: updatedAt }
    map.set(id, normalized)
    return structuredClone(normalized)
  }

  async deleteTableRecord(table: string, id: string): Promise<void> {
    this.tables.get(table)?.delete(id)
  }

  async putStorageObject(obj: StoredObjectRecord): Promise<void> {
    this.storage.set(`${obj.bucket}:${obj.path}`, { ...obj })
  }

  async getStorageObject(bucket: string, path: string): Promise<StoredObjectRecord | null> {
    const found = this.storage.get(`${bucket}:${path}`)
    return found ? { ...found } : null
  }

  async deleteStorageObject(bucket: string, path: string): Promise<void> {
    this.storage.delete(`${bucket}:${path}`)
  }
}

function safeParseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>
  }
  if (typeof raw !== 'string') return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

let fallbackMemoryStore: MemorySbStore | null = null
let overrideTestStore: SbStore | null = null

export function setSbStoreForTests(store: SbStore | null): void {
  overrideTestStore = store
}

export async function resolveSbStore(): Promise<SbStore> {
  if (overrideTestStore) {
    await overrideTestStore.ensureInitialized()
    return overrideTestStore
  }

  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare')
    const { env } = getCloudflareContext()
    const d1 = (env as unknown as { DB?: D1Database }).DB
    if (d1) {
      const store = new D1SbStore(d1)
      await store.ensureInitialized()
      return store
    }
  } catch {
    // Node local dev / test environment without Cloudflare request context
  }

  if (!fallbackMemoryStore) {
    fallbackMemoryStore = new MemorySbStore()
  }
  await fallbackMemoryStore.ensureInitialized()
  return fallbackMemoryStore
}
