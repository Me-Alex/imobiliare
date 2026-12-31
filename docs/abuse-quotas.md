# Abuse/spam quotas + moderation signals (Phase 97)

Status: done locally. No migration. Canonical registry:
`src/lib/account-quotas.ts`, guard-tested against every
`checkGlobalRateLimit` call site (a route change without a registry
update fails tests; a new limited route must register).

## Per-account quotas (bucket = signed-in user id, hashed in D1)

| Route key | Limit | Bounds |
| --- | --- | --- |
| contact-reveal | 20/hour | agent contact disclosures |
| listing-report | 10/hour | listing reports |
| listing-report-appeal | 10/hour | moderation appeals |
| agent-review-create | 5/hour | agent reviews (new in Phase 97; previously none) |
| deal-message-notify | 60/hour | deal-message notification fan-out (new) |
| deal-offer-notify | 30/hour | deal-offer notification fan-out (new) |
| listing-freshness-confirm | 60/hour | availability confirmations |
| account-data-export | 5/hour | GDPR data exports |
| account-deletion-request | 5/hour | deletion requests |
| agent-api-key-create / agent-webhook-create | 20/hour each | API keys / webhooks |
| agent-webhook-test | 30/hour | webhook test pings |

Per-IP quotas (public/cost-bearing) remain as registered: AI chat
10/min, AI description 8/min, valuation 8/min, geocode 30/min,
commute 20/min (all fail-closed on limiter-store outage), leads
30/min, contact 5/min, newsletter 3/min, appointments 20/min,
client-errors 10/min, funnel 60/min, calendar-feed 120/hour,
document-share 60/hour.

## Honest scope limits

- Deal message/offer **rows** are inserted directly via Supabase RLS
  from the client; the new quotas bound the notification fan-out a
  sender can trigger. Row creation itself: deal messages already
  have a database trigger limit of 30 messages per sender per deal
  per hour (migration 20261228150000, queued — active only once
  applied); deal offers have no equivalent trigger yet. Neither is
  claimed beyond that.
- Quotas are fixed-window counters in D1 (per-isolate memory
  fallback on outage for cheap routes; fail-closed for cost routes).
  They bound floods; they are not identity verification and do not
  stop a determined multi-account abuser.
- 429 responses carry `Retry-After` and copy stating the real limit,
  window and scope (`quotaExceededMessage`).

## Duplicate/fake signals to moderation

- Admin listing-moderation queue now shows per-report signals
  (`src/lib/moderation-signals.ts`): reports for the same property,
  still-open count, `duplicat`-category count (points at the Phase 62
  duplicate scan in Calitatea datelor), and reports by the same
  reporter — exact counts over the loaded queue, basis stated.
- Signals are context for the human moderator, never a score,
  verdict or automatic takedown. Decisions remain Phase 82's
  recorded-reason flow.
