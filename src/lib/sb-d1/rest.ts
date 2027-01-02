import { signJwtHs256, verifyJwtHs256 } from './crypto'
import { getDefaultCoinRewards, type SbStore } from './store'
import type { AuthenticatedActor } from './auth'

interface RelationLink {
  kind: 'many' | 'belongsTo'
  targetTable: string
  foreignKey: string
  singleObject?: boolean
}

const TABLE_RELATIONS: Record<string, Record<string, RelationLink>> = {
  properties: {
    virtual_tours: { kind: 'many', targetTable: 'virtual_tours', foreignKey: 'property_id' },
    profiles: { kind: 'belongsTo', targetTable: 'profiles', foreignKey: 'owner_id', singleObject: true },
  },
  virtual_tours: {
    virtual_tour_scenes: { kind: 'many', targetTable: 'virtual_tour_scenes', foreignKey: 'tour_id' },
    properties: { kind: 'belongsTo', targetTable: 'properties', foreignKey: 'property_id', singleObject: true },
  },
  virtual_tour_scenes: {
    virtual_tour_hotspots: { kind: 'many', targetTable: 'virtual_tour_hotspots', foreignKey: 'scene_id' },
  },
  appointments: {
    properties: { kind: 'belongsTo', targetTable: 'properties', foreignKey: 'property_id', singleObject: true },
  },
  client_documents: {
    document_signers: { kind: 'many', targetTable: 'document_signers', foreignKey: 'document_id' },
    document_events: { kind: 'many', targetTable: 'document_events', foreignKey: 'document_id' },
  },
  legal_document_requests: {
    legal_document_request_events: {
      kind: 'many',
      targetTable: 'legal_document_request_events',
      foreignKey: 'request_id',
    },
  },
  deal_rooms: {
    properties: { kind: 'belongsTo', targetTable: 'properties', foreignKey: 'property_id', singleObject: true },
    deal_participants: { kind: 'many', targetTable: 'deal_participants', foreignKey: 'deal_id' },
    deal_appointments: { kind: 'many', targetTable: 'deal_appointments', foreignKey: 'deal_id' },
    deal_document_requirements: { kind: 'many', targetTable: 'deal_document_requirements', foreignKey: 'deal_id' },
    deal_events: { kind: 'many', targetTable: 'deal_events', foreignKey: 'deal_id' },
    property_offers: { kind: 'many', targetTable: 'property_offers', foreignKey: 'deal_id' },
  },
  deal_participants: {
    profiles: { kind: 'belongsTo', targetTable: 'profiles', foreignKey: 'profile_id', singleObject: true },
  },
  deal_appointments: {
    appointments: { kind: 'belongsTo', targetTable: 'appointments', foreignKey: 'appointment_id', singleObject: true },
  },
  deal_document_requirements: {
    client_documents: { kind: 'belongsTo', targetTable: 'client_documents', foreignKey: 'document_id', singleObject: true },
  },
  leads: {
    properties: { kind: 'belongsTo', targetTable: 'properties', foreignKey: 'property_id', singleObject: true },
  },
}

const PUBLIC_READABLE_TABLES = new Set([
  'properties',
  'virtual_tours',
  'virtual_tour_scenes',
  'virtual_tour_hotspots',
  'agency_legal_profiles',
])

interface SelectNode {
  columns: Set<string> | '*'
  relations: Array<{
    alias: string
    relationName: string
    subSelect: SelectNode
  }>
}

