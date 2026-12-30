import { NextRequest, NextResponse } from 'next/server'
import { ensureAlertTables } from '@/lib/alert-runner'
import { getSafeDb } from '@/lib/edge-db'
import {
  NOTIFICATION_KINDS_BY_CATEGORY,
  categoryForKind,
  isNotificationCategory,
  type NotificationCategory,
} from '@/lib/notification-center'
import { requireAuthenticatedAccount } from '@/lib/server-admin-auth'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const MAX_LIMIT = 100
const DEFAULT_LIMIT = 50

function parseBoundedInt(raw: string | null, fallback: number, max: number): number {
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return fallback
  return Math.min(Math.floor(value), max)
}

/** Prisma where fragment for a category; 'other' = no known kind. */
function categoryWhere(category: NotificationCategory): Record<string, unknown> {
  if (category === 'other') {
    return {
      kind: {
        notIn: Object.values(NOTIFICATION_KINDS_BY_CATEGORY).flat(),
      },
    }
  }
  return { kind: { in: [...NOTIFICATION_KINDS_BY_CATEGORY[category]] } }
}

/**
 * In-app notifications for the signed-in account (Phase 5 slice 3;
 * Phase 37 filters/counts/mark-all). Rows are produced by the real
 * senders (alert runner, viewing/deal-message/offer fan-out, digest);
 * this route only reads and marks read, always scoped to the
 * authenticated email.
 *
 * Counts are server totals (count queries), never page-derived:
 * `unread` is the account's full unread total, `total` the full row
 * count, `countsByCategory` full per-category totals. The page itself
 * is bounded by limit/offset and the optional category/unread filter.
 */
export async function GET(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if ('response' in account) return account.response
  if (!account.email) {
    return NextResponse.json({
      notifications: [],
      unread: 0,
      total: 0,
      countsByCategory: {},
      limit: DEFAULT_LIMIT,
      offset: 0,
      hasMore: false,
    })
  }

  const params = request.nextUrl.searchParams
  const categoryParam = params.get('category')
  const category =
    categoryParam && isNotificationCategory(categoryParam) ? categoryParam : null
  if (categoryParam && !category) {
    return NextResponse.json({ error: 'Categorie invalidă.' }, { status: 400 })
  }
  const unreadOnly = params.get('unread') === '1'
  const limit = Math.max(1, parseBoundedInt(params.get('limit'), DEFAULT_LIMIT, MAX_LIMIT))
  const offset = parseBoundedInt(params.get('offset'), 0, 10_000)

  const db = await getSafeDb()
  if (!db) {
    return NextResponse.json(
      { error: 'Serviciul de notificări nu este disponibil.' },
      { status: 503 },
    )
  }

  try {
    await ensureAlertTables(db)
    const where: Record<string, unknown> = { email: account.email }
    if (category) Object.assign(where, categoryWhere(category))
    if (unreadOnly) where.readAt = null

    const [rows, filteredTotal, total, unread, kindGroups] = await Promise.all([
      db.alertNotification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      db.alertNotification.count({ where }),
      db.alertNotification.count({ where: { email: account.email } }),
      db.alertNotification.count({ where: { email: account.email, readAt: null } }),
      db.alertNotification.groupBy({
        by: ['kind'],
        where: { email: account.email },
        _count: { _all: true },
      }),
    ])

    const countsByCategory: Partial<Record<NotificationCategory, number>> = {}
    for (const group of kindGroups as Array<{
      kind: string
      _count: { _all: number } | number
    }>) {
      const count =
        typeof group._count === 'number' ? group._count : group._count?._all ?? 0
      const key = categoryForKind(group.kind)
      countsByCategory[key] = (countsByCategory[key] ?? 0) + count
    }

    const notifications = rows.map((row: (typeof rows)[number]) => ({
      id: row.id,
      kind: row.kind,
      category: categoryForKind(row.kind),
      title: row.title,
      message: row.message,
      propertySlug: row.propertySlug,
      // deal_message/deal_offer rows carry the deal id in alertId; the
      // link opens the case file, not the listing.
      href:
        row.kind === 'deal_message' || row.kind === 'deal_offer'
          ? `/cont/tranzactii?deal=${encodeURIComponent(row.alertId ?? '')}`
          : row.kind === 'viewing_request'
            ? '/cont/vizionari'
            : row.kind === 'weekly_digest'
              ? '/cont/profil'
              : `/proprietati/${encodeURIComponent(row.propertySlug ?? '')}`,
      read: row.readAt != null,
      createdAt:
        row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    }))
    return NextResponse.json(
      {
        notifications,
        unread,
        total,
        filteredTotal,
        countsByCategory,
        limit,
        offset,
        hasMore: offset + notifications.length < filteredTotal,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('Notifications list error:', error)
    return NextResponse.json({ error: 'Eroare la încărcarea notificărilor.' }, { status: 500 })
  }
}

const patchSchema = z.object({
  id: z.string().min(1).optional(),
  all: z.boolean().optional(),
  category: z
    .enum(['alerts', 'saved_search', 'viewing', 'deal_message', 'offer', 'digest', 'other'])
    .optional(),
})

export async function PATCH(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if ('response' in account) return account.response
  if (!account.email) {
    return NextResponse.json({ error: 'Contul nu are o adresă de email validă.' }, { status: 422 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Date invalide.' }, { status: 400 })
  }
  const parsed = patchSchema.safeParse(body)
  if (!parsed.success || (!parsed.data.id && !parsed.data.all)) {
    return NextResponse.json({ error: 'Date invalide.' }, { status: 400 })
  }

  const db = await getSafeDb()
  if (!db) {
    return NextResponse.json(
      { error: 'Serviciul de notificări nu este disponibil.' },
      { status: 503 },
    )
  }

  try {
    await ensureAlertTables(db)
    const readAt = new Date()
    if (parsed.data.all) {
      // One updateMany over every unread row in scope — the previous
      // take:200 loop silently left rows unread past the cap while
      // reporting success. `marked` is the real affected count.
      const where: Record<string, unknown> = {
        email: account.email,
        readAt: null,
      }
      if (parsed.data.category) {
        Object.assign(where, categoryWhere(parsed.data.category))
      }
      const result = await db.alertNotification.updateMany({
        where,
        data: { readAt },
      })
      const unread = await db.alertNotification.count({
        where: { email: account.email, readAt: null },
      })
      return NextResponse.json({ success: true, marked: result.count, unread })
    }
    const row = await db.alertNotification.findUnique({ where: { id: parsed.data.id } })
    // Uniform 404 for missing/foreign rows, same as price-alerts.
    if (!row || row.email.trim().toLowerCase() !== account.email) {
      return NextResponse.json({ error: 'Notificarea nu a fost găsită.' }, { status: 404 })
    }
    await db.alertNotification.update({ where: { id: row.id }, data: { readAt } })
    return NextResponse.json({ success: true, marked: row.readAt == null ? 1 : 0 })
  } catch (error) {
    console.error('Notifications update error:', error)
    return NextResponse.json({ error: 'Eroare la actualizarea notificărilor.' }, { status: 500 })
  }
}
