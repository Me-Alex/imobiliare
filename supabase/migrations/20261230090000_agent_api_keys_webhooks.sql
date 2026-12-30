-- Phase 48: agent API keys + webhooks.
--
--   * public.agent_api_keys — scoped, expiring, revocable API keys
--     for AGENT/ADMIN accounts. Only the SHA-256 hash of a key is
--     stored; the raw key is returned once by the creation route and
--     cannot be recovered. key_hash is not selectable by the
--     authenticated role (column grants below), so even the owner
--     cannot read hashes back through the table API.
--   * public.agent_webhooks — webhook endpoints with event
--     subscriptions. The signing secret must be stored to sign
--     deliveries, so it cannot be hash-only; it is shown once, is
--     not selectable through the table API, and only the own-only
--     agent_webhook_signing_secret() RPC hands it to the server
--     delivery path. No app-level encryption/KMS exists yet — that
--     residual is documented in docs/agent-api.md, not hidden.
--     Automatic event dispatch is NOT wired yet: subscriptions are
--     stored, the manual signed test ping is the real delivery path.
--   * public.agent_webhook_deliveries — recorded delivery attempts
--     (status code or error kind + duration; response bodies are
--     never stored). One attempt per ping; no retries exist.
--   * RPCs agent_api_authenticate / agent_api_properties /
--     agent_api_viewings take the key HASH (never the raw key) and
--     enforce revoked/expired/inactive-agent/scope/ownership in the
--     database. Unknown, revoked and expired keys are
--     indistinguishable (no row / null).
--
-- RLS is own-only WITHOUT an admin override on all three tables:
-- whoever creates a key/secret sees it once, so nobody manages a
-- colleague's. This is the 23rd migration in the apply queue: apply
-- after 20261230080000_deal_milestones.sql, in timestamp order with
-- the rest. Idempotent: safe to re-run. Pre-migration grace: the
-- management/v1 routes answer an honest 503 ("not activated") and
-- store nothing; the profile panel shows the same state.

begin;

-- ---------------------------------------------------------------------------
-- 1. API keys (hash only)
-- ---------------------------------------------------------------------------