function splitTopLevelCommas(spec: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (let i = 0; i < spec.length; i++) {
    const ch = spec[i]!
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

function parseSelectSpec(rawSpec: string | null): SelectNode {
  if (!rawSpec || !rawSpec.trim() || rawSpec.trim() === '*') {
    return { columns: '*', relations: [] }
  }
  const tokens = splitTopLevelCommas(rawSpec.replace(/\s+/g, ' ').trim())
  const cols = new Set<string>()
  let wildcard = false
  const relations: SelectNode['relations'] = []

  for (const token of tokens) {
    const parenIdx = token.indexOf('(')
    if (parenIdx !== -1 && token.endsWith(')')) {
      const head = token.slice(0, parenIdx).trim()
      const inner = token.slice(parenIdx + 1, -1).trim()
      // Support `alias:table!fk(...)` or `table!fk(...)` or `table(...)`
      let alias = head
      let relTarget = head
      if (head.includes(':')) {
        const [a, rest] = head.split(':', 2)
        alias = a!.trim()
        relTarget = rest!.trim()
      }
      if (relTarget.includes('!')) {
        relTarget = relTarget.split('!')[0]!.trim()
      }
      if (alias.includes('!')) {
        alias = alias.split('!')[0]!.trim()
      }
      relations.push({
        alias,
        relationName: relTarget,
        subSelect: parseSelectSpec(inner),
      })
    } else if (token === '*') {
      wildcard = true
    } else {
      const colName = token.includes(':') ? token.split(':', 2)[1]!.trim() : token.trim()
      if (colName) cols.add(colName)
    }
  }

  return {
    columns: wildcard || (cols.size === 0 && relations.length > 0) ? '*' : cols,
    relations,
  }
}

async function projectRows(
  store: SbStore,
  table: string,
  rows: Record<string, unknown>[],
  selectNode: SelectNode,
): Promise<Record<string, unknown>[]> {
  if (rows.length === 0) return []

  const relationData = new Map<string, Record<string, unknown>[]>()
  for (const rel of selectNode.relations) {
    const link = TABLE_RELATIONS[table]?.[rel.relationName]
    if (link && !relationData.has(link.targetTable)) {
      relationData.set(link.targetTable, await store.listTableRecords(link.targetTable))
    }
  }

  const out: Record<string, unknown>[] = []
  for (const row of rows) {
    const projected: Record<string, unknown> = {}
    if (selectNode.columns === '*') {
      Object.assign(projected, row)
    } else {
      for (const col of selectNode.columns) {
        projected[col] = col in row ? row[col] : null
      }
    }

    for (const rel of selectNode.relations) {
      const link = TABLE_RELATIONS[table]?.[rel.relationName]
      if (!link) {
        projected[rel.alias] = []
        continue
      }
      const targetRows = relationData.get(link.targetTable) || []
      if (link.kind === 'many') {
        const matched = targetRows.filter((r) => String(r[link.foreignKey] ?? '') === String(row.id ?? ''))
        projected[rel.alias] = await projectRows(store, link.targetTable, matched, rel.subSelect)
      } else {
        const fkVal = row[link.foreignKey]
        const matched = fkVal
          ? targetRows.filter((r) => String(r.id ?? '') === String(fkVal))
          : []
        const subProjected = await projectRows(store, link.targetTable, matched, rel.subSelect)
        projected[rel.alias] = link.singleObject ? (subProjected[0] ?? null) : subProjected
      }
    }

    out.push(projected)
  }

  return out
}

function parseInValues(raw: string): string[] {
  const inner = raw.startsWith('(') && raw.endsWith(')') ? raw.slice(1, -1) : raw
  if (!inner.trim()) return []
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]!
    if (ch === '"') {
      inQuotes = !inQuotes
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

function evaluateCondition(row: Record<string, unknown>, column: string, expr: string): boolean {
  if (expr.startsWith('not.')) {
    return !evaluateCondition(row, column, expr.slice(4))
  }

  const rawVal = row[column]

  if (expr.startsWith('eq.')) {
    const target = expr.slice(3)
    if (typeof rawVal === 'boolean') return String(rawVal) === target.toLowerCase()
    if (typeof rawVal === 'number') return rawVal === Number(target)
    return String(rawVal ?? '') === target
  }
  if (expr.startsWith('neq.')) {
    return !evaluateCondition(row, column, `eq.${expr.slice(4)}`)
  }
  if (expr.startsWith('is.')) {
    const target = expr.slice(3).toLowerCase()
    if (target === 'null') return rawVal === null || rawVal === undefined
    if (target === 'true') return rawVal === true || rawVal === 1 || rawVal === 'true'
    if (target === 'false') return rawVal === false || rawVal === 0 || rawVal === 'false'
    return false
  }
  if (expr.startsWith('in.')) {
    const allowed = parseInValues(expr.slice(3))
    return allowed.includes(String(rawVal ?? ''))
  }
  if (expr.startsWith('ilike.') || expr.startsWith('like.')) {
    const isIlike = expr.startsWith('ilike.')
    const pattern = expr.slice(isIlike ? 6 : 5).replace(/%/g, '*')
    const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
    const regex = new RegExp(`^${escaped}$`, isIlike ? 'i' : '')
    return regex.test(String(rawVal ?? ''))
  }

  const numericOps: Array<[string, (a: number, b: number) => boolean, (a: string, b: string) => boolean]> = [
    ['gte.', (a, b) => a >= b, (a, b) => a >= b],
    ['gt.', (a, b) => a > b, (a, b) => a > b],
    ['lte.', (a, b) => a <= b, (a, b) => a <= b],
    ['lt.', (a, b) => a < b, (a, b) => a < b],
  ]

  for (const [prefix, numCmp, strCmp] of numericOps) {
    if (expr.startsWith(prefix)) {
      const target = expr.slice(prefix.length)
      if (rawVal === null || rawVal === undefined) return false
      if (typeof rawVal === 'number' && !Number.isNaN(Number(target))) {
        return numCmp(rawVal, Number(target))
      }
      return strCmp(String(rawVal), target)
    }
  }

  return true
}

function applyPostgrestFilters(rows: Record<string, unknown>[], searchParams: URLSearchParams): Record<string, unknown>[] {
  const reserved = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])
  let filtered = rows

  for (const [key, value] of searchParams.entries()) {
    if (reserved.has(key)) continue

    if (key === 'or') {
      const inner = value.startsWith('(') && value.endsWith(')') ? value.slice(1, -1) : value
      const branches = splitTopLevelCommas(inner)
      filtered = filtered.filter((row) =>
        branches.some((branch) => {
          const dotIdx = branch.indexOf('.')
          if (dotIdx === -1) return false
          const col = branch.slice(0, dotIdx)
          const expr = branch.slice(dotIdx + 1)
          return evaluateCondition(row, col, expr)
        }),
      )
      continue
    }

    filtered = filtered.filter((row) => evaluateCondition(row, key, value))
  }

  return filtered
}

function applyPostgrestOrdering(rows: Record<string, unknown>[], orderParam: string | null): Record<string, unknown>[] {
  if (!orderParam) return rows
  const specs = orderParam.split(',').map((item) => {
    const parts = item.trim().split('.')
    return {
      column: parts[0] || 'created_at',
      ascending: parts[1] !== 'desc',
    }
  })

  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      const va = a[spec.column]
      const vb = b[spec.column]
      if (va === vb) continue
      if (va === null || va === undefined) return 1
      if (vb === null || vb === undefined) return -1
      const cmp =
        typeof va === 'number' && typeof vb === 'number'
          ? va - vb
          : String(va).localeCompare(String(vb))
      if (cmp !== 0) return spec.ascending ? cmp : -cmp
    }
    return 0
  })
}

