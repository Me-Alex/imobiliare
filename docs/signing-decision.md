# Signing decision — click-to-sign (SIMPLE) vs eIDAS vendor

Status: **awaiting owner decision** (`SIGNING_DECISION_STATUS` in
`src/lib/documents/signing-decision.ts`). No vendor is contracted, no
adapter exists, and no vendor pricing or capability claim is recorded
here — verify every candidate directly. Background and the vendor
evaluation checklist: [`signing-provider.md`](signing-provider.md).

## Inventory (verified in code, Phase 91)

- Interface: `src/lib/documents/e-signature.ts` — env-driven,
  fail-closed provider selection, envelope state machine, HMAC webhook
  verification (rejects when the secret is unset), audit-entry types.
  Route: `POST /api/signing/webhook` (501 until an adapter exists).
- Internal provider: click-to-sign, `maxLevel = SIMPLE`, refuses
  non-SIMPLE envelopes, produces no certificate or signed bytes.
  Labelled everywhere by `INTERNAL_SIGNING_LABEL` ("Semnătură simplă în
  platformă (click-to-sign) — nu este semnătură avansată sau calificată
  eIDAS.").
- External provider: placeholder only. It refuses every operation and,
  since Phase 91, advertises `maxLevel = SIMPLE` (the type floor) so no
  surface can read a qualified capability off a provider that signs
  nothing. Configuring `SIGNING_PROVIDER=external` plus keys does not
  activate external signing.
- Templates (`inventorySigningTemplates()`): 1 SIMPLE
  (`viewing_report` — fișa de vizionare), 5 `ADVANCED_OR_QUALIFIED`
  (`brokerage_agreement`, `owner_mandate`, `reservation_offer`,
  `rental_contract`, `handover_protocol`), 0 `QUALIFIED`-only. The five
  stay blocked for in-platform signing; there is no silent downgrade.
- Migration `20261229010000_signing_envelope.sql` is in the manual
  queue; whether it has been applied is not verifiable from code.

## Decision: is click-to-sign enough?

Click-to-sign (SIMPLE) is enough when **all** of these hold
(`CLICK_TO_SIGN_ENOUGH_CRITERIA`):

- the document confirms a fact (e.g. a viewing happened) and does not
  by itself create a financial obligation;
- both parties accept a simple signature and its weaker evidential
  weight, consciously;
- no notary, bank or partner requires an advanced/qualified signature
  for that document;
- the signer's identity is already known from their account and the
  viewing flow.

An eIDAS vendor is required before in-platform signing when **any** of
these hold (`VENDOR_REQUIRED_CRITERIA`):

- the template requires `ADVANCED_OR_QUALIFIED` or `QUALIFIED`
  (contracts, mandate, reservation, handover — the five above);
- the document creates financial or commission obligations the parties
  want to be able to prove strongly;
- a notary, bank or partner requires advanced/qualified, or equivalence
  to a handwritten signature;
- the signer has no verified platform account, or identity must be
  proofed by a qualified provider.

This is product decision preparation, not legal advice; the owner
confirms the legal requirement per document type before contracting.

Options for the owner:

1. **Stay SIMPLE-only for now.** Viewing reports sign in-platform;
   contracts are signed outside the platform (paper/notary/vendor of
   the parties' choosing) and the UI keeps saying so. Zero vendor cost
   or integration; the five templates remain blocked in-platform.
2. **Contract an eIDAS vendor.** Then, and only then: sandbox
   credentials into Worker secrets, apply the envelope migration,
   implement the adapter against the vendor's real API docs, confirm
   the webhook scheme, sandbox smoke (sign/decline/expire/replay),
   and only then enable. Steps in `signing-provider.md`.

## Vendor criteria (score outside the repo)

`VENDOR_EVALUATION_CRITERIA`: EU Trusted List status for QES;
levels offered (QES/AdES, per-document selection); Romanian signer
experience (language, mobile, identity proofing, no forced app
install); API (envelope, redirect/session, status, signed document +
audit trail download, void/expire); signed webhooks and retry policy;
RFC 3161 timestamps, long-term validation and evidence export; EU data
residency, GDPR DPA and subprocessors; commercials verified directly
with the vendor (nothing recorded here); Romanian support, SLA, and
exit/export of signed documents.

## Readiness checklist

`signingReadiness(env)` derives this from the actual configuration;
guard tests pin it:

- [x] Internal signing labelled SIMPLE everywhere (shared label).
- [x] SIMPLE templates signable under the default internal config.
- [ ] Higher templates blocked until a vendor exists (by design).
- [ ] Owner chooses: stay SIMPLE-only, or pick a vendor. **Awaiting.**
- [ ] External env complete in Worker secrets (only if vendor chosen).
- [ ] Vendor adapter implemented + sandbox-tested. **Blocked** until
      the choice above; env alone never makes this ready.
- [x] Webhook verification fail-closed.
- [ ] Envelope migration applied manually in Supabase (queue order).

## Guard tests (Phase 91)

`src/lib/documents/signing-decision.test.ts` pins: the template
inventory (only `viewing_report` SIMPLE), the awaiting status and
criteria sets, readiness states (adapter blocked / vendor awaiting even
with full external env), the SIMPLE label wording, the placeholder's
non-qualified `maxLevel` and refusal of every operation, no UI surface
presenting platform signing as advanced/qualified, the documents page
using the shared label, and this doc containing no invented pricing.
