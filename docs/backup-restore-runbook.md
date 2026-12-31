# Backup / restore runbook (Phase 98 — preparation only)

Status: **prepared, awaiting user. No backup has been taken by Muse
and a restore has NOT been drilled** — no drill on the real database
(or any database) has been performed. This runbook
plus the manifest verifier make the first drill exact; they are not
evidence one happened.

## Store inventory (from docs/data-model.md + wrangler.toml)

| Store | Contents | Backup route |
| --- | --- | --- |
| Supabase Postgres | profiles, properties, deals, documents metadata, audit, all `supabase/migrations/` schema | Supabase dashboard backups / PITR (plan-dependent — owner must confirm what the current plan includes; not verified here), or `pg_dump` with the connection string from the dashboard |
| Supabase Auth | users/sessions | Included in a full Postgres dump (`auth` schema); dashboard backup scope to confirm |
| Supabase Storage | buckets `listing-photos`, `client-documents`, `virtual-tours`, `virtual-tour-drafts` | Dashboard/CLI download per bucket; a Postgres dump does NOT contain file bytes |
| Cloudflare D1 (`DB` binding) | legacy listings/zones, alerts, notifications, leads/contact/newsletter, rate-limit buckets | `wrangler d1 export` (owner-run, authenticated) |
| Worker vars/secrets | names in docs/environment.md | NOT backed up as values: re-enter from the owner's vault; manifest verifier rejects secret-looking file names |
| GitHub repo | code + migrations + docs | GitHub itself; local clones are not a backup strategy |

Browser-local data (recent searches, plans) is device-only by design
and is not backed up.

## Taking an export (owner-run)

1. Supabase: dashboard → Database → Backups: note what exists
   (daily backups? PITR window?) and record it here with the date.
   For a portable export, `pg_dump` the connection string from
   Project Settings → Database (never paste it in chat).
2. Storage: download each of the four buckets above; record file
   counts/sizes.
3. D1: `wrangler d1 export <database-name> --remote --output d1.sql`
   (name from wrangler.toml; run authenticated as the owner).
4. Write `manifest.json` next to the exports (shape in
   `src/lib/backup-verification.ts`): createdAt, how many of the
   queued migrations the database has applied, per-store file,
   bytes, sha256 (`shasum -a 256 <file>`).
5. Verify: `bun run check:backup -- path/to/manifest.json --applied N`
   where N is the applied-migration count you recorded. Green means
   complete/self-consistent, not restorable-proven.
6. Store the export somewhere that is not this repo and not only the
   same cloud account (owner decision: location + encryption).

## Restore drill (scratch only — never first on production)

1. Create a scratch Supabase project + scratch D1 database.
2. Restore Postgres dump; apply any queued migrations the manifest
   says were NOT yet applied, in queue order
   (docs/migrations-apply.md), so scratch matches the manifest state.
3. Re-upload storage buckets; restore D1 export.
4. Point a local/preview build at scratch (env names in
   docs/environment.md; values from the vault, scratch values only).
5. Smoke: home/catalog/listing render, sign-in works, an admin
   account sees the moderation/audit queues, a listing photo loads,
   `/api/health` is 200 (docs/live-verification.md).
6. Record: date, export age, restore duration, what failed. Only
   after this may anyone say "restore drilled", with that date.

## Restore checklist (real incident)

- [ ] Stop writes if possible (maintenance state is an owner call;
      no kill-switch exists in code today — noted gap).
- [ ] Identify last good export + manifest; verify with check:backup.
- [ ] Restore in drill order above; migrations to manifest state.
- [ ] Re-enter Worker secrets/vars by name from the vault.
- [ ] Smoke per live-verification; watch alert runner + digest.
- [ ] Post-incident: record data-loss window honestly (export age).

## Owner decisions still open

- RPO/RTO targets (how much loss / downtime is acceptable) — not
  chosen, so no backup frequency is promised anywhere.
- Supabase plan backup/PITR scope; export storage location.
- Drill date. Until then: **restore NOT drilled.**