function applyRowLevelSecurity(
  table: string,
  rows: Record<string, unknown>[],
  actor: AuthenticatedActor | null,
): Record<string, unknown>[] {
  if (!actor) {
    if (table === 'properties') return rows.filter((r) => r.status === 'PUBLISHED')
    if (table === 'virtual_tours') return rows.filter((r) => r.status === 'PUBLISHED')
    if (table === 'agency_legal_profiles') return rows.filter((r) => r.status === 'ACTIVE')
    if (PUBLIC_READABLE_TABLES.has(table)) return rows
    return []
  }

  if (actor.role === 'ADMIN' || actor.role === 'AGENT') {
    return rows
  }

  const uid = actor.user.id
  if (table === 'client_favorites') {
    return rows.filter((r) => String(r.user_id) === uid)
  }
  if (table === 'notification_preferences') {
    return rows.filter((r) => String(r.user_id) === uid)
  }
  if (table === 'appointments' || table === 'appointments_v2') {
    return rows.filter(
      (r) =>
        String(r.client_id ?? r.user_id ?? '') === uid ||
        String(r.owner_id ?? '') === uid ||
        String(r.agent_id ?? '') === uid,
    )
  }
  if (table === 'deal_rooms') {
    return rows.filter(
      (r) =>
        String(r.primary_client_id ?? '') === uid ||
        String(r.owner_id ?? '') === uid ||
        String(r.agent_id ?? '') === uid,
    )
  }
  if (table === 'coin_redemptions' || table === 'coin_wallets' || table === 'coin_transactions') {
    return rows.filter((r) => String(r.user_id ?? r.id ?? '') === uid)
  }

  return rows
}

function pgrstJsonResponse(
  rows: Record<string, unknown>[],
  request: Request,
  totalCount: number,
  status = 200,
): Response {
  const accept = request.headers.get('Accept') || request.headers.get('accept') || ''
  const prefer = request.headers.get('Prefer') || request.headers.get('prefer') || ''
  const wantsSingleObject = accept.includes('application/vnd.pgrst.object+json')
  const wantsMinimal = prefer.includes('return=minimal')

  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  }

  if (prefer.includes('count=exact')) {
    headers['Content-Range'] =
      rows.length > 0 ? `0-${rows.length - 1}/${totalCount}` : `*/${totalCount}`
  }

  if (wantsSingleObject) {
    if (rows.length !== 1) {
      return new Response(
        JSON.stringify({
          code: 'PGRST116',
          details: `The result contains ${rows.length} rows`,
          hint: null,
          message: 'JSON object requested, multiple (or no) rows returned',
        }),
        { status: 406, headers },
      )
    }
    return new Response(JSON.stringify(rows[0]), { status: status === 201 ? 201 : 200, headers })
  }

  if (wantsMinimal && status !== 200) {
    return new Response(null, { status: 204, headers })
  }

  return new Response(JSON.stringify(rows), { status, headers })
}

function pgrstError(status: number, message: string, code = 'PGRST000'): Response {
  return new Response(
    JSON.stringify({ code, message, details: null, hint: null }),
    {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    },
  )
}

