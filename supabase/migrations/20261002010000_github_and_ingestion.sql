-- Sprint 2: GitHub connection, repository selection and ingestion
-- (spec 17-19, 38, 44, 46).

-- ---------------------------------------------------------------------------
-- github_connections: one GitHub account per user, connected with OAuth.
-- The access token is encrypted by the server before it is stored, and the
-- token column is never readable from the client.
-- ---------------------------------------------------------------------------

create table public.github_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  github_user_id bigint not null,
  login text not null,
  avatar_url text,
  scopes text[] not null default '{}',
  access_token_encrypted text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger github_connections_set_updated_at
  before update on public.github_connections
  for each row execute function public.set_updated_at();

alter table public.github_connections enable row level security;

create policy "github_connections_select_own" on public.github_connections
  for select to authenticated using (user_id = (select auth.uid()));

-- Users may read who they are connected as, never the token. Writes go
-- through the server (service role) only.
revoke all on public.github_connections from anon, authenticated;
grant select (user_id, github_user_id, login, avatar_url, scopes, created_at, updated_at)
  on public.github_connections to authenticated;

-- ---------------------------------------------------------------------------
-- projects: repository details and configurable ignore rules (spec 19).
-- github_repo_url, github_repo_id and default_branch already exist; the
-- selected branch is stored in default_branch.
-- ---------------------------------------------------------------------------

alter table public.projects
  add column github_repo_full_name text
    check (github_repo_full_name is null or github_repo_full_name ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'),
  add column ignore_patterns text[] not null default '{}'
    check (cardinality(ignore_patterns) <= 100);

-- ---------------------------------------------------------------------------
-- repository_snapshots: one row per ingestion run. Holds the summary the
-- "Analyzing your project..." screen and the AI context need. File contents
-- are never stored here (spec 44); they are fetched from GitHub on demand.
-- ---------------------------------------------------------------------------

create type public.snapshot_status as enum ('running', 'completed', 'failed');

create table public.repository_snapshots (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  repo_full_name text not null,
  branch text not null,
  commit_sha text,
  status public.snapshot_status not null default 'running',
  error text,
  file_count integer not null default 0,
  total_bytes bigint not null default 0,
  skipped_count integer not null default 0,
  skipped_secret_count integer not null default 0,
  truncated boolean not null default false,
  languages jsonb not null default '[]'::jsonb,
  frameworks jsonb not null default '[]'::jsonb,
  dependencies jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index repository_snapshots_project_id_idx on public.repository_snapshots (project_id, created_at desc);

-- ---------------------------------------------------------------------------
-- repository_files: the file manifest of a snapshot (paths and metadata only).
-- ---------------------------------------------------------------------------

create table public.repository_files (
  snapshot_id uuid not null references public.repository_snapshots (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  path text not null,
  sha text not null,
  size_bytes integer not null check (size_bytes >= 0),
  language text,
  primary key (snapshot_id, path)
);

create index repository_files_project_id_idx on public.repository_files (project_id);

alter table public.repository_snapshots enable row level security;
alter table public.repository_files enable row level security;

create policy "repository_snapshots_select_own" on public.repository_snapshots
  for select to authenticated using (user_id = (select auth.uid()));
create policy "repository_files_select_own" on public.repository_files
  for select to authenticated using (public.owns_project(project_id));

-- Ingestion results come from the server only, so they always reflect what
-- the pipeline actually found (and never include excluded secret files).
revoke insert, update, delete on public.repository_snapshots from anon, authenticated;
revoke insert, update, delete on public.repository_files from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Projects: users edit name, description and ignore rules directly. The
-- repository link and analysis results are written by the server after it
-- has verified GitHub access, so they can't be pointed at arbitrary repos.
-- ---------------------------------------------------------------------------

revoke update on public.projects from anon, authenticated;
grant update (name, description, ignore_patterns) on public.projects to authenticated;
revoke insert on public.projects from anon, authenticated;
grant insert (user_id, name, description, ignore_patterns) on public.projects to authenticated;
