-- New guest analyses, so the hourly limit holds across every server instance
-- instead of resetting on each one. Visitors are stored as a salted hash, never
-- as an IP address. Only the server reads and writes this table.
create table public.guest_map_requests (
  id bigint generated always as identity primary key,
  visitor text not null,
  created_at timestamptz not null default now()
);

create index guest_map_requests_visitor_idx on public.guest_map_requests (visitor, created_at desc);
create index guest_map_requests_created_at_idx on public.guest_map_requests (created_at);

alter table public.guest_map_requests enable row level security;
revoke all on public.guest_map_requests from anon, authenticated;