create table if not exists public.agent_api_keys (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  key_prefix text not null check (char_length(key_prefix) between 1 and 32),
  scopes text[] not null check (
    cardinality(scopes) between 1 and 2
    and scopes <@ array['listings:read', 'viewings:read']::text[]
  ),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists agent_api_keys_agent_idx
  on public.agent_api_keys(agent_id, created_at desc);

alter table public.agent_api_keys enable row level security;

drop policy if exists agent_api_keys_own on public.agent_api_keys;
create policy agent_api_keys_own
on public.agent_api_keys for all
to authenticated
using (
  agent_id = (select auth.uid())
  and ((select public.is_agent_user()) or (select public.is_admin_user()))
)
with check (
  agent_id = (select auth.uid())
  and ((select public.is_agent_user()) or (select public.is_admin_user()))
);

-- Column grants: key_hash may be inserted (by the creation route,
-- acting as the owner) but never selected or updated back.
revoke all on table public.agent_api_keys from anon, authenticated;
grant select (id, agent_id, name, key_prefix, scopes, expires_at,
              revoked_at, last_used_at, created_at)
  on table public.agent_api_keys to authenticated;
grant insert (agent_id, name, key_hash, key_prefix, scopes, expires_at)
  on table public.agent_api_keys to authenticated;
grant update (revoked_at) on table public.agent_api_keys to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Webhook endpoints (secret stored, never selectable)
-- ---------------------------------------------------------------------------

create table if not exists public.agent_webhooks (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- Full SSRF validation lives in the app (validateWebhookUrl) and is
  -- re-run before every delivery; the DB keeps the coarse invariants.
  url text not null check (
    char_length(url) between 1 and 500
    and url like 'https://%'
  ),
  events text[] not null check (
    cardinality(events) between 1 and 4
    and events <@ array['ping', 'lead.created', 'viewing.booked',
                        'listing.status_changed']::text[]
  ),
  signing_secret text not null check (signing_secret ~ '^whsec_[A-Za-z0-9_-]{43}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agent_webhooks_agent_idx
  on public.agent_webhooks(agent_id, created_at desc);

alter table public.agent_webhooks enable row level security;

drop policy if exists agent_webhooks_own on public.agent_webhooks;
create policy agent_webhooks_own
on public.agent_webhooks for all
to authenticated
using (
  agent_id = (select auth.uid())
  and ((select public.is_agent_user()) or (select public.is_admin_user()))
)
with check (
  agent_id = (select auth.uid())
  and ((select public.is_agent_user()) or (select public.is_admin_user()))
);

revoke all on table public.agent_webhooks from anon, authenticated;
grant select (id, agent_id, name, url, events, is_active, created_at, updated_at)
  on table public.agent_webhooks to authenticated;
grant insert (agent_id, name, url, events, signing_secret)
  on table public.agent_webhooks to authenticated;
grant update (name, url, events, is_active, updated_at)
  on table public.agent_webhooks to authenticated;
grant delete on table public.agent_webhooks to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Delivery attempts (real outcomes only, no response bodies)
-- ---------------------------------------------------------------------------

create table if not exists public.agent_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  webhook_id uuid not null references public.agent_webhooks(id) on delete cascade,
  agent_id uuid not null references public.profiles(id) on delete cascade,
  event text not null check (
    event in ('ping', 'lead.created', 'viewing.booked', 'listing.status_changed')
  ),
  status_code integer check (status_code is null or status_code between 100 and 599),
  error_kind text check (
    error_kind is null
    or error_kind in ('http_status', 'redirect_not_followed', 'timeout',
                      'network', 'blocked_url')
  ),
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  created_at timestamptz not null default now(),
  check (status_code is not null or error_kind is not null)
);

create index if not exists agent_webhook_deliveries_webhook_idx
  on public.agent_webhook_deliveries(webhook_id, created_at desc);

alter table public.agent_webhook_deliveries enable row level security;

drop policy if exists agent_webhook_deliveries_own on public.agent_webhook_deliveries;
create policy agent_webhook_deliveries_own
on public.agent_webhook_deliveries for all
to authenticated
using (
  agent_id = (select auth.uid())
  and ((select public.is_agent_user()) or (select public.is_admin_user()))
)
with check (
  agent_id = (select auth.uid())
  and ((select public.is_agent_user()) or (select public.is_admin_user()))
);

revoke all on table public.agent_webhook_deliveries from anon, authenticated;
grant select, insert on table public.agent_webhook_deliveries to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Key authentication + scoped reads (hash in, bounded data out)
-- ---------------------------------------------------------------------------

-- Shared validity gate, inlined per RPC: hash format, not revoked,
-- not expired, owner still an active AGENT/ADMIN.

create or replace function public.agent_api_authenticate(p_key_hash text)
returns table (
  key_id uuid,
  agent_id uuid,
  scopes text[],
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_key public.agent_api_keys%rowtype;
begin
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;

  select key.* into found_key
  from public.agent_api_keys key
  join public.profiles profile on profile.id = key.agent_id
  where key.key_hash = p_key_hash
    and key.revoked_at is null
    and key.expires_at > now()
    and profile.role in ('AGENT', 'ADMIN')
    and coalesce(profile.is_active, true);

  if not found then
    return;
  end if;

  -- "Last used" for the owner's audit list; throttled so API traffic
  -- does not write on every call.
  update public.agent_api_keys
  set last_used_at = now()
  where id = found_key.id
    and (last_used_at is null or last_used_at < now() - interval '5 minutes');

  return query select found_key.id, found_key.agent_id,
                      found_key.scopes, found_key.expires_at;
end;
$$;

revoke all on function public.agent_api_authenticate(text) from public;
grant execute on function public.agent_api_authenticate(text) to anon, authenticated;

create or replace function public.agent_api_properties(
  p_key_hash text,
  p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  key_agent uuid;
begin
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select key.agent_id into key_agent
  from public.agent_api_keys key
  join public.profiles profile on profile.id = key.agent_id
  where key.key_hash = p_key_hash
    and key.revoked_at is null
    and key.expires_at > now()
    and 'listings:read' = any (key.scopes)
    and profile.role in ('AGENT', 'ADMIN')
    and coalesce(profile.is_active, true);

  if key_agent is null then
    return null;
  end if;

  return coalesce((
    select jsonb_agg(listing order by listing.updated_at desc nulls last)
    from (
      select jsonb_build_object(
        'id', property.id,
        'slug', property.slug,
        'title', property.title,
        'status', property.status,
        'transaction_type', property.transaction_type,
        'price', property.price,
        'currency', property.currency,
        'zone', property.zone,
        'city', property.city,
        'updated_at', property.updated_at
      ) as listing,
      property.updated_at as updated_at
      from public.properties property
      where property.agent_id = key_agent
      order by property.updated_at desc nulls last
      limit least(greatest(coalesce(p_limit, 50), 1), 100)
    ) bounded
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.agent_api_properties(text, integer) from public;
grant execute on function public.agent_api_properties(text, integer) to anon, authenticated;

create or replace function public.agent_api_viewings(
  p_key_hash text,
  p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  key_agent uuid;
begin
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select key.agent_id into key_agent
  from public.agent_api_keys key
  join public.profiles profile on profile.id = key.agent_id
  where key.key_hash = p_key_hash
    and key.revoked_at is null
    and key.expires_at > now()
    and 'viewings:read' = any (key.scopes)
    and profile.role in ('AGENT', 'ADMIN')
    and coalesce(profile.is_active, true);

  if key_agent is null then
    return null;
  end if;

  -- Property title + times + status only: no client name/email/phone,
  -- no notes (mirrors the Phase 35 calendar feed).
  return coalesce((
    select jsonb_agg(viewing order by viewing.start_at)
    from (
      select jsonb_build_object(
        'id', appointment.id,
        'property_title', appointment.property_title,
        'start_at', appointment.start_at,
        'end_at', appointment.end_at,
        'status', appointment.status,
        'updated_at', appointment.updated_at
      ) as viewing,
      appointment.start_at as start_at
      from public.appointments appointment
      where appointment.staff_reference = key_agent::text
        and appointment.status in ('PENDING', 'REQUESTED', 'CONFIRMED', 'CHECKED_IN')
        and appointment.start_at is not null
        and appointment.end_at is not null
        and appointment.end_at > appointment.start_at
        and appointment.start_at >= now() - interval '1 day'
        and appointment.start_at < now() + interval '90 days'
      order by appointment.start_at
      limit least(greatest(coalesce(p_limit, 50), 1), 100)
    ) bounded
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.agent_api_viewings(text, integer) from public;
grant execute on function public.agent_api_viewings(text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Signing secret: own-only hand-off to the server delivery path
-- ---------------------------------------------------------------------------

create or replace function public.agent_webhook_signing_secret(p_webhook_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select webhook.signing_secret
  from public.agent_webhooks webhook
  where webhook.id = p_webhook_id
    and webhook.agent_id = (select auth.uid())
    and ((select public.is_agent_user()) or (select public.is_admin_user()))
  limit 1;
$$;

revoke all on function public.agent_webhook_signing_secret(uuid) from public, anon;
grant execute on function public.agent_webhook_signing_secret(uuid) to authenticated;

comment on table public.agent_api_keys is
  'Agent API keys (Phase 48). SHA-256 hash only; raw key shown once, never stored or recoverable. Scoped, expiring, revocable; own-only RLS, no admin override.';
comment on column public.agent_api_keys.key_hash is
  'SHA-256 hex of the raw key. Not selectable by the authenticated role.';
comment on table public.agent_webhooks is
  'Agent webhook endpoints (Phase 48). Signing secret shown once, not selectable via table API; automatic event dispatch not active yet — manual signed test ping is the real delivery path.';
comment on table public.agent_webhook_deliveries is
  'Recorded webhook delivery attempts (Phase 48): status code or error kind + duration. Response bodies are never stored; no retries exist.';

commit;
