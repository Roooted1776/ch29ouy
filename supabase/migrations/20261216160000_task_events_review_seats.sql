-- Team board review seats (Dec 16 2026): let public.task_events name audits, security and director.
-- PR #78 allowed 10 agents; the Team board (PR #93) also shows Audits, Security and Director, and
-- fills the two Review checks from rows written by 'audits' and 'security'. This adds those three ids
-- to the from_agent and to_agent checks. Nothing else changes: reads stay admin-only, writes stay
-- with the task-events function only. Safe to apply twice.
-- Not applied to the live database by this PR.
--
-- Undo (down), run by the Director only if this must be rolled back. It fails if any row already
-- names audits, security or director; delete or reassign those rows first.
--   begin;
--   do $$
--   declare c record;
--   begin
--     for c in select conname from pg_constraint
--       where conrelid = 'public.task_events'::regclass and contype = 'c'
--         and pg_get_constraintdef(oid) ilike '%from_agent%' loop
--       execute format('alter table public.task_events drop constraint %I', c.conname);
--     end loop;
--     for c in select conname from pg_constraint
--       where conrelid = 'public.task_events'::regclass and contype = 'c'
--         and pg_get_constraintdef(oid) ilike '%to_agent%' loop
--       execute format('alter table public.task_events drop constraint %I', c.conname);
--     end loop;
--   end $$;
--   alter table public.task_events add constraint task_events_from_agent_check check (from_agent in
--     ('grokbot','grok','claude','xcode','gemini','cursor','copilot','chatgpt','perplexity','muse'));
--   alter table public.task_events add constraint task_events_to_agent_check check (to_agent in
--     ('grokbot','grok','claude','xcode','gemini','cursor','copilot','chatgpt','perplexity','muse'));
--   commit;
--   If any rows name audits, security or director, the whole undo rolls back and nothing changes.

do $$
declare c record;
begin
  -- Drop whatever check currently limits from_agent / to_agent, whatever its name.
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
  ('grokbot','grok','claude','xcode','gemini','cursor','copilot','chatgpt','perplexity','muse',
   'audits','security','director'));
alter table public.task_events add constraint task_events_to_agent_check check (to_agent in
  ('grokbot','grok','claude','xcode','gemini','cursor','copilot','chatgpt','perplexity','muse',
   'audits','security','director'));
