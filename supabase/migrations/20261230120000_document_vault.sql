-- Phase 55: document vault depth — declared expiry, version chains,
-- scoped expiring shares.
--
-- Before this migration public.client_documents had no validity-expiry
-- column (retention_until/fiscal_registration_due_at are different
-- things), uploads always wrote version 1 with no link to a replaced
-- document, and there was no document sharing beyond 120-second signed
-- URLs for authenticated participants.
--
-- What this adds:
-- 1. client_documents.expires_at — OWNER-DECLARED validity end (the
--    date printed on the act). Null means unknown; nothing backfills
--    or invents an expiry for existing rows.
-- 2. client_documents.supersedes_document_id — real replacement chain.
--    One successor per document (unique partial index); an insert
--    trigger requires same owner/appointment/type, version = old + 1,
--    and an unlocked, unsigned predecessor.
-- 3. A narrow owner update path: owners previously had NO update
--    policy. The new policy plus a guard trigger let an owner change
--    only expires_at and status -> SUPERSEDED (and only when a real
--    successor exists); every other column stays immutable for them.
--    Agent/admin update behaviour is unchanged.
-- 4. public.document_shares — bearer share pinned to ONE document
--    version, mandatory expiry (max ~30 days, no "never"), revocable,
--    token stored hash-only. RLS: document owner only; no anon table
--    access. The shared_document RPC (security definer) enforces
--    expiry + revocation and returns metadata only — never the storage
--    path, owner id or signers. File delivery additionally requires
--    the server service-role secret to mint a 120s signed URL; the
--    bucket stays private.
-- 5. Audit events for expiry changes, superseding and share
--    create/revoke in the existing document_events journal.
--
-- This is the 26th migration in the apply queue: apply after
-- 20261230110000_viewing_feedback_structured.sql, in timestamp order
-- with the rest. Idempotent: safe to re-run.
--
-- Pre-migration grace: the client selects/inserts the vault columns
-- first and, on a missing-column error, retries with the legacy column
-- list — documents list and upload exactly as before, expiry reads as
-- unknown, and vault writes report "not activated yet" instead of
-- pretending to save. The share page/download answer the neutral
-- inactive state / 503 until this migration (and, for download, the
-- service-role secret) is in place.

begin;

create schema if not exists private;

alter table public.client_documents
  add column if not exists expires_at timestamptz,
  add column if not exists supersedes_document_id uuid
    references public.client_documents(id) on delete set null;

-- Linear chains: a document can be replaced by exactly one successor.
create unique index if not exists client_documents_supersedes_unique_idx
  on public.client_documents(supersedes_document_id)
  where supersedes_document_id is not null;
create index if not exists client_documents_expires_at_idx
  on public.client_documents(expires_at)
  where expires_at is not null;

comment on column public.client_documents.expires_at is
  'Phase 55 owner-declared validity end (date printed on the act). Null = unknown; never backfilled or invented, and not verified by the platform.';
comment on column public.client_documents.supersedes_document_id is
  'Phase 55: the document record this version replaces. One successor per document; history is real records only.';

-- ---------------------------------------------------------------------------
-- Version-link validation on insert.
-- ---------------------------------------------------------------------------

create or replace function private.validate_document_version_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  predecessor public.client_documents%rowtype;
begin
  if new.supersedes_document_id is null then
    return new;
  end if;

  select * into predecessor
  from public.client_documents
  where id = new.supersedes_document_id;

  if not found
    or predecessor.user_id <> new.user_id
    or predecessor.appointment_id is distinct from new.appointment_id
    or predecessor.type <> new.type
    or new.version <> predecessor.version + 1
    or predecessor.locked_at is not null
    or predecessor.status in ('SIGNED', 'PARTIALLY_SIGNED', 'SUPERSEDED')
  then
    raise exception 'Invalid document version link';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_document_version_link_trigger on public.client_documents;
create trigger validate_document_version_link_trigger
before insert on public.client_documents
for each row execute function private.validate_document_version_link();

revoke all on function private.validate_document_version_link() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Narrow owner update: declared expiry + supersede only.
-- ---------------------------------------------------------------------------

drop policy if exists client_documents_owner_vault_update on public.client_documents;
create policy client_documents_owner_vault_update
on public.client_documents for update
to authenticated
using (user_id = (select auth.uid()) and locked_at is null)
with check (user_id = (select auth.uid()) and locked_at is null);

create or replace function private.guard_owner_document_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Only constrain the document owner acting as owner. Admins and the
  -- appointment agent keep their existing update behaviour; trusted
  -- triggers (auth.uid() null / service role) are untouched.
  if (select auth.uid()) is null
    or (select auth.uid()) <> old.user_id
    or public.is_admin_user()
    or exists (
      select 1 from public.appointments appointment
      where appointment.id = old.appointment_id
        and appointment.agent_id = (select auth.uid())
    )
  then
    return new;
  end if;

  if (to_jsonb(new) - array['expires_at', 'status', 'updated_at'])
       is distinct from
     (to_jsonb(old) - array['expires_at', 'status', 'updated_at'])
  then
    raise exception 'Document owners may only update the declared expiry or mark a replaced version superseded';
  end if;

  if new.status is distinct from old.status then
    if new.status <> 'SUPERSEDED'
      or not exists (
        select 1 from public.client_documents successor
        where successor.supersedes_document_id = old.id
      )
    then
      raise exception 'A document can only be marked superseded by its recorded successor version';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists guard_owner_document_update_trigger on public.client_documents;
