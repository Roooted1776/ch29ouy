-- task_events retention: 7 days -> 12 hours (Dec 18 2026).
-- Changes only the cleanup rule. Table, grants and policies are untouched. Safe to apply twice.
-- Not applied to the live database by this PR; the Director's publish step applies it.
-- Rows older than 12 hours are deleted once this is live.
--
-- Undo (down), run by the Director only if this must be rolled back (restores the 7-day rule):
--   create or replace function public.prune_task_events() returns void
--   language sql volatile security definer set search_path = '' as $$
--     delete from public.task_events where created_at < now() - interval '7 days';
--   $$;
--   do $$ begin if exists (select 1 from pg_namespace where nspname = 'cron') then
--     perform cron.schedule('brain-prune-task-events', '17 4 * * *', 'select public.prune_task_events()');
--   end if; end $$;

create or replace function public.prune_task_events() returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.task_events where created_at < now() - interval '12 hours';
$$;
revoke all on function public.prune_task_events() from public, anon, authenticated;
grant execute on function public.prune_task_events() to service_role;

-- Hourly cleanup (was daily), so old rows go within about an hour of passing 12 hours even with no
-- writes. Same job name, so this replaces the daily job. Skipped where pg_cron is missing.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('brain-prune-task-events', '17 * * * *', 'select public.prune_task_events()');
  else
    raise notice 'pg_cron not available: hourly task_events cleanup not scheduled (each write still prunes)';
  end if;
end $$;
