-- Live team posting: drop perplexity seat, add optional note (<= 80 chars). Retention stays 12 hours (4c01c4c).
-- RLS policies and anon grants on public.task_events are untouched. Safe to apply twice.
-- Not applied to the live database by this PR.
--
-- Undo (down), Director only:
--   alter table public.task_events drop constraint if exists task_events_note_check;
--   alter table public.task_events drop column if exists note;
--   (re-run 20261216194943 to restore seat lists including perplexity if needed)

do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.task_events'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%from_agent%' loop
    execute format('alter table public.task_events drop constraint %I', c.conname);
  end loop;
  for c in select conname from pg_constraint
    where conrelid = 'public.task_events'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%to_agent%' loop
    execute format('alter table public.task_events drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.task_events add constraint task_events_from_agent_check check (from_agent in
  ('grokbot','grok','claude','xcode','gemini','cursor','copilot','chatgpt','muse',
   'audits','security','director'));
alter table public.task_events add constraint task_events_to_agent_check check (to_agent in
  ('grokbot','grok','claude','xcode','gemini','cursor','copilot','chatgpt','muse',
   'audits','security','director'));

alter table public.task_events add column if not exists note text
  check (note is null or char_length(note) <= 80);