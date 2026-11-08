-- Maps of public repositories made for guests, so the same commit isn't
-- downloaded and analyzed again for every visitor. Only the server reads and
-- writes this table.
create table public.public_repo_maps (
  repo_full_name text not null,
  branch text not null,
  commit_sha text not null,
  summary text,
  architecture jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (repo_full_name, branch)
);

alter table public.public_repo_maps enable row level security;
revoke all on public.public_repo_maps from anon, authenticated;
