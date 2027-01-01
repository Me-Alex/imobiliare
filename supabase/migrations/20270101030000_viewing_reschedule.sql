-- Phase 106: viewing reschedule for both sides.
-- Before: slot changes were staff-only in the trigger and had no UI;
-- the client flow cancelled and rebooked from scratch. Now the owning
-- client may move an active viewing to a future slot (>=60 min lead,
-- 15-240 min), which returns it to PENDING for agency reconfirmation;
-- staff moves keep CONFIRMED. The exclusion constraint still decides
-- slot conflicts atomically (a rejected move leaves the original
-- untouched), appointment_events still audits RESCHEDULED, and the
-- availability guard now also runs on slot updates for named-agent
-- bookings (it was insert-only, so reschedules bypassed declared
-- windows/buffers). Idempotent: safe to re-run. Pre-apply grace: the
-- app maps the old staff-only rejection to an honest fallback message.

create or replace function private.enforce_appointment_flow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  is_staff boolean := public.is_admin_user() or public.is_agent_user();
  is_service boolean := coalesce(current_setting('role', true), '') in ('postgres', 'service_role');
  agency_privacy_version text;
  earliest_check_in timestamptz;
  no_show_threshold timestamptz;
  v_client_reschedule boolean := false;
begin
  if tg_op = 'INSERT' then
    new.status := upper(coalesce(new.status, 'PENDING'));
    new.updated_at := coalesce(new.updated_at, now());

    if not is_service and not public.is_admin_user() then
      if actor is null or new.client_id is distinct from actor then
        raise exception 'Programarea trebuie creată pentru utilizatorul autentificat';
      end if;
      if new.status not in ('PENDING', 'REQUESTED') then
        raise exception 'Programarea nouă trebuie să fie în așteptare';
      end if;
      if coalesce(new.booking_terms_version, '') in ('', 'LEGACY-IMPORT')
        or coalesce(new.privacy_notice_version, '') in ('', 'LEGACY-IMPORT')
        or jsonb_typeof(new.booking_terms_snapshot) <> 'object'
        or new.booking_terms_snapshot ->> 'actual_viewing_required' <> 'true'
        or new.booking_terms_snapshot ->> 'no_automatic_penalty' <> 'true'
        or new.booking_terms_snapshot ->> 'privacy_notice_version' is distinct from new.privacy_notice_version
      then
        raise exception 'Regulile programării și informarea de confidențialitate trebuie acceptate';
      end if;

      select agency.privacy_notice_version
      into agency_privacy_version
      from public.agency_legal_profiles agency
      where agency.is_current and agency.status = 'ACTIVE';
      if not found or new.privacy_notice_version is distinct from agency_privacy_version then
        raise exception 'Informarea de confidențialitate a agenției nu este configurată sau versiunea nu corespunde';
      end if;
      new.booking_terms_accepted_at := now();
    end if;

    new.checked_in_at := null;
    new.checked_in_by := null;
    new.completed_at := null;
    new.completed_by := null;
    new.cancelled_at := null;
    new.cancelled_by := null;
    new.no_show_marked_at := null;
    new.no_show_marked_by := null;
    return new;
  end if;

  if is_service then
    return new;
  end if;

  if new.booking_terms_version is distinct from old.booking_terms_version
    or new.booking_terms_accepted_at is distinct from old.booking_terms_accepted_at
    or new.booking_terms_snapshot is distinct from old.booking_terms_snapshot
    or new.privacy_notice_version is distinct from old.privacy_notice_version
    or new.attendance_grace_minutes is distinct from old.attendance_grace_minutes
    or new.client_id is distinct from old.client_id
  then
    raise exception 'Datele acceptării programării sunt imuabile';
  end if;

  new.status := upper(coalesce(new.status, old.status));
  new.updated_at := now();
  earliest_check_in := old.start_at - interval '30 minutes';
  no_show_threshold := old.end_at + make_interval(mins => old.attendance_grace_minutes);

  if new.start_at is distinct from old.start_at or new.end_at is distinct from old.end_at then
    -- Phase 106: the client who owns the viewing may also move it;
    -- a client move returns the viewing to PENDING for reconfirmation
    -- (enforced below), staff moves keep the current status.
    v_client_reschedule := not is_staff and actor = old.client_id;
    if (not is_staff and not v_client_reschedule)
      or old.status not in ('PENDING', 'REQUESTED', 'CONFIRMED') then
      raise exception 'Doar personalul sau clientul programării poate reprograma o vizionare activă';
    end if;
    if new.start_at is null or new.end_at is null or new.end_at <= new.start_at then
      raise exception 'Intervalul reprogramat este invalid';
    end if;
    if new.start_at < now() + interval '60 minutes' then
      raise exception 'Intervalul reprogramat trebuie să fie cu cel puțin 60 de minute în viitor';
    end if;
    if new.end_at - new.start_at < interval '15 minutes'
      or new.end_at - new.start_at > interval '240 minutes' then
      raise exception 'Durata vizionării reprogramate trebuie să fie între 15 și 240 de minute';
    end if;
    if v_client_reschedule and (
      new.rating is distinct from old.rating
      or new.feedback is distinct from old.feedback
      or new.would_proceed is distinct from old.would_proceed
      or new.cancellation_reason is distinct from old.cancellation_reason
    ) then
      raise exception 'Reprogramarea nu poate modifica feedbackul sau motivul anulării';
    end if;
    if v_client_reschedule and new.status <> 'PENDING' then
      raise exception 'Reprogramarea de către client revine în așteptare pentru reconfirmare';
    end if;
  end if;

  if new.status is distinct from old.status then
    case new.status
      when 'PENDING' then
        if not v_client_reschedule or old.status not in ('PENDING', 'REQUESTED', 'CONFIRMED') then
          raise exception 'Tranziție nepermisă către PENDING';
        end if;
        new.confirmed_at := null;

      when 'CONFIRMED' then
        if not is_staff or old.status not in ('PENDING', 'REQUESTED') then
          raise exception 'Tranziție nepermisă către CONFIRMED';
        end if;
        new.confirmed_at := now();

      when 'CHECKED_IN' then
        if not is_staff or old.status <> 'CONFIRMED' then
          raise exception 'Prezența poate fi confirmată numai de personal, după confirmarea programării';
        end if;
        if old.start_at is null or old.end_at is null
          or now() < earliest_check_in
          or now() > no_show_threshold
        then
          raise exception 'Prezența poate fi înregistrată între 30 minute înainte și perioada de grație';
        end if;
        new.checked_in_at := now();
        new.checked_in_by := actor;

      when 'COMPLETED' then
        if not is_staff or old.status <> 'CHECKED_IN' or old.checked_in_at is null then
          raise exception 'Vizionarea poate fi finalizată numai după confirmarea prezenței';
        end if;
        new.completed_at := now();
        new.completed_by := actor;

      when 'NO_SHOW' then
        if not is_staff or old.status not in ('PENDING', 'REQUESTED', 'CONFIRMED') then
          raise exception 'Doar personalul poate marca neprezentarea unei programări active';
        end if;
        if old.end_at is null or now() < no_show_threshold then
          raise exception 'Neprezentarea poate fi marcată numai după interval și perioada de grație';
        end if;
        new.no_show_marked_at := now();
        new.no_show_marked_by := actor;

      when 'CANCELLED_BY_CLIENT' then
        if old.status not in ('PENDING', 'REQUESTED', 'CONFIRMED')
          or not (is_staff or actor = old.client_id)
        then
          raise exception 'Anularea de către client nu este permisă în starea curentă';
        end if;
        new.cancelled_at := now();
        new.cancelled_by := actor;
        new.cancellation_reason := coalesce(nullif(trim(new.cancellation_reason), ''), 'Anulare solicitată de client');

      when 'CANCELLED_BY_AGENT' then
        if not is_staff or old.status not in ('PENDING', 'REQUESTED', 'CONFIRMED', 'CHECKED_IN') then
          raise exception 'Doar personalul poate anula programarea în numele agenției';
        end if;
        if length(trim(coalesce(new.cancellation_reason, ''))) < 3 then
          raise exception 'Motivul anulării de către agenție este obligatoriu';
        end if;
        new.cancelled_at := now();
        new.cancelled_by := actor;

      else
        raise exception 'Tranziție de status nepermisă: % -> %', old.status, new.status;
    end case;
  elsif not is_staff and not v_client_reschedule then
    if old.status not in ('COMPLETED', 'DONE')
      or new.start_at is distinct from old.start_at
      or new.end_at is distinct from old.end_at
      or new.cancellation_reason is distinct from old.cancellation_reason
    then
      raise exception 'Clientul poate modifica numai feedbackul unei vizionări finalizate';
    end if;
  end if;

  return new;
end;
$$;


-- Client reschedule RLS: own active viewing, landing in PENDING only.
-- Column grants already cover status/start_at/end_at/updated_at.
drop policy if exists appointments_client_reschedule on public.appointments;
create policy appointments_client_reschedule
on public.appointments for update
to authenticated
using (
  client_id = (select auth.uid())
  and status in ('PENDING', 'REQUESTED', 'CONFIRMED')
)
with check (
  client_id = (select auth.uid())
  and status = 'PENDING'
);

-- Availability guard on reschedule (named-agent bookings only; the
-- function itself returns early for request-mode rows).
drop trigger if exists guard_viewing_booking_reschedule_trigger on public.appointments;
create trigger guard_viewing_booking_reschedule_trigger
before update of start_at, end_at on public.appointments
for each row
when (new.start_at is distinct from old.start_at or new.end_at is distinct from old.end_at)
execute function private.guard_viewing_booking();