async function buildCoinSnapshot(
  store: SbStore,
  userId: string,
  extra?: Partial<{
    earned: number
    alreadyClaimed: boolean
    reason: 'awarded' | 'duplicate' | 'daily_limit'
    redemptionId: string
  }>,
) {
  const nowIso = new Date().toISOString()
  const wallets = await store.listTableRecords('coin_wallets')
  let wallet = wallets.find((w) => String(w.user_id || w.id) === userId)
  if (!wallet) {
    wallet = await store.upsertTableRecord('coin_wallets', userId, {
      id: userId,
      user_id: userId,
      balance: 50,
      lifetime_earned: 50,
      lifetime_spent: 0,
      current_streak: 1,
      last_claim_date: '',
      created_at: nowIso,
      updated_at: nowIso,
    })
  }

  const allTxs = await store.listTableRecords('coin_transactions')
  const transactions = allTxs
    .filter((t) => String(t.user_id) === userId)
    .sort((a, b) => String(b.timestamp || b.created_at).localeCompare(String(a.timestamp || a.created_at)))
    .slice(0, 50)

  const allRedemptions = await store.listTableRecords('coin_redemptions')
  const redemptions = allRedemptions
    .filter((r) => String(r.user_id) === userId)
    .sort((a, b) => String(b.requested_at || b.created_at).localeCompare(String(a.requested_at || a.created_at)))
    .map((r) => ({
      id: String(r.id),
      rewardId: String(r.reward_id || ''),
      title: String((r.reward_snapshot as { title?: string } | null)?.title || r.title || 'Recompensă HQS'),
      cost: Number(r.cost || 0),
      status: String(r.status || 'REQUESTED'),
      requestedAt: String(r.requested_at || r.created_at),
      resolvedAt: r.resolved_at ? String(r.resolved_at) : undefined,
      resolutionNote: r.resolution_note ? String(r.resolution_note) : undefined,
    }))

  return {
    wallet: {
      balance: Number(wallet.balance || 0),
      lifetimeEarned: Number(wallet.lifetime_earned || 0),
      lifetimeSpent: Number(wallet.lifetime_spent || 0),
      currentStreak: Number(wallet.current_streak || 0),
      lastClaimDate: String(wallet.last_claim_date || ''),
    },
    transactions,
    rewards: getDefaultCoinRewards(),
    redemptions,
    ...extra,
  }
}

