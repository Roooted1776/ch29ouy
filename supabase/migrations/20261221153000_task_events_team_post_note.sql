-- Live team posting: drop perplexity seat, add optional note (<= 80 chars). Retention stays 12 hours (4c01c4c).
-- RLS policies and anon grants on public.task_events are untouched. Safe to apply twice.
-- Not applied to the live database by this PR.
--
-- Strict deploy order (Director): apply migration 20261218120000 if 12h retention is expected live,
-- then this file, deploy task-events Edge Function, then publish the Brain page.
--
-- Undo (down), Director only:
--   alter table public.task_events drop constraint if exists task_events_note_check;
--   alter table public.task_events drop column if exists note;
--   (re-run 20261216194943 to restore seat lists including perplexity if needed)

alter table public.task_events drop constraint if exists task_events_from_agent_check;
alter table public.task_events drop constraint if exists task_events_to_agent_check;

alter table public.task_events add constraint task_events_from_agent_check check (from_agent in
  ('grokbot','grok','claude','xcode','gemini','cursor','copilot','chatgpt','muse',
   'audits','security','director'));
alter table public.task_events add constraint task_events_to_agent_check check (to_agent in
  ('grokbot','grok','claude','xcode','gemini','cursor','copilot','chatgpt','muse',
   'audits','security','director'));

alter table public.task_events add column if not exists note text;
alter table public.task_events drop constraint if exists task_events_note_check;
alter table public.task_events add constraint task_events_note_check check (
  note is null or (char_length(note) <= 80 and note !~ '[[:cntrl:]]')
);
