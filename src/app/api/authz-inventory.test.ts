import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Route authorization inventory (Phase 6 slice 2).
 *
 * Every API route must be classified here. Adding a route without a
 * classification fails this test, so a new endpoint cannot silently ship
 * without an explicit auth decision. Guarded routes must actually call a
 * server-admin-auth guard (or the alert-run secret check); public mutating
 * routes must be rate-limited, read-only, or closed.
 */

const API_ROOT = path.join(process.cwd(), 'src/app/api')

type Classification =
  | 'admin'
  | 'staff'
  | 'authenticated'
  | 'role:OWNER,AGENT,ADMIN'
  | 'role:AGENT,ADMIN'
  | 'api-key'
  | 'secret-or-admin'
  | 'webhook-secret'
  | 'd1-auth-gateway'
  | 'public-read'
  | 'public-rate-limited'
  | 'public-readonly-post'
  | 'closed'

const CLASSIFICATION: Record<string, Classification> = {
  'admin/agent-reviews/route.ts': 'admin',
  'admin/audit-log/route.ts': 'admin',
  'admin/dashboard/route.ts': 'admin',
  // Phase 117: admin duplicate merge execution (dry-run + execute).
  'admin/duplicate-merge/route.ts': 'admin',
  // Phase 87: admin funnel aggregates (counts + denominators only).
  'admin/funnel/route.ts': 'admin',
  // Phase 82: admin moderation queue/decisions.
  'admin/listing-reports/route.ts': 'admin',
  'admin/virtual-tours/route.ts': 'admin',
  'agent-reviews/route.ts': 'authenticated',
  // GDPR export + deletion request (Phase 69): authenticated,
  // own-data only, per-account rate-limited.
  'account/data-export/route.ts': 'authenticated',
  'account/deletion-request/route.ts': 'authenticated',
  // Agent API (Phase 48): session-authenticated key/webhook
  // management for AGENT/ADMIN; v1 reads authenticate with the
  // hashed, scoped, expiring API key itself (requireAgentApiKey).
  'agent-api/keys/[id]/route.ts': 'role:AGENT,ADMIN',
  'agent-api/keys/route.ts': 'role:AGENT,ADMIN',
  'agent-api/v1/me/route.ts': 'api-key',
  'agent-api/v1/properties/route.ts': 'api-key',
  'agent-api/v1/viewings/route.ts': 'api-key',
  'agent-api/webhooks/[id]/route.ts': 'role:AGENT,ADMIN',
  'agent-api/webhooks/[id]/test/route.ts': 'role:AGENT,ADMIN',
  'agent-api/webhooks/route.ts': 'role:AGENT,ADMIN',
  'ai-chat/route.ts': 'public-rate-limited',
  'ai-listing-description/route.ts': 'role:OWNER,AGENT,ADMIN',
  // Bearer-token .ics feed (Phase 35): token is the credential,
  // stored hashed + revocable; rate-limited, read-only.
  'calendar-feed/[token]/route.ts': 'public-rate-limited',
  'alerts/run/route.ts': 'secret-or-admin',
  'appointments-v2/[id]/route.ts': 'authenticated',
  'appointments-v2/document-checklists/[id]/route.ts': 'authenticated',
  'appointments-v2/document-checklists/route.ts': 'authenticated',
  'appointments-v2/notification-preferences/route.ts': 'authenticated',
  'appointments-v2/notify/route.ts': 'authenticated',
  'appointments-v2/route.ts': 'authenticated',
  'appointments-v2/signatures/[id]/route.ts': 'authenticated',
  'appointments-v2/signatures/route.ts': 'authenticated',
  'client-errors/route.ts': 'public-rate-limited',
  'commute/route.ts': 'public-rate-limited',
  'contact/route.ts': 'public-rate-limited',
  // Phase 83: reveal authenticated+rate-limited; opt-in AGENT/ADMIN own.
  'contact-reveal/route.ts': 'authenticated',
  // Shared document download (Phase 55): bearer token is the
  // credential, stored hashed + expiring + revocable; rate-limited,
  // read-only, neutral 404.
  'document-share/[token]/route.ts': 'public-rate-limited',
  'deals/messages/notify/route.ts': 'authenticated',
  'deals/offers/notify/route.ts': 'authenticated',
  // Phase 87: funnel intake, allowlist-only aggregate counters, no PII.
  'funnel/route.ts': 'public-rate-limited',
  'geocode/route.ts': 'public-rate-limited',
  'health/route.ts': 'public-read',
  // Phase 82: report (attributable) + own-listing appeal, authenticated.
  'listing-reports/route.ts': 'authenticated',
  'leads/[id]/route.ts': 'staff',
  'leads/route.ts': 'staff',
  'market-data/route.ts': 'public-read',
  'newsletter/route.ts': 'public-rate-limited',
  'notifications/digest/route.ts': 'authenticated',
  'notifications/route.ts': 'authenticated',
  'offers/[id]/route.ts': 'staff',
  'offers/route.ts': 'staff',
  'price-alerts/[id]/route.ts': 'authenticated',
  'price-alerts/route.ts': 'authenticated',
  'properties/[slug]/osm/route.ts': 'public-read',
  'properties/[slug]/route.ts': 'public-read',
  'properties/compare/route.ts': 'public-readonly-post',
  // Phase 81: confirm-still-available, OWNER own / AGENT assigned / ADMIN.
  'properties/freshness/route.ts': 'role:OWNER,AGENT,ADMIN',
  'properties/route.ts': 'public-read',
  'properties/trust/route.ts': 'role:OWNER,AGENT,ADMIN',
  // Self-hosted D1-backed Auth/REST/Storage gateway: enforces bearer JWT & RLS internally.
  'sb/[...path]/route.ts': 'd1-auth-gateway',
  'search/suggestions/route.ts': 'public-read',
  'signing/webhook/route.ts': 'webhook-secret',
  'valuation/route.ts': 'public-rate-limited',
  'viewings/notify/route.ts': 'authenticated',
  'vizionari/route.ts': 'closed',
  'zones/[slug]/osm/route.ts': 'public-read',
  'zones/route.ts': 'public-read',
}

