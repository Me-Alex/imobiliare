# Featured labelling + fee/commission display honesty (Phase 90)

Status: model-agnostic foundations only. Revenue model undecided
([`revenue-decision.md`](revenue-decision.md)); this is **not** a
payment system and contains no prices.

## Featured: what inventory found

| Surface | Before Phase 90 | Problem |
|---|---|---|
| Property card | „Evidențiat” | OK label, hardcoded |
| Listing detail | „Recomandată” | Implies platform endorsement — false |
| Detail dialog | „Evidențiat de proprietar” | Asserts who set it; agents can too |
| Add-listing preview | „Evidențiat” | OK label, hardcoded |
| Homepage strip | featured first, disclosed in description | OK, copy hardcoded |
| Catalog sort | no featured input (Phase 51) | No hidden boost — verified |
| Similar listings | featured tie-break removed (Phase 51) | No hidden boost — verified |

## Rules now pinned (`src/lib/featured-disclosure.ts`, guard-tested)

- One label everywhere: **„Evidențiat”** (`FEATURED_LABEL`), with the
  disclosure as badge title: declared by owner/agent, no payment, no
  popularity measurement, does not change catalog order, not a
  platform recommendation.
- Catalog sort ignores `featured` entirely (test: featured older /
  pricier listings do not move up).
- No surface may label a featured listing „Recomandat”/„Popular”
  (inventory test over `src/**/*.tsx`).
- If featured becomes paid (revenue option B), change the label in
  this one module to „Evidențiat (plătit)” and update the disclosure
  in the same commit; the guard tests force the conversation.

## Fee/commission display audit

- Declared commission renders only from listing declaration
  (`declaredCommissionAmount`): percent/fixed as declared, „Fără
  comision” only when declared `NONE`, demo listings never show
  commission, provenance labelled declared-vs-verified.
- Offer/total-cost calculator: fee inputs start empty on purpose
  (guard-tested: no numeric commission/bank-fee defaults); unknown
  fees stay listed as unknown, never folded into totals as zero;
  percent+fixed conflict leaves commission unknown until resolved.
- Cost-transparency page counts declared vs unknown with denominators.
- FAQ copy says commission is shown when declared and exact amounts
  are confirmed in writing — no invented percentages.
- `/termeni` §4/§6 remain `[DE COMPLETAT]` placeholders until the
  owner decides the revenue model and supplies real legal text;
  guard-tested so a price cannot appear there silently.

## Explicitly not built

Checkout, payment provider, featured purchase/expiry, subscriptions,
invoicing, refunds — all await the Phase 89 decision.
