-- Agent leaderboard (Phase 56). Idempotent; apply manually in
-- timestamp order (27th queued migration, after
-- 20261230120000_document_vault.sql — it depends on the Phase 10
-- public profiles and Phase 13 agent reviews). Code grace: until
-- this is applied the RPC is absent and /agenti/clasament shows an
-- honest not-activated state with no ranking at all.
--
-- Honesty model:
-- - Only opt-in (public_profile), active AGENT/ADMIN profiles with a
--   public slug appear. Opting out removes the agent from every
--   metric immediately. Email and phone are never returned.
-- - No composite score exists anywhere: this RPC returns raw,
--   separately-defined aggregates and the app ranks each metric on
--   its own, with the formula stated next to the ranking.
-- - Sample floors are enforced here and re-enforced in the app:
--   review average only at n >= 5 approved reviews (count always
--   returned), response median and its sample only at n >= 5
--   recorded first responses (below that both are null, so small
--   counts cannot be inferred — same model as Phase 10).
-- - Completed viewings require COMPLETED/DONE status plus recorded
--   check-in and completion, attributed to the viewing's recorded
--   agent: coalesce(appointments.agent_id, appointments.completed_by).
--   staff_reference is a client preference and never attributes.
-- - Published listings are real PUBLISHED property rows assigned to
--   the agent; the demo catalogue lives only in app code and has no
--   rows here, so demo data cannot enter any metric.

create or replace function public.public_agent_leaderboard()
returns table (
  id uuid,
  slug text,
  name text,
  role text,
  company_name text,
  published_listings integer,
  review_count integer,
  review_average numeric,
  response_median_minutes numeric,
  response_sample integer,
  completed_viewings integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.public_slug,
    coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.name), '')),
    p.role,
    nullif(trim(p.company_name), ''),
    coalesce(listings.published, 0),
    coalesce(reviews.approved, 0),
    case when reviews.approved >= 5 then reviews.average_rating end,
    case when responses.sample >= 5 then responses.median_minutes end,
    case when responses.sample >= 5 then responses.sample end,
    coalesce(viewings.completed, 0)
  from public.profiles p
  left join lateral (
    select count(*)::integer as published
    from public.properties pr
    where pr.agent_id = p.id
      and pr.status = 'PUBLISHED'
  ) listings on true
  left join lateral (
    select
      count(*)::integer as approved,
      round(avg(r.rating)::numeric, 1) as average_rating
    from public.agent_reviews r
    where r.agent_id = p.id
      and r.status = 'APPROVED'
  ) reviews on true
  left join lateral (
    select
      count(*)::integer as sample,
      percentile_cont(0.5) within group (
        order by extract(epoch from (l.first_response_at - l.created_at)) / 60.0
      ) as median_minutes
    from public.leads l
    where l.agent_id = p.id
      and l.first_response_at is not null
      and l.first_response_at >= l.created_at
  ) responses on true
  left join lateral (
    select count(*)::integer as completed
    from public.appointments a
    where coalesce(a.agent_id, a.completed_by) = p.id
      and a.status in ('COMPLETED', 'DONE')
      and a.checked_in_at is not null
      and a.completed_at is not null
  ) viewings on true
  where p.public_profile
    and p.role in ('AGENT', 'ADMIN')
    and coalesce(p.is_active, true)
    and p.public_slug is not null
    and coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.name), '')) is not null
  order by 3;
$$;

revoke all on function public.public_agent_leaderboard() from public;
grant execute on function public.public_agent_leaderboard()
  to anon, authenticated;

comment on function public.public_agent_leaderboard() is
  'Phase 56: per-metric aggregates for opt-in public agents only. No composite score; review average n>=5, response median/sample n>=5; never email/phone.';
