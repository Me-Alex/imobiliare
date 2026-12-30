-- Phase 46: deal milestones (configurable templates on the case file).
-- Idempotent; apply manually in timestamp order (22nd queued migration).
-- Code grace: until this is applied the table is absent and the
-- milestones panel shows an honest not-activated state; nothing is
-- saved locally or faked pre-migration.
--
-- Honesty model:
-- - A milestone is stored done ONLY as a manual confirmation:
--   completion_source can only be 'manual', with completed_by/at.
--   Evidence-based completion (accepted offer, completed viewing,
--   complete documents, closed-won stage) is derived at read time
--   from the dosar records and is never written here, so this table
--   can never claim a record proved something it did not.
-- - No reminder/scheduler columns exist: the due list is computed
--   when the dosar opens; reminders are a user-imported .ics copy and
--   a copyable text the user sends themselves.
-- - Access reuses private.can_access_deal (same boundary as
--   deal_messages / deal_document_requirements) for reads; writes are
--   admin-or-room-agent only, mirroring document requirements.
-- - Closed deals are read-only (trigger), like deal_messages.
-- - created_by / completed_by cannot be forged for someone else
--   (trigger overwrites/checks against auth.uid()).

begin;

create table if not exists public.deal_milestones (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deal_rooms(id) on delete cascade,
  template_kind text,
  template_key text,
  title text not null,
  stage text,
  responsible_role text,
  due_date date,
  status text not null default 'pending',
  evidence_key text,
  note text,
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  completed_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz,
  completion_source text,
  completion_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Re-runnable on a partially-created table from an interrupted apply.
alter table public.deal_milestones
  add column if not exists deal_id uuid references public.deal_rooms(id) on delete cascade,
  add column if not exists template_kind text,
  add column if not exists template_key text,
  add column if not exists title text,
  add column if not exists stage text,
  add column if not exists responsible_role text,
  add column if not exists due_date date,
  add column if not exists status text not null default 'pending',
  add column if not exists evidence_key text,
  add column if not exists note text,
  add column if not exists sort_order integer not null default 0,
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists completed_by uuid references public.profiles(id) on delete set null,
  add column if not exists completed_at timestamptz,
  add column if not exists completion_source text,
  add column if not exists completion_note text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

do $$
declare
  constraint_name text;
  constraint_def text;
begin
  for constraint_name, constraint_def in
    select * from (values
      ('deal_milestones_title_length',
       'check (char_length(trim(title)) between 1 and 160)'),
      ('deal_milestones_template_kind_check',
       'check (template_kind is null or template_kind in (''sale'', ''rent'', ''credit''))'),
      ('deal_milestones_template_key_length',
       'check (template_key is null or char_length(template_key) between 1 and 80)'),
      ('deal_milestones_template_pair',
       'check ((template_kind is null) = (template_key is null))'),
      ('deal_milestones_stage_check',
       'check (stage is null or stage in (''NEW'', ''QUALIFIED'', ''VIEWING'', '
       || '''OFFER'', ''CONTRACT'', ''CLOSED_WON'', ''CLOSED_LOST''))'),
      ('deal_milestones_responsible_role_check',
       'check (responsible_role is null '
       || 'or responsible_role in (''CLIENT'', ''OWNER'', ''AGENT''))'),
      ('deal_milestones_due_date_range',
       'check (due_date is null '
       || 'or due_date between date ''2000-01-01'' and date ''2100-12-31'')'),
      ('deal_milestones_status_check',
       'check (status in (''pending'', ''done'', ''skipped''))'),
      ('deal_milestones_evidence_key_check',
       'check (evidence_key is null or evidence_key in (''viewing_completed'', '
       || '''feedback_recorded'', ''offer_accepted'', ''documents_complete'', '
       || '''signatures_complete'', ''closed_won''))'),
      ('deal_milestones_note_length',
       'check (note is null or char_length(note) <= 500)'),
      ('deal_milestones_completion_note_length',
       'check (completion_note is null or char_length(completion_note) <= 500)'),
      -- Stored done is manual-only, with author and time. There is no
      -- 'evidence' source value: evidence completion is derived.
      ('deal_milestones_completion_consistency',
       'check ((status = ''done'' and completion_source = ''manual'' '
       || 'and completed_by is not null and completed_at is not null) '
       || 'or (status <> ''done'' and completion_source is null '
       || 'and completed_by is null and completed_at is null '
       || 'and completion_note is null))')
    ) as checks(name, definition)
  loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.deal_milestones'::regclass
        and conname = constraint_name
    ) then
      execute format(
        'alter table public.deal_milestones add constraint %I %s',
        constraint_name, constraint_def
      );
    end if;
  end loop;
end $$;

create index if not exists deal_milestones_deal_sort_idx
  on public.deal_milestones (deal_id, sort_order, due_date);
-- Re-applying a template can never duplicate an item in the same deal.
create unique index if not exists deal_milestones_template_uidx
  on public.deal_milestones (deal_id, template_kind, template_key)
  where template_key is not null;

-- Guard: closed deals read-only; authorship cannot be forged;
-- updated_at maintained here, not trusted from the client.
create or replace function private.guard_deal_milestone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.deal_rooms%rowtype;
  target_deal_id uuid := case when tg_op = 'DELETE' then old.deal_id else new.deal_id end;
begin
  select * into room from public.deal_rooms where id = target_deal_id;
  if room.id is null then
    raise exception 'deal_not_found';
  end if;
  if room.stage in ('CLOSED_WON', 'CLOSED_LOST')
     or room.status in ('CLOSED_WON', 'CLOSED_LOST', 'CANCELLED', 'CLOSED') then
    raise exception 'deal_closed_read_only';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.deal_id := old.deal_id;
  end if;
  if new.status = 'done'
     and (tg_op = 'INSERT' or old.status <> 'done'
          or old.completed_by is distinct from new.completed_by) then
    -- A fresh manual confirmation is always the caller's own, now.
    new.completed_by := (select auth.uid());
    new.completed_at := now();
    new.completion_source := 'manual';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists guard_deal_milestone on public.deal_milestones;
create trigger guard_deal_milestone
before insert or update or delete on public.deal_milestones
for each row execute function private.guard_deal_milestone();

alter table public.deal_milestones enable row level security;

revoke all on table public.deal_milestones from anon, authenticated;
grant select, insert, update, delete
  on table public.deal_milestones to authenticated;

drop policy if exists deal_milestones_member_read on public.deal_milestones;
create policy deal_milestones_member_read on public.deal_milestones
for select to authenticated
using (private.can_access_deal(deal_id));

drop policy if exists deal_milestones_staff_insert on public.deal_milestones;
create policy deal_milestones_staff_insert on public.deal_milestones
for insert to authenticated
with check (
  public.is_admin_user()
  or exists (
    select 1 from public.deal_rooms room
    where room.id = deal_id and room.agent_id = (select auth.uid())
  )
);

drop policy if exists deal_milestones_staff_update on public.deal_milestones;
create policy deal_milestones_staff_update on public.deal_milestones
for update to authenticated
using (
  public.is_admin_user()
  or exists (
    select 1 from public.deal_rooms room
    where room.id = deal_id and room.agent_id = (select auth.uid())
  )
)
with check (
  public.is_admin_user()
  or exists (
    select 1 from public.deal_rooms room
    where room.id = deal_id and room.agent_id = (select auth.uid())
  )
);

drop policy if exists deal_milestones_staff_delete on public.deal_milestones;
create policy deal_milestones_staff_delete on public.deal_milestones
for delete to authenticated
using (
  public.is_admin_user()
  or exists (
    select 1 from public.deal_rooms room
    where room.id = deal_id and room.agent_id = (select auth.uid())
  )
);

comment on table public.deal_milestones is
  'Deal milestones (Phase 46). Stored done is manual-only with author/time; evidence completion is derived at read time, never stored. No reminder scheduler. Reads via can_access_deal; writes admin-or-room-agent; closed deals read-only.';
comment on column public.deal_milestones.completion_source is
  'Only ''manual'' can be stored. Evidence-based completion is derived from dosar records at read time.';
comment on column public.deal_milestones.evidence_key is
  'Dosar record this milestone is tied to; satisfied state is computed, not stored.';

commit;
