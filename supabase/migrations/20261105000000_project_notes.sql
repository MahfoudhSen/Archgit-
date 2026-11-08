-- Notes a user writes in a project's Learning tab, kept as Markdown files.
-- Stored here until the user chooses to push one to notes/ in their repository.

create table public.project_notes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  file_name text not null check (file_name ~ '^[a-z0-9][a-z0-9_-]{0,78}\.md$'),
  content text not null default '' check (char_length(content) <= 200000),
  -- What GitHub has: the blob sha and text from the last push, to spot unpushed
  -- edits and to avoid overwriting changes made on GitHub.
  pushed_sha text,
  pushed_content text,
  pushed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, file_name)
);

create index project_notes_project_id_idx on public.project_notes (project_id, updated_at desc);

create trigger project_notes_set_updated_at
  before update on public.project_notes
  for each row execute function public.set_updated_at();

alter table public.project_notes enable row level security;

create policy "project_notes_select_own" on public.project_notes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "project_notes_insert_own" on public.project_notes
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.owns_project(project_id));
create policy "project_notes_update_own" on public.project_notes
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_project(project_id));
create policy "project_notes_delete_own" on public.project_notes
  for delete to authenticated using (user_id = (select auth.uid()));