create trigger guard_owner_document_update_trigger
before update on public.client_documents
for each row execute function private.guard_owner_document_update();

revoke all on function private.guard_owner_document_update() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Audit events for vault actions.
-- ---------------------------------------------------------------------------

alter table public.document_events
  drop constraint if exists document_events_type_check;
alter table public.document_events
  add constraint document_events_type_check check (event_type in (
    'CREATED', 'UPLOADED', 'GENERATED', 'VALIDATED', 'CONSENT_RECORDED',
    'APPROVED', 'SENT_FOR_SIGNATURE', 'SIGNED', 'DECLINED', 'COMPLETED',
    'SUPERSEDED', 'EXPIRED', 'EXTERNAL_SIGNATURE_ATTACHED',
    'EXPIRY_UPDATED', 'SHARED', 'SHARE_REVOKED'
  ));

create or replace function private.audit_document_vault_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.expires_at is distinct from old.expires_at then
    insert into public.document_events(document_id, actor_id, event_type, metadata)
    values (
      new.id, (select auth.uid()), 'EXPIRY_UPDATED',
      jsonb_build_object('expires_at', new.expires_at, 'declared_by_owner', true)
    );
  end if;
  if new.status = 'SUPERSEDED' and old.status <> 'SUPERSEDED' then
    insert into public.document_events(document_id, actor_id, event_type, metadata)
    values (
      new.id, (select auth.uid()), 'SUPERSEDED',
      jsonb_build_object('version', new.version)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists audit_document_vault_update_trigger on public.client_documents;
create trigger audit_document_vault_update_trigger
after update on public.client_documents
for each row execute function private.audit_document_vault_update();

revoke all on function private.audit_document_vault_update() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Scoped document shares: hash-only bearer token, mandatory expiry.
-- ---------------------------------------------------------------------------

create table if not exists public.document_shares (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.client_documents(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique
    check (token_hash ~ '^[0-9a-f]{64}$'),
  label text not null default '' check (char_length(label) <= 120),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  -- Sharing always expires; there is deliberately no "never" option.
  check (expires_at > created_at),
  check (expires_at <= created_at + interval '31 days')
);

create index if not exists document_shares_document_id_idx
  on public.document_shares(document_id, created_at desc);

alter table public.document_shares enable row level security;

drop policy if exists document_shares_owner_read on public.document_shares;
create policy document_shares_owner_read
on public.document_shares for select
to authenticated
using (
  created_by = (select auth.uid())
  and exists (
    select 1 from public.client_documents document
    where document.id = document_shares.document_id
      and document.user_id = (select auth.uid())
  )
);

drop policy if exists document_shares_owner_insert on public.document_shares;
create policy document_shares_owner_insert
on public.document_shares for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and revoked_at is null
  and expires_at > now()
  and exists (
    select 1 from public.client_documents document
    where document.id = document_shares.document_id
      and document.user_id = (select auth.uid())
      and document.storage_path is not null
      and document.status <> 'SUPERSEDED'
  )
);

-- Revocation only; shares are never deleted or extended in place
-- (column grant below limits updates to revoked_at).
drop policy if exists document_shares_owner_revoke on public.document_shares;
create policy document_shares_owner_revoke
on public.document_shares for update
to authenticated
using (created_by = (select auth.uid()) and revoked_at is null)
with check (created_by = (select auth.uid()) and revoked_at is not null);

revoke all on table public.document_shares from anon, authenticated;
grant select, insert on table public.document_shares to authenticated;
grant update (revoked_at) on table public.document_shares to authenticated;

comment on table public.document_shares is
  'Phase 55 scoped document share: bearer link pinned to one client_documents version, mandatory expiry (max ~30 days), revocable, token hash-only. Owner-only RLS; anon reads metadata only via shared_document RPC.';

create or replace function private.audit_document_share()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.document_events(document_id, actor_id, event_type, metadata)
    values (
      new.document_id, new.created_by, 'SHARED',
      jsonb_build_object('share_id', new.id, 'expires_at', new.expires_at, 'label', new.label)
    );
    return new;
  end if;
  if new.revoked_at is not null and old.revoked_at is null then
    insert into public.document_events(document_id, actor_id, event_type, metadata)
    values (
      new.document_id, (select auth.uid()), 'SHARE_REVOKED',
      jsonb_build_object('share_id', new.id)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists audit_document_share_trigger on public.document_shares;
create trigger audit_document_share_trigger
after insert or update on public.document_shares
for each row execute function private.audit_document_share();

revoke all on function private.audit_document_share() from public, anon, authenticated;

-- Metadata-only read for a bearer link. Expiry and revocation are
-- enforced here; unknown/expired/revoked hashes all return no rows.
create or replace function public.shared_document(p_token_hash text)
returns table (
  title text,
  doc_type text,
  file_name text,
  byte_size bigint,
  version integer,
  status text,
  document_expires_at timestamptz,
  share_expires_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    document.title,
    document.type,
    document.file_name,
    document.byte_size,
    document.version,
    document.status,
    document.expires_at,
    share.expires_at
  from public.document_shares share
  join public.client_documents document on document.id = share.document_id
  where share.token_hash = p_token_hash
    and share.revoked_at is null
    and share.expires_at > now()
    and document.storage_path is not null;
$$;

revoke all on function public.shared_document(text) from public;
grant execute on function public.shared_document(text) to anon, authenticated;

commit;
