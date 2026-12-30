# Tenant profile (Phase 44)

Renter application profile with opt-in, field-level sharing. Source of
truth: `src/lib/tenant-profile.ts` (pure logic), rendered by
`src/components/account/tenant-profile-panel.tsx` (Profil → Profil de
chiriaș, CLIENT/OWNER) and `src/app/profil-chirias/[token]/page.tsx`
(shared link).

## What existed before

- `public.profiles` (roles CLIENT/OWNER/AGENT/ADMIN) with own-or-admin
  RLS; name/email/phone/bio/company/license only — nothing a renter
  could hand a landlord (household, budget, move-in, lease term).
- Public agent profiles (Phase 10): opt-in, AGENT/ADMIN only, email and
  phone never exposed. A renter is not a public page, so that model
  does not transfer: sharing here is a private bearer link, not a
  listing, and contact data is the renter's explicit choice.
- Calendar feed tokens (Phase 35): hash-only bearer token, shown once,
  revocable — the pattern reused here.

## Privacy model

- **Private by default.** `share_enabled` defaults false,
  `shared_fields` defaults empty, no profile row is created by the
  migration. Saving the profile never shares it.
- **Field-level opt-in.** 15 shareable keys (name, intro, household,
  pets, smoking, employment, occupation, income band, budget, move-in,
  lease term, zones, references note, email, phone). The recipient
  sees only ticked fields that have a value; ticked-but-empty fields
  are named in the owner preview and simply absent for the recipient.
  The "basic set" button selects non-contact fields only.
- **Email/phone only when explicitly ticked**, each with its own
  warning copy. Enforced three times: the pure view builder, the
  `shared_tenant_profile` RPC (non-selected fields return null), and
  client-side re-filtering of the RPC row through its own
  `shared_fields`.
- **Own-only RLS, no admin override** — deliberately unlike
  `profiles`. Income band/household/pets/smoking are the renter's
  data; admin support access would need its own product decision.
- **Bearer link**: `hqs_tenant_…` (32 random bytes), only the SHA-256
  hash stored, raw link shown once. Anyone holding it sees the ticked
  fields until sharing is disabled, the token is rotated (old link
  dies), or the chosen expiry (7/30/90 days or none; 30 preselected)
  passes. The shared page is `noindex`, has no canonical/OG data, and
  renders one neutral "link inactive" state for unknown, revoked,
  expired and pre-migration cases alike.
- **No invented verification.** Every value is self-declared; there is
  no verified badge, trust score or ranking, and no column exists to
  derive one from. Income is a band, never exact pay. Completeness is
  filled/total of 7 basic fields, labelled as such.
- **Delete** removes the profile row and its link; the HQS account is
  untouched. References note copy warns against writing third parties'
  contact data.

## Migration

`20261230060000_tenant_profiles.sql` — the **20th queued** migration,
idempotent (create/add-column if-not-exists, guarded constraints,
drop-and-recreate own-only policy, `create or replace` RPC). Grace:
before it is applied the profile tab says the feature is not activated
(no local fake save) and shared links show the neutral inactive state.
Generating a link first saves the current draft, so the recipient sees
exactly what the preview showed.
