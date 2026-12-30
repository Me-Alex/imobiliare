# Offer workflow (Phase 25)

## Inventory (before this phase)

- The case file already had a real negotiation chain: Supabase
  `property_offers` rows with `parent_offer_id`, `offer_kind`
  (`OFFER` | `COUNTER_OFFER`), `expires_at`, statuses
  (`SUBMITTED → COUNTERED → ACCEPTED | REJECTED | WITHDRAWN | EXPIRED`)
  transitioned only via the audited `transition_deal_offer` RPC
  (role-aware, appends `negotiation_history`, moves the deal stage),
  participant-only RLS (`private.can_access_deal`), and a
  `deal_events` trigger. The client offer / owner-side counter
  alternation and withdraw rules already matched the RPC.
- Gaps: `expires_at` was never set by the app and never enforced (an
  offer could be accepted after its deadline; only an admin could
  mark `EXPIRED`); terms were one free-text note; the UI showed
  "current offer + previous offers" with no parent linkage, deltas or
  expiry; nobody was notified of an offer or a decision.
- The legacy Prisma `Offer` behind staff-only `/api/offers` is a
  separate store (same consolidation debt as leads, see
  `docs/data-model.md`) and is untouched.

## Structured submission

The case-file offer form now asks for amount, **validity deadline**
(48h / 72h / 7-day presets or a custom local datetime, default 72h
shown in the field), and optional structured terms: proposed advance
(deposit, in the offer currency; 0 = declared none, empty =
unspecified), financing (`CASH` | `MORTGAGE` | `MIXED` | `UNDECIDED`),
proposed completion date, and conditions — distinct from the free
message. Validation lives in `src/lib/offer-workflow.ts`
(`validateOfferTerms`): future expiry ≤ 90 days, deposit ≤ amount,
completion not in the past. Nothing is inferred or defaulted beyond
the visible expiry preset.

Stored on `property_offers` (`expires_at` pre-existing;
`deposit_amount`, `financing_type`, `closing_target_date`,
`conditions` new). A before-insert trigger enforces structural
integrity for any writer: parent in the same deal, future deadline,
deposit ≤ offer price, completion not in the past.

## Chain UI

`OfferChain` renders every recorded offer chronologically with depth
indentation from `parent_offer_id`, side (client vs owner/agent),
movement vs the previous offer (same currency only — never
converted), % vs list price, recorded terms, notes, and expiry.
Unspecified terms are absent, not shown as defaults.

## Expiry, honestly

There is **no scheduler**, so nothing auto-expires. A past-deadline
offer still stored as `SUBMITTED` is labelled "Expirată — starea
urmează să fie actualizată", decision buttons disappear, and any
participant side can record the expiry ("Marchează expirată"). The
RPC enforces the same rule server-side: past `expires_at`, only
`EXPIRED` is allowed (admins may still expire early). An expired
offer no longer blocks a fresh client offer, which still links to it
in the chain; the expired parent is not marked `COUNTERED`.

## Accept / reject honesty

Accepting records the parties' agreement in the dossier. The UI says
so next to the button and in the chain, and states it does not
replace the contract concluded separately in the form the law
requires. We claim neither that platform acceptance is legally
binding nor that it is not.

## Notifications

`POST /api/deals/offers/notify` mirrors the deal-message fan-out:
verifies under the caller's JWT that the offer is in the deal and
fresh (10-minute window), that the caller is a room participant, then
notifies the other participants in-app (`kind='deal_offer'`, deduped
per offer+status+email) and by email only when Resend is configured
(`SKIPPED_NOT_CONFIGURED` otherwise, `SENT` only on provider
success). Amounts and conditions stay in the dossier; the copy only
says the negotiation changed. Submission and decision handlers call
it best-effort — a notification failure never fails the offer, and
the UI never claims delivery.

## RLS

Reads/inserts were already participant-only. Direct `UPDATE` was
creator/agent/admin — broader than the audited RPC and enough to
rewrite an amount or status; the app never updates offers directly,
so the migration makes direct update admin-only. Participants act
through `transition_deal_offer`.

## Migration / grace

`supabase/migrations/20261229090000_offer_terms_expiry.sql` — **14th
in the apply queue**, after
`20261229080000_saved_search_alert_preference.sql`, idempotent.
Pre-migration: reads retry with the legacy select (terms absent,
never fabricated); inserts retry without the terms columns, fold the
terms into `notes` as text, and warn the user they are text-only
until the migration is applied. `expires_at` predates the migration,
so expiry is recorded/displayed and client-gated immediately; only
the RPC guard, participant-recorded expiry, integrity trigger and
RLS tightening wait for it.