export async function handleRpcRequest(
  store: SbStore,
  request: Request,
  fnName: string,
  actor: AuthenticatedActor | null,
): Promise<Response> {
  let args: Record<string, unknown> = {}
  if (request.method.toUpperCase() === 'POST') {
    try {
      const parsed = await request.json()
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        args = parsed as Record<string, unknown>
      }
    } catch {
      args = {}
    }
  }

  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    })

  if (fnName === 'is_admin_user') {
    return json(Boolean(actor && actor.isActive && actor.role === 'ADMIN'))
  }

  if (fnName === 'record_property_view') {
    const propertyId = String(args.p_property_id || args.property_id || '').trim()
    if (propertyId) {
      const day = new Date().toISOString().slice(0, 10)
      const metricId = `${propertyId}:${day}`
      const existing = (await store.listTableRecords('property_daily_metrics')).find((m) => String(m.id) === metricId)
      await store.upsertTableRecord('property_daily_metrics', metricId, {
        id: metricId,
        property_id: propertyId,
        metric_date: day,
        views_count: Number(existing?.views_count || 0) + 1,
        favorites_count: Number(existing?.favorites_count || 0),
        inquiries_count: Number(existing?.inquiries_count || 0),
      })
    }
    return json({ ok: true })
  }

  if (!actor || !actor.isActive) {
    return pgrstError(401, 'COIN_PROFILE_REQUIRED', '42501')
  }

  if (fnName === 'get_coin_account') {
    return json(await buildCoinSnapshot(store, actor.user.id))
  }

  if (fnName === 'claim_daily_coin_reward') {
    const today = new Date().toISOString().slice(0, 10)
    const snapshot = await buildCoinSnapshot(store, actor.user.id)
    if (snapshot.wallet.lastClaimDate === today) {
      return json(
        await buildCoinSnapshot(store, actor.user.id, {
          earned: 0,
          alreadyClaimed: true,
          reason: 'daily_limit',
        }),
      )
    }

    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
    const nextStreak = snapshot.wallet.lastClaimDate === yesterday ? snapshot.wallet.currentStreak + 1 : 1
    const rewardAmount = 15
    const nextBalance = snapshot.wallet.balance + rewardAmount
    const nowIso = new Date().toISOString()

    await store.upsertTableRecord('coin_wallets', actor.user.id, {
      id: actor.user.id,
      user_id: actor.user.id,
      balance: nextBalance,
      lifetime_earned: snapshot.wallet.lifetimeEarned + rewardAmount,
      lifetime_spent: snapshot.wallet.lifetimeSpent,
      current_streak: nextStreak,
      last_claim_date: today,
      updated_at: nowIso,
    })

    const txId = crypto.randomUUID()
    await store.upsertTableRecord('coin_transactions', txId, {
      id: txId,
      user_id: actor.user.id,
      type: 'daily_login',
      amount: rewardAmount,
      balanceAfter: nextBalance,
      description: `Bonus autentificare zilnică (serie ${nextStreak} zile)`,
      timestamp: nowIso,
      created_at: nowIso,
    })

    return json(
      await buildCoinSnapshot(store, actor.user.id, {
        earned: rewardAmount,
        alreadyClaimed: false,
        reason: 'awarded',
      }),
    )
  }

  if (fnName === 'redeem_coin_reward') {
    const rewardId = String(args.p_reward_id || '')
    const reward = getDefaultCoinRewards().find((r) => r.id === rewardId)
    if (!reward) return pgrstError(400, 'REWARD_NOT_FOUND')

    const snapshot = await buildCoinSnapshot(store, actor.user.id)
    if (snapshot.wallet.balance < reward.cost) {
      return pgrstError(400, 'INSUFFICIENT_COINS')
    }

    const nextBalance = snapshot.wallet.balance - reward.cost
    const nowIso = new Date().toISOString()
    await store.upsertTableRecord('coin_wallets', actor.user.id, {
      id: actor.user.id,
      user_id: actor.user.id,
      balance: nextBalance,
      lifetime_earned: snapshot.wallet.lifetimeEarned,
      lifetime_spent: snapshot.wallet.lifetimeSpent + reward.cost,
      current_streak: snapshot.wallet.currentStreak,
      last_claim_date: snapshot.wallet.lastClaimDate,
      updated_at: nowIso,
    })

    const redemptionId = crypto.randomUUID()
    await store.upsertTableRecord('coin_redemptions', redemptionId, {
      id: redemptionId,
      user_id: actor.user.id,
      reward_id: reward.id,
      title: reward.title,
      reward_snapshot: reward,
      cost: reward.cost,
      status: 'REQUESTED',
      requested_at: nowIso,
      created_at: nowIso,
    })

    const txId = crypto.randomUUID()
    await store.upsertTableRecord('coin_transactions', txId, {
      id: txId,
      user_id: actor.user.id,
      type: 'reward_redemption',
      amount: -reward.cost,
      balanceAfter: nextBalance,
      description: `Revendicare: ${reward.title}`,
      timestamp: nowIso,
      relatedId: redemptionId,
      created_at: nowIso,
    })

    return json(await buildCoinSnapshot(store, actor.user.id, { redemptionId }))
  }

  if (fnName === 'admin_resolve_coin_redemption') {
    if (actor.role !== 'ADMIN') return pgrstError(403, 'Forbidden')
    const redemptionId = String(args.p_redemption_id || '')
    const nextStatus = String(args.p_status || 'FULFILLED')
    const note = String(args.p_note || '')
    const redemptions = await store.listTableRecords('coin_redemptions')
    const target = redemptions.find((r) => String(r.id) === redemptionId)
    if (!target) return pgrstError(404, 'Redemption not found')

    const nowIso = new Date().toISOString()
    await store.upsertTableRecord('coin_redemptions', redemptionId, {
      ...target,
      status: nextStatus,
      resolved_at: nowIso,
      resolution_note: note,
      updated_at: nowIso,
    })

    if (nextStatus === 'REJECTED' && target.status === 'REQUESTED') {
      const userId = String(target.user_id)
      const cost = Number(target.cost || 0)
      const userSnap = await buildCoinSnapshot(store, userId)
      await store.upsertTableRecord('coin_wallets', userId, {
        id: userId,
        user_id: userId,
        balance: userSnap.wallet.balance + cost,
        lifetime_earned: userSnap.wallet.lifetimeEarned,
        lifetime_spent: Math.max(0, userSnap.wallet.lifetimeSpent - cost),
        current_streak: userSnap.wallet.currentStreak,
        last_claim_date: userSnap.wallet.lastClaimDate,
        updated_at: nowIso,
      })
    }

    return json({ ok: true })
  }

  if (fnName === 'reassign_leads_automatically') {
    const profiles = await store.listTableRecords('profiles')
    const activeAgents = profiles.filter((p) => p.role === 'AGENT' && p.is_active !== false)
    if (activeAgents.length === 0) return json(0)
    const leads = await store.listTableRecords('leads')
    let assignedCount = 0
    for (const lead of leads) {
      if (!lead.agent_id) {
        const agent = activeAgents[assignedCount % activeAgents.length]!
        await store.upsertTableRecord('leads', String(lead.id), {
          ...lead,
          agent_id: agent.id,
          updated_at: new Date().toISOString(),
        })
        assignedCount++
      }
    }
    return json(assignedCount)
  }

  if (fnName === 'transition_deal_offer') {
    const offerId = String(args.p_offer_id || '')
    const nextStatus = String(args.p_next_status || args.p_action || 'ACCEPTED').toUpperCase()
    const offers = await store.listTableRecords('property_offers')
    const target = offers.find((o) => String(o.id) === offerId)
    if (!target) return pgrstError(404, 'Oferta nu a fost găsită.')
    const nowIso = new Date().toISOString()
    const updated = await store.upsertTableRecord('property_offers', offerId, {
      ...target,
      status: nextStatus,
      updated_at: nowIso,
    })
    return json(updated)
  }

  if (fnName === 'update_deal_next_step') {
    const dealId = String(args.p_deal_id || '')
    const deals = await store.listTableRecords('deal_rooms')
    const target = deals.find((d) => String(d.id) === dealId)
    if (!target) return pgrstError(404, 'Deal Room inexistent.')
    const nowIso = new Date().toISOString()
    const updated = await store.upsertTableRecord('deal_rooms', dealId, {
      ...target,
      ...(args.p_next_step !== undefined ? { next_step: args.p_next_step } : {}),
      ...(args.p_next_step_due_at !== undefined ? { next_step_due_at: args.p_next_step_due_at } : {}),
      ...(args.p_stage !== undefined ? { stage: args.p_stage } : {}),
      updated_at: nowIso,
    })
    return json(updated)
  }

  return json({ ok: true })
}