const GUARD_BY_CLASS: Partial<Record<Classification, RegExp>> = {
  admin: /requireAdmin\(/,
  staff: /requireStaff\(/,
  authenticated: /requireAuthenticatedAccount\(|requireStaff\(/,
  'role:OWNER,AGENT,ADMIN': /requireAccountRole\(/,
  'role:AGENT,ADMIN': /requireAccountRole\(/,
  'api-key': /requireAgentApiKey\(/,
  'secret-or-admin': /secretMatches\(/,
  'webhook-secret': /verifySigningWebhook\(/,
  'd1-auth-gateway': /handleD1SupabaseRequest\(/,
}

function routeFiles(dir: string, prefix = ''): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    const rel = prefix ? `${prefix}/${entry}` : entry
    if (statSync(full).isDirectory()) found.push(...routeFiles(full, rel))
    else if (entry === 'route.ts') found.push(rel)
  }
  return found.sort()
}

describe('API route authorization inventory', () => {
  const files = routeFiles(API_ROOT)

  it('classifies every API route (new routes must declare their auth)', () => {
    expect(files).toEqual(Object.keys(CLASSIFICATION).sort())
  })

  it.each(Object.entries(CLASSIFICATION))('%s enforces its classification (%s)', (file, classification) => {
    const source = readFileSync(path.join(API_ROOT, file), 'utf8')
    const guard = GUARD_BY_CLASS[classification]
    if (guard) {
      expect(source).toMatch(guard)
      if (classification === 'api-key') {
        expect(source).toContain("from '@/lib/agent-api-server'")
      } else if (classification === 'd1-auth-gateway') {
        expect(source).toContain("from '@/lib/sb-d1/handler'")
      } else if (classification !== 'webhook-secret') {
        expect(source).toContain("from '@/lib/server-admin-auth'")
      }
    }
    if (classification === 'public-rate-limited') {
      expect(source).toMatch(/rateLimiter|RateLimiter|rateLimit|429/)
    }
    if (classification === 'closed') {
      expect(source).toContain('410')
    }
    if (classification === 'public-read' || classification === 'public-readonly-post') {
      // Public reads must not write: no insert/update/delete/upsert calls.
      expect(source).not.toMatch(/\.(insert|update|delete|upsert)\(/)
    }
  })

  it('every mutating handler is guarded, rate-limited, read-only, or closed', () => {
    for (const file of files) {
      const source = readFileSync(path.join(API_ROOT, file), 'utf8')
      const mutates = /export async function (POST|PUT|PATCH|DELETE)/.test(source)
        || /export const (POST|PUT|PATCH|DELETE) =/.test(source)
      if (!mutates) continue
      const classification = CLASSIFICATION[file]
      expect(
        classification,
        `${file} mutates but is classified ${classification}`,
      ).not.toBe('public-read')
    }
  })
})
