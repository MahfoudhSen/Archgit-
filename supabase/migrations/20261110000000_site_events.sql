-- What people do on ArchGit, for the owner's Usage page. No names, emails,
-- network addresses or question text: only what happened, whether the person
-- was signed in, and the repository when it's public. Only the server reads
-- and writes this table.
create table public.site_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) <= 40),
  signed_in boolean not null default false,
  repo text check (char_length(repo) <= 200),
  detail text check (char_length(detail) <= 200)
);

create index site_events_created_at_idx on public.site_events (created_at desc);

alter table public.site_events enable row level security;
revoke all on public.site_events from anon, authenticated;