export async function handlePostgrestRequest(
  store: SbStore,
  request: Request,
  subpath: string,
  url: URL,
  actor: AuthenticatedActor | null,
): Promise<Response> {
  const cleanPath = subpath.replace(/^\/+/, '')
  if (!cleanPath) return pgrstError(404, 'Missing table name')

  if (cleanPath.startsWith('rpc/')) {
    const fnName = cleanPath.slice(4)
    return handleRpcRequest(store, request, fnName, actor)
  }

  const table = cleanPath.split('/')[0]!
  const method = request.method.toUpperCase()
  const selectNode = parseSelectSpec(url.searchParams.get('select'))

  // GET / HEAD
  if (method === 'GET' || method === 'HEAD') {
    if (!actor && !PUBLIC_READABLE_TABLES.has(table)) {
      return pgrstError(401, 'JWT required', 'PGRST301')
    }

    const allRows = applyRowLevelSecurity(table, await store.listTableRecords(table), actor)
    const filtered = applyPostgrestFilters(allRows, url.searchParams)
    const totalCount = filtered.length
    const ordered = applyPostgrestOrdering(filtered, url.searchParams.get('order'))

    const offset = Math.max(0, Number.parseInt(url.searchParams.get('offset') || '0', 10) || 0)
    const limitParam = url.searchParams.get('limit')
    const limit = limitParam ? Math.max(0, Number.parseInt(limitParam, 10) || 0) : ordered.length
    const sliced = ordered.slice(offset, offset + limit)
    const projected = await projectRows(store, table, sliced, selectNode)

    return pgrstJsonResponse(projected, request, totalCount, 200)
  }

  // Write operations require an active authenticated account
  if (!actor) {
    return pgrstError(401, 'Authentication required', '42501')
  }
  if (!actor.isActive) {
    return pgrstError(403, 'Account suspended', '42501')
  }

  let rawBody: unknown = null
  if (method === 'POST' || method === 'PATCH' || method === 'PUT') {
    try {
      rawBody = await request.json()
    } catch {
      rawBody = {}
    }
  }

  // POST (insert / upsert)
  if (method === 'POST') {
    const items = (Array.isArray(rawBody) ? rawBody : [rawBody]).filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'),
    )
    const prefer = request.headers.get('Prefer') || request.headers.get('prefer') || ''
    const onConflictCols = (url.searchParams.get('on_conflict') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const isUpsert =
      prefer.includes('resolution=merge-duplicates') || prefer.includes('resolution=ignore-duplicates')
    const ignoreDuplicates = prefer.includes('resolution=ignore-duplicates')

    const existingRows = await store.listTableRecords(table)
    const savedRows: Record<string, unknown>[] = []
    const nowIso = new Date().toISOString()

    for (const item of items) {
      let matchedExisting: Record<string, unknown> | undefined
      if (isUpsert && onConflictCols.length > 0) {
        matchedExisting = existingRows.find((r) =>
          onConflictCols.every((col) => String(r[col] ?? '') === String(item[col] ?? '')),
        )
      } else if (isUpsert && typeof item.id === 'string') {
        matchedExisting = existingRows.find((r) => String(r.id) === item.id)
      }

      if (matchedExisting && ignoreDuplicates) {
        savedRows.push(matchedExisting)
        continue
      }

      const id = String(matchedExisting?.id || item.id || crypto.randomUUID())
      const safeItem = { ...item }
      if (table === 'profiles') {
        if (actor.role !== 'ADMIN' && id !== actor.user.id) {
          continue
        }
        if (actor.role !== 'ADMIN') {
          delete safeItem.is_active
          if (safeItem.role !== undefined && !['CLIENT', 'OWNER'].includes(String(safeItem.role))) {
            delete safeItem.role
          }
        }
      }
      const nextRow: Record<string, unknown> = {
        ...matchedExisting,
        ...safeItem,
        id,
        created_at: String(matchedExisting?.created_at || safeItem.created_at || nowIso),
        updated_at: String(safeItem.updated_at || nowIso),
      }

      if (table === 'appointments' && !nextRow.agent_id) {
        nextRow.agent_id = '11111111-1111-4111-8111-111111111103'
      }

      const persisted = await store.upsertTableRecord(table, id, nextRow)
      savedRows.push(persisted)

      // Auto-create linked Deal Room when a viewing appointment is booked so Dashboard & Deal Room populate seamlessly
      if (table === 'appointments' && !matchedExisting) {
        const dealId = crypto.randomUUID()
        await store.upsertTableRecord('deal_rooms', dealId, {
          id: dealId,
          property_id: persisted.property_id || persisted.property_reference || '',
          primary_client_id: persisted.client_id || actor.user.id,
          agent_id: persisted.agent_id || '11111111-1111-4111-8111-111111111103',
          title: `Dosar: ${String(persisted.property_title || 'Vizionare proprietate')}`,
          stage: 'VIEWING',
          status: 'ACTIVE',
          next_step: 'Confirmarea vizionării și semnarea fișei digitale',
          next_step_due_at: persisted.start_at || nowIso,
          created_at: nowIso,
          updated_at: nowIso,
        })
        const linkId = crypto.randomUUID()
        await store.upsertTableRecord('deal_appointments', linkId, {
          id: linkId,
          deal_id: dealId,
          appointment_id: id,
          created_at: nowIso,
        })
      }

      if (table === 'legal_document_requests' && !matchedExisting) {
        const evId = String(Date.now())
        await store.upsertTableRecord('legal_document_request_events', evId, {
          id: Number(evId),
          request_id: id,
          actor_id: actor.user.id,
          event_type: 'REQUESTED',
          metadata: {},
          created_at: nowIso,
        })
      }
    }

    const projected = await projectRows(store, table, savedRows, selectNode)
    return pgrstJsonResponse(projected, request, projected.length, 201)
  }

  // PATCH (update)
  if (method === 'PATCH') {
    const patch =
      rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>)
        : {}
    const accessibleRows = applyRowLevelSecurity(table, await store.listTableRecords(table), actor)
    const matching = applyPostgrestFilters(accessibleRows, url.searchParams)
    const updatedRows: Record<string, unknown>[] = []
    const nowIso = new Date().toISOString()

    for (const row of matching) {
      const rowId = String(row.id)
      const safePatch = { ...patch }

      if (table === 'profiles') {
        if (actor.role !== 'ADMIN' && rowId !== actor.user.id) {
          continue
        }
        if (actor.role !== 'ADMIN') {
          delete safePatch.is_active
          if (safePatch.role !== undefined && !['CLIENT', 'OWNER'].includes(String(safePatch.role))) {
            delete safePatch.role
          }
        }
      }

      const merged = await store.upsertTableRecord(table, rowId, {
        ...row,
        ...safePatch,
        id: rowId,
        updated_at: String(safePatch.updated_at || nowIso),
      })
      updatedRows.push(merged)

      if (table === 'profiles' && rowId === actor.user.id && typeof safePatch.full_name === 'string') {
        await store.updateUser(actor.user.id, {
          user_metadata: {
            ...actor.user.user_metadata,
            full_name: safePatch.full_name,
            name: safePatch.full_name,
          },
          updated_at: nowIso,
        })
      }
    }

    const projected = await projectRows(store, table, updatedRows, selectNode)
    return pgrstJsonResponse(projected, request, projected.length, 200)
  }

  // DELETE
  if (method === 'DELETE') {
    const accessibleRows = applyRowLevelSecurity(table, await store.listTableRecords(table), actor)
    const matching = applyPostgrestFilters(accessibleRows, url.searchParams)
    for (const row of matching) {
      if (table === 'profiles' && actor.role !== 'ADMIN') continue
      await store.deleteTableRecord(table, String(row.id))
    }
    const projected = await projectRows(store, table, matching, selectNode)
    return pgrstJsonResponse(projected, request, projected.length, 200)
  }

  return pgrstError(405, `Method ${method} not supported`)
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

