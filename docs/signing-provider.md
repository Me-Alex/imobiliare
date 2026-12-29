# Signing provider (eIDAS) — state and vendor decision

## What exists today

- **Internal click-to-sign** (`SIGNING_PROVIDER` unset or `internal`):
  signers type their name and consent in the platform; rows land in
  `document_signers` with checksum + consent text, events in
  `document_events`. This is a **SIMPLE** signature under eIDAS. It is
  not advanced and not qualified, and the UI labels it that way
  (`INTERNAL_SIGNING_LABEL` in `src/lib/documents/e-signature.ts`).
- Documents whose template requires `ADVANCED_OR_QUALIFIED` or
  `QUALIFIED` stay blocked for internal signing — no silent downgrade.
- **External provider interface** is wired but has no vendor adapter:
  `resolveSigningConfig` (env, fail-closed), envelope state machine,
  `POST /api/signing/webhook` (HMAC verification, rejects when the
  secret is unset; 501 until an adapter exists), and migration
  `20261229010000_signing_envelope.sql` for envelope fields.
- The old mock provider that auto-completed envelopes after 5 seconds
  was deleted in Phase 6 slice 3. Nothing in the codebase simulates a
  signature anymore.

## Decision needed from the owner

Pick a vendor and sign a contract; only then can an adapter be built
against real API docs and sandbox credentials. No pricing or feature
claims are recorded here — verify each candidate directly.

### Evaluation checklist (Romanian real-estate use)

1. **Qualification**: is the provider on the EU Trusted List for
   qualified certificates / QES, and does it offer remote QES with
   identity proofing acceptable for Romanian notaries/banks?
2. **Levels offered**: QES, AdES (advanced), or both? Per-document
   level selection, since brokerage/rental vs sale-purchase differ.
3. **Signer experience**: Romanian language UI, mobile signing,
   ID-card / video identification flow, no app install required?
4. **API**: envelope creation, per-signer redirect/session URLs,
   status polling, signed-document + audit-trail download, void/expire.
5. **Webhooks**: signed payloads (HMAC scheme), retry policy, event
   types for signed/declined/expired/completed.
6. **Evidence**: RFC 3161 timestamps, long-term validation (LTV),
   certificate chain export, retention period for audit trails.
7. **Data residency & GDPR**: EU hosting, DPA, subprocessors; signer
   personal data never leaves the EU without a basis.
8. **Commercials**: per-envelope vs per-signature pricing, minimums,
   sandbox access, contract term, exit/export of signed documents.
9. **Support**: Romanian support, SLA, status page.

Candidates to evaluate (names only, no endorsement): Romanian QTSPs
such as CertSign and Trans Sped (certSIGN / Trans Sped are on the
Romanian trusted list — re-verify), and EU e-signature platforms
offering QES such as Yousign, Autenti, DocuSign (QES via partners).
Confirm current trusted-list status before contracting.

## Integration steps once chosen

1. Owner: contract + sandbox credentials; set Worker secrets
   `SIGNING_PROVIDER=external`, `SIGNING_PROVIDER_NAME=<slug>`,
   `SIGNING_API_KEY`, `SIGNING_WEBHOOK_SECRET` (never in chat/repo).
2. Apply migration `20261229010000_signing_envelope.sql` in Supabase.
3. Implement the adapter class implementing `ESignatureProvider`
   (create envelope → signer redirect → webhook status transitions via
   `canTransitionEnvelope` → signed-document retrieval into storage →
   `document_events` audit entries). Confirm the webhook HMAC scheme
   against vendor docs and adjust `verifySigningWebhook` if needed —
   the fail-closed contract stays.
4. UI: documents requiring advanced/qualified get "Semnează la
   furnizor" redirect instead of the blocked state; internal documents
   keep the simple label. Never label an internal signature qualified.
5. Smoke test in vendor sandbox end-to-end (sign, decline, expire,
   webhook replay) before enabling in production.
