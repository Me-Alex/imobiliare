-- Phase 5 slice 5: per-deal messaging.
--
-- public.deal_messages: an immutable, participant-only thread inside each
-- transaction case file (deal_rooms). Access reuses the existing
-- private.can_access_deal(deal_id) helper (primary client, owner, agent,
-- next-step owner, deal_participants rows, or admin) — the same boundary
-- as deal_events / deal_document_requirements, no parallel access model.
--
-- Rules enforced in the database, not just the UI:
--   * sender_id must be auth.uid() (RLS) — nobody can post as someone else;
--   * sender_role is overwritten by trigger from the participant record /
--     room roles, so a client cannot label itself AGENT or ADMIN;
--   * closed deals (stage CLOSED_WON/CLOSED_LOST or status CLOSED) are
--     read-only: the thread stays readable as the record, new messages
--     are rejected by trigger;
--   * basic rate limit: at most 30 messages per sender per deal per hour;
--   * no UPDATE/DELETE grants for clients — messages are a record.
--     Admin moderation is deliberately out of scope for this slice.
--   * client_message_id makes send-retries idempotent: re-inserting the
--     same (deal, sender, client_message_id) conflicts instead of
--     duplicating, and the app treats that as "already sent".
--
-- public.deal_message_reads: one last_read_at marker per participant per
-- deal (simpler and cheaper than per-message receipts; unread = messages
-- from others newer than the marker). Own row only.
--
-- Idempotent: safe to re-run. The app tolerates this migration not being
-- applied yet (Mesaje section shows an honest unavailable state and the
-- composer stays disabled with the reason).
--
-- No attachments in this slice: documents already have their own flow
-- (deal_document_requirements / client_documents) in the same case file.

begin;

create table if not exists public.deal_messages (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deal_rooms(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_role text check (
    sender_role is null
    or sender_role in ('CLIENT', 'OWNER', 'AGENT', 'ADMIN', 'LEGAL', 'OTHER')
  ),
  body text not null check (char_length(trim(body)) between 1 and 4000),
  client_message_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists deal_messages_deal_created_idx
  on public.deal_messages (deal_id, created_at);
create index if not exists deal_messages_sender_created_idx
  on public.deal_messages (sender_id, created_at desc);
create unique index if not exists deal_messages_client_message_uidx
  on public.deal_messages (deal_id, sender_id, client_message_id)
  where client_message_id is not null;

create table if not exists public.deal_message_reads (
  deal_id uuid not null references public.deal_rooms(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (deal_id, profile_id)
);

create index if not exists deal_message_reads_profile_idx
  on public.deal_message_reads (profile_id, deal_id);

-- Guard + role snapshot + rate limit. Security definer so the checks read
-- deal_rooms / deal_participants regardless of the caller's row visibility;
-- the RLS insert policy below is still the outer wall.
create or replace function private.guard_deal_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.deal_rooms%rowtype;
  participant_role text;
  recent_count integer;
begin
  select * into room from public.deal_rooms where id = new.deal_id;
  if room.id is null then
    raise exception 'deal_not_found';
  end if;

  if room.stage in ('CLOSED_WON', 'CLOSED_LOST') or room.status = 'CLOSED' then
    raise exception 'deal_closed_read_only';
  end if;

  -- Role snapshot: derived, never trusted from the client payload.
  select participant.participant_role into participant_role
  from public.deal_participants participant
  where participant.deal_id = new.deal_id
    and participant.profile_id = new.sender_id;

  new.sender_role := coalesce(
    participant_role,
    case
      when new.sender_id = room.primary_client_id then 'CLIENT'
      when new.sender_id = room.owner_id then 'OWNER'
      when new.sender_id = room.agent_id then 'AGENT'
      when public.is_admin_user() then 'ADMIN'
      else 'OTHER'
    end
  );

  select count(*) into recent_count
  from public.deal_messages message
  where message.deal_id = new.deal_id
    and message.sender_id = new.sender_id
    and message.created_at > now() - interval '1 hour';
  if recent_count >= 30 then
    raise exception 'deal_message_rate_limited';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_deal_message on public.deal_messages;
create trigger guard_deal_message
before insert on public.deal_messages
for each row execute function private.guard_deal_message();

alter table public.deal_messages enable row level security;
alter table public.deal_message_reads enable row level security;

revoke all on public.deal_messages, public.deal_message_reads from anon, authenticated;
grant select, insert on public.deal_messages to authenticated;
grant select, insert, update on public.deal_message_reads to authenticated;

drop policy if exists deal_messages_participant_read on public.deal_messages;
create policy deal_messages_participant_read on public.deal_messages
for select to authenticated
using (private.can_access_deal(deal_id));

drop policy if exists deal_messages_participant_insert on public.deal_messages;
create policy deal_messages_participant_insert on public.deal_messages
for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and private.can_access_deal(deal_id)
);

drop policy if exists deal_message_reads_own_read on public.deal_message_reads;
create policy deal_message_reads_own_read on public.deal_message_reads
for select to authenticated
using (profile_id = (select auth.uid()));

drop policy if exists deal_message_reads_own_insert on public.deal_message_reads;
create policy deal_message_reads_own_insert on public.deal_message_reads
for insert to authenticated
with check (
  profile_id = (select auth.uid())
  and private.can_access_deal(deal_id)
);

drop policy if exists deal_message_reads_own_update on public.deal_message_reads;
create policy deal_message_reads_own_update on public.deal_message_reads
for update to authenticated
using (profile_id = (select auth.uid()))
with check (
  profile_id = (select auth.uid())
  and private.can_access_deal(deal_id)
);

comment on table public.deal_messages is
  'Immutable participant-only message thread per deal room. Sender enforced by RLS, role snapshot and closed-deal/rate-limit guards by trigger. No client update/delete.';
comment on table public.deal_message_reads is
  'Per-participant last_read_at marker per deal; unread = messages from others newer than the marker.';

commit;