const PUBLIC_STORAGE_BUCKETS = new Set([
  'listing-photos',
  'property-photos',
  'virtual-tours',
  'avatars',
])

function canAccessPrivateObject(actor: AuthenticatedActor | null, objectPath: string): boolean {
  if (!actor || !actor.isActive) return false
  if (actor.role === 'ADMIN' || actor.role === 'AGENT') return true
  return objectPath.startsWith(`${actor.user.id}/`) || objectPath.includes(`/${actor.user.id}/`)
}

export async function handleStorageRequest(
  store: SbStore,
  request: Request,
  subpath: string,
  url: URL,
  actor: AuthenticatedActor | null,
): Promise<Response> {
  const method = request.method.toUpperCase()
  const clean = subpath.replace(/^\/+/, '')

  // GET /storage/v1/object/public/<bucket>/<...path> or /storage/v1/object/sign/<bucket>/<...path>?token=...
  if (method === 'GET' && clean.startsWith('object/')) {
    const parts = clean.slice('object/'.length).split('/')
    const isPublicOrSigned = parts[0] === 'public' || parts[0] === 'sign' || parts[0] === 'authenticated'
    const bucket = isPublicOrSigned ? parts[1] : parts[0]
    const objectPath = decodeURIComponent((isPublicOrSigned ? parts.slice(2) : parts.slice(1)).join('/'))
    if (!bucket || !objectPath) return pgrstError(400, 'Invalid storage path')

    const isPublicBucket = PUBLIC_STORAGE_BUCKETS.has(bucket)
    if (!isPublicBucket) {
      const signedToken = url.searchParams.get('token')
      let tokenValid = false
      if (signedToken) {
        const secret = await store.getJwtSecret()
        const payload = await verifyJwtHs256(signedToken, secret)
        tokenValid = Boolean(
          payload &&
          payload.purpose === 'storage_sign' &&
          payload.bucket === bucket &&
          payload.path === objectPath,
        )
      }
      if (!tokenValid && !canAccessPrivateObject(actor, objectPath)) {
        return pgrstError(actor ? 403 : 401, actor ? 'Forbidden' : 'Authentication required')
      }
    }

    const obj = await store.getStorageObject(bucket, objectPath)
    if (!obj) return pgrstError(404, 'Object not found')

    return new Response(base64ToBytes(obj.data_base64) as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': obj.content_type || 'application/octet-stream',
        'Cache-Control': isPublicBucket ? 'public, max-age=3600' : 'private, no-store',
      },
    })
  }

  // POST /storage/v1/object/sign/<bucket>/<...path>
  if (method === 'POST' && clean.startsWith('object/sign/')) {
    if (!actor || !actor.isActive) return pgrstError(actor ? 403 : 401, 'Authentication required')
    const rest = clean.slice('object/sign/'.length)
    const slashIdx = rest.indexOf('/')
    const bucket = slashIdx === -1 ? rest : rest.slice(0, slashIdx)
    const objectPath = slashIdx === -1 ? '' : decodeURIComponent(rest.slice(slashIdx + 1))
    if (!bucket || !objectPath) return pgrstError(400, 'Invalid storage path')
    if (!PUBLIC_STORAGE_BUCKETS.has(bucket) && !canAccessPrivateObject(actor, objectPath)) {
      return pgrstError(403, 'Forbidden')
    }
    let expiresIn = 120
    try {
      const body = (await request.json()) as { expiresIn?: unknown }
      if (typeof body.expiresIn === 'number' && Number.isFinite(body.expiresIn)) {
        expiresIn = Math.min(3600, Math.max(15, Math.floor(body.expiresIn)))
      }
    } catch {
      // default 120s
    }
    const secret = await store.getJwtSecret()
    const nowSec = Math.floor(Date.now() / 1000)
    const token = await signJwtHs256(
      { purpose: 'storage_sign', bucket, path: objectPath, iat: nowSec, exp: nowSec + expiresIn },
      secret,
    )
    return new Response(
      JSON.stringify({ signedURL: `/object/sign/${rest}?token=${encodeURIComponent(token)}` }),
      { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } },
    )
  }

  // POST or PUT /storage/v1/object/<bucket>/<...path>
  if ((method === 'POST' || method === 'PUT') && clean.startsWith('object/')) {
    if (!actor || !actor.isActive) return pgrstError(actor ? 403 : 401, 'Authentication required')
    const parts = clean.slice('object/'.length).split('/')
    const bucket = parts[0]
    const objectPath = decodeURIComponent(parts.slice(1).join('/'))
    if (!bucket || !objectPath) return pgrstError(400, 'Invalid upload target')

    const arrayBuffer = await request.arrayBuffer()
    const bytes = new Uint8Array(arrayBuffer)
    if (bytes.byteLength > 6 * 1024 * 1024) {
      return pgrstError(413, 'Fișierul depășește limita de 6 MB.')
    }

    const contentType = request.headers.get('Content-Type') || 'application/octet-stream'
    await store.putStorageObject({
      bucket,
      path: objectPath,
      content_type: contentType,
      data_base64: bytesToBase64(bytes),
      byte_size: bytes.byteLength,
      created_at: new Date().toISOString(),
    })

    return new Response(
      JSON.stringify({ Key: `${bucket}/${objectPath}`, Id: `${bucket}/${objectPath}` }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }

  // DELETE /storage/v1/object/<bucket>
  if (method === 'DELETE' && clean.startsWith('object/')) {
    if (!actor || !actor.isActive) return pgrstError(actor ? 403 : 401, 'Authentication required')
    const bucket = clean.slice('object/'.length).split('/')[0] || ''
    try {
      const body = (await request.json()) as { prefixes?: string[] }
      for (const prefix of body.prefixes || []) {
        if (!canAccessPrivateObject(actor, prefix)) return pgrstError(403, 'Forbidden')
        await store.deleteStorageObject(bucket, prefix)
      }
    } catch {
      const parts = clean.slice('object/'.length).split('/')
      const path = decodeURIComponent(parts.slice(1).join('/'))
      if (bucket && path) {
        if (!canAccessPrivateObject(actor, path)) return pgrstError(403, 'Forbidden')
        await store.deleteStorageObject(bucket, path)
      }
    }
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  return pgrstError(404, `Storage endpoint not found: ${url.pathname}`)
}
