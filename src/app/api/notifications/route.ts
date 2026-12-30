import { NextRequest, NextResponse } from 'next/server'
import { ensureAlertTables } from '@/lib/alert-runner'
import { getSafeDb } from '@/lib/edge-db'
import { requireAuthenticatedAccount } from '@/lib/server-admin-auth'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

/**
 * In-app alert notifications for the signed-in account (Phase 5 slice 3).
 * Rows are produced by the alert runner; this route only reads and marks
 * read, always scoped to the authenticated email.
 */
export async function GET(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if ('response' in account) return account.response
  if (!account.email) {
    return NextResponse.json({ notifications: [], unread: 0 })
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
    const rows = await db.alertNotification.findMany({
      where: { email: account.email },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    const notifications = rows.map((row: (typeof rows)[number]) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      message: row.message,
      propertySlug: row.propertySlug,
      // deal_message/deal_offer rows carry the deal id in alertId; the
      // link opens the case file, not the listing.
      href:
        row.kind === 'deal_message' || row.kind === 'deal_offer'
          ? `/cont/tranzactii?deal=${row.alertId}`
          : row.kind === 'viewing_request'
            ? '/cont/vizionari'
            : row.kind === 'weekly_digest'
              ? '/cont/profil'
              : `/proprietati/${row.propertySlug}`,
      read: row.readAt != null,
      createdAt:
        row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    }))
    return NextResponse.json(
      { notifications, unread: notifications.filter((item: { read: boolean }) => !item.read).length },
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
      const rows = await db.alertNotification.findMany({
        where: { email: account.email },
        take: 200,
      })
      for (const row of rows) {
        if (row.readAt == null) {
          await db.alertNotification.update({ where: { id: row.id }, data: { readAt } })
        }
      }
    } else {
      const row = await db.alertNotification.findUnique({ where: { id: parsed.data.id } })
      // Uniform 404 for missing/foreign rows, same as price-alerts.
      if (!row || row.email.trim().toLowerCase() !== account.email) {
        return NextResponse.json({ error: 'Notificarea nu a fost găsită.' }, { status: 404 })
      }
      await db.alertNotification.update({ where: { id: row.id }, data: { readAt } })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Notifications update error:', error)
    return NextResponse.json({ error: 'Eroare la actualizarea notificărilor.' }, { status: 500 })
  }
}
