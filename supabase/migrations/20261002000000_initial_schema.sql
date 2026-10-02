-- Vilopran initial schema (spec sections 9-16, 36, 39).
--
-- One shared application database. Every row is owned by a user directly
-- (user_id) or through the project it belongs to, and Row Level Security
-- enforces that ownership for every table.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.plan_tier as enum ('free', 'pro');
create type public.message_role as enum ('user', 'assistant', 'system');
create type public.change_type as enum ('created', 'modified', 'deleted', 'renamed');

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles (spec 10): the Supabase Auth user id is the primary identity.
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text check (char_length(display_name) <= 80),
  avatar_url text,
  plan public.plan_tier not null default 'free',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create a profile for every new auth user (email/password or OAuth).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data ->> 'display_name',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- projects (spec 11): architecture_state stays JSONB on purpose.
-- ---------------------------------------------------------------------------

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 2000),
  github_repo_url text,
  github_repo_id bigint,
  default_branch text,
  language text,
  framework text,
  architecture_state jsonb not null default '{"nodes": [], "edges": [], "layers": []}'::jsonb,
  project_summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_analyzed_at timestamptz
);

create index projects_user_id_updated_at_idx on public.projects (user_id, updated_at desc);

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- conversations (spec 12): every conversation belongs to a project.
-- ---------------------------------------------------------------------------

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'New conversation' check (char_length(title) <= 200),
  summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index conversations_project_id_idx on public.conversations (project_id, updated_at desc);
create index conversations_user_id_idx on public.conversations (user_id, updated_at desc);

create trigger conversations_set_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- messages (spec 13): only user-visible content, never hidden reasoning.
-- ---------------------------------------------------------------------------

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.message_role not null,
  content text not null,
  model text,
  tokens_input integer check (tokens_input >= 0),
  tokens_output integer check (tokens_output >= 0),
  created_at timestamptz not null default now()
);

create index messages_conversation_id_idx on public.messages (conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- project_decisions (spec 14): long-term project memory.
-- ---------------------------------------------------------------------------

create table public.project_decisions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  title text not null,
  description text,
  reason text,
  created_at timestamptz not null default now()
);

create index project_decisions_project_id_idx on public.project_decisions (project_id, created_at desc);

-- ---------------------------------------------------------------------------
-- learning_events (spec 15): concepts demonstrated through project activity.
-- ---------------------------------------------------------------------------

create table public.learning_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  type text not null,
  concept text not null,
  description text,
  source text,
  created_at timestamptz not null default now()
);

create index learning_events_user_id_idx on public.learning_events (user_id, created_at desc);
create index learning_events_project_id_idx on public.learning_events (project_id);

-- ---------------------------------------------------------------------------
-- code_changes (spec 16)
-- ---------------------------------------------------------------------------

create table public.code_changes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  file_path text not null,
  change_type public.change_type not null,
  diff text,
  summary text,
  created_at timestamptz not null default now()
);

create index code_changes_project_id_idx on public.code_changes (project_id, created_at desc);

-- ---------------------------------------------------------------------------
-- ai_usage_events (spec 36): written only by the server (service role) so a
-- client can never fake or reset its own usage. Users may read their own.
-- ---------------------------------------------------------------------------

create table public.ai_usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  request_type text not null,
  model text,
  tokens_input integer not null default 0 check (tokens_input >= 0),
  tokens_output integer not null default 0 check (tokens_output >= 0),
  created_at timestamptz not null default now()
);

create index ai_usage_events_user_id_created_at_idx on public.ai_usage_events (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row Level Security (spec 39)
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.project_decisions enable row level security;
alter table public.learning_events enable row level security;
alter table public.code_changes enable row level security;
alter table public.ai_usage_events enable row level security;

-- True when the current user owns the project. Runs as the caller, so it is
-- itself subject to RLS on projects.
create or replace function public.owns_project(p_project_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.user_id = (select auth.uid())
  );
$$;

create or replace function public.owns_conversation(p_conversation_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id and c.user_id = (select auth.uid())
  );
$$;

-- profiles: read and edit only your own row. Users may change their display
-- name and avatar, never their plan or email (see column grants below).
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

-- projects
create policy "projects_select_own" on public.projects
  for select to authenticated using (user_id = (select auth.uid()));
create policy "projects_insert_own" on public.projects
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "projects_update_own" on public.projects
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "projects_delete_own" on public.projects
  for delete to authenticated using (user_id = (select auth.uid()));

-- conversations: owned by the user and attached to one of their projects.
create policy "conversations_select_own" on public.conversations
  for select to authenticated using (user_id = (select auth.uid()));
create policy "conversations_insert_own" on public.conversations
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.owns_project(project_id));
create policy "conversations_update_own" on public.conversations
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_project(project_id));
create policy "conversations_delete_own" on public.conversations
  for delete to authenticated using (user_id = (select auth.uid()));

-- messages: append-only from the user's point of view.
create policy "messages_select_own" on public.messages
  for select to authenticated using (user_id = (select auth.uid()));
create policy "messages_insert_own" on public.messages
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.owns_conversation(conversation_id));
create policy "messages_delete_own" on public.messages
  for delete to authenticated using (user_id = (select auth.uid()));

-- project_decisions: ownership through the project.
create policy "project_decisions_select_own" on public.project_decisions
  for select to authenticated using (public.owns_project(project_id));
create policy "project_decisions_insert_own" on public.project_decisions
  for insert to authenticated
  with check (
    public.owns_project(project_id)
    and (conversation_id is null or public.owns_conversation(conversation_id))
  );
create policy "project_decisions_update_own" on public.project_decisions
  for update to authenticated
  using (public.owns_project(project_id))
  with check (
    public.owns_project(project_id)
    and (conversation_id is null or public.owns_conversation(conversation_id))
  );
create policy "project_decisions_delete_own" on public.project_decisions
  for delete to authenticated using (public.owns_project(project_id));

-- learning_events: recorded from real project activity; read-only to users
-- except for deleting their own history. Inserts come from the server.
create policy "learning_events_select_own" on public.learning_events
  for select to authenticated using (user_id = (select auth.uid()));
create policy "learning_events_delete_own" on public.learning_events
  for delete to authenticated using (user_id = (select auth.uid()));

-- code_changes: ownership through the project.
create policy "code_changes_select_own" on public.code_changes
  for select to authenticated using (public.owns_project(project_id));
create policy "code_changes_insert_own" on public.code_changes
  for insert to authenticated
  with check (
    public.owns_project(project_id)
    and (conversation_id is null or public.owns_conversation(conversation_id))
  );
create policy "code_changes_delete_own" on public.code_changes
  for delete to authenticated using (public.owns_project(project_id));

-- ai_usage_events: users can see their usage; only the service role writes.
create policy "ai_usage_events_select_own" on public.ai_usage_events
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.ai_usage_events from anon, authenticated;
