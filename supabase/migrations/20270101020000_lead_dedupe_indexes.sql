-- Phase 105: lead dedupe + honest spam scoring support.
-- Detection itself is read-time (src/lib/lead-quality.ts) over rows the
-- staff member already loaded under RLS; nothing is auto-deleted,
-- merged or hidden. These indexes only make the contact/property
-- lookups behind that assessment (and any future server-side check)
-- cheap on a growing leads table. Idempotent: safe to re-run.
-- Pre-apply grace: the CRM assessment works without them.

create index if not exists leads_lower_email_created_idx
  on public.leads (lower(email), created_at desc)
  where email is not null;

create index if not exists leads_phone_created_idx
  on public.leads (phone, created_at desc)
  where phone is not null;

create index if not exists leads_property_created_idx
  on public.leads (property_id, created_at desc)
  where property_id is not null;
