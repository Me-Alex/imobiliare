-- Phase 112: agent response templates.
-- Agent-owned reusable reply text with placeholders filled from real
-- lead/listing fields in the app. Owner-only RLS for every operation;
-- creating requires the agent or admin role, so a client account
-- cannot stockpile templates. Nothing here sends anything: templates
-- are previewed and copied / opened in the agent's own mail client.
-- Idempotent: safe to re-run. Pre-apply grace: the CRM shows the
-- feature as not yet activated and saves nothing.

create table if not exists public.agent_response_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 80),
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agent_response_templates_owner_idx
  on public.agent_response_templates (owner_id, created_at desc);

alter table public.agent_response_templates enable row level security;

drop policy if exists agent_response_templates_select_own on public.agent_response_templates;
create policy agent_response_templates_select_own
  on public.agent_response_templates for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists agent_response_templates_insert_agent on public.agent_response_templates;
create policy agent_response_templates_insert_agent
  on public.agent_response_templates for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (public.is_agent_user() or public.is_admin_user())
  );

drop policy if exists agent_response_templates_update_own on public.agent_response_templates;
create policy agent_response_templates_update_own
  on public.agent_response_templates for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists agent_response_templates_delete_own on public.agent_response_templates;
create policy agent_response_templates_delete_own
  on public.agent_response_templates for delete to authenticated
  using (owner_id = (select auth.uid()));

comment on table public.agent_response_templates is
  'Agent-owned response templates (Phase 112); previewed before use, never auto-sent.';
