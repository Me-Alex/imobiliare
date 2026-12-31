# Revenue model — decision preparation (Phase 89)

Status: **awaiting user decision. Nothing here is implemented as a
payment system, and no price, percentage or market claim is made.**
Every figure below is intentionally blank: pricing is a business
decision for the owner, informed by real costs and legal advice, not
something the codebase should invent.

## What exists today (repo-side readiness inventory)

- **No payments at all.** No checkout, no payment provider, no
  invoices, no paid plans in code. `/termeni` §6 „Tarife și plăți” is
  still a `[DE COMPLETAT]` placeholder; §4 leaves commission display
  undecided.
- **`featured` flag** on properties: set by the owner/agent themselves
  in the publish/edit form (free, self-declared). Effects today:
  badge „Evidențiat”, opt-in catalog filter, homepage selection strip
  first (disclosed). It does **not** affect catalog sort (Phase 51)
  and implies no payment, popularity or endorsement. Phase 90 pins
  the labelling so a future paid version cannot become a hidden boost.
- **Declared commission per listing** (`commissionType/Percent/
  Fixed/Payer`): displayed only when declared, „Fără comision” only
  when declared zero, unknown stays unknown in calculators and the
  cost-transparency page. This is the listing's brokerage commission
  declaration — not platform revenue.
- **Service requests** (Servicii page): packages exist as request
  flows („Cere detalii”), no prices shown, no payment taken.
- **Coins/rewards**: engagement points with earn rules in code; not
  money, not purchasable, no cash-out.
- **Trust assets a model could build on**: verified reviews (Phase
  13/86), funnel aggregates (Phase 87), lead routing/SLA, agent CRM,
  document/signing flow (SIMPLE only), audit log.

## Options

### A. Brokerage commission (agency model)
Platform/agency earns commission on completed transactions it
intermediates, declared per listing.
- For: aligns revenue with completed deals; declared-commission
  display already exists; no paywall on discovery.
- Against: revenue only at closing; needs contracts, invoicing,
  VAT/accounting, dispute handling; attribution („who earned it”)
  must be provable.
- Requires: legal entity + brokerage contracts, commission policy
  (who pays, when earned, refunds), terms §4/§6 completed, invoicing
  process, CRM deal-stage discipline (exists), legal review.

### B. Disclosed featured / promotion (paid visibility)
Owners/agents pay to mark a listing featured for a period.
- For: simple to explain; `featured` flag + labelling already exist;
  revenue independent of closing.
- Against: pay-to-be-seen can erode trust if it ever becomes hidden
  ranking; needs strict disclosure (Phase 90 guards), expiry,
  moderation so paid ≠ unverified-but-promoted.
- Requires: payment provider + checkout, featured period/expiry
  fields + migration, refund policy, „Evidențiat (plătit)” labelling
  change, terms §6, consumer withdrawal handling, abuse limits
  (e.g. share of catalog that can be featured — owner's call).

### C. Service fees (à-la-carte services)
Charge for discrete services already requested via Servicii
(e.g. photography, valuation report, document preparation).
- For: clear value exchange; request flow exists; no ranking impact.
- Against: operational delivery cost per order; quality/refund
  expectations; some services may need licensed providers.
- Requires: service catalogue with owner-set prices, order/payment
  flow, delivery SLAs, provider contracts, invoicing, terms §6.

### D. Subscriptions (agent/owner plans)
Recurring plan for agents/agencies (CRM, lead routing, API/webhooks,
leaderboard, more listings).
- For: predictable revenue; several pro features already built.
- Against: paywalling existing free features can anger early users;
  churn/support burden; needs entitlement enforcement everywhere.
- Requires: plans + entitlements design, payment provider with
  recurring billing, dunning/cancellation, grandfathering decision,
  terms §6, support process.

### E. Hybrid / none yet
Combine (e.g. A + C) or deliberately stay free while building
liquidity/trust, revisiting after live funnel + stranger-test data.
- For: avoids premature monetisation of an undeployed product.
- Against: no revenue; costs (hosting, email, routing) stay owner's.

## Decision needed from the user

1. Which option (or hybrid / none yet)?
2. Who is the seller legally (entity, VAT status) and who invoices?
3. For the chosen option: the actual prices/percentages — supplied
   by the owner, never invented in code or copy.
4. Refund/withdrawal policy and consumer-law review of terms §4/§6.
5. If B: confirm featured stays labelled and never affects catalog
   sort (Phase 90 guard), plus max featured share/expiry rules.

Until then, Phase 90 builds only model-agnostic honesty foundations.
