-- Codebases a user adds by link to explore, separate from their own projects.
-- Only the server sets this: the column grants from the GitHub migration still
-- limit what clients can write to projects.
alter table public.projects
  add column is_external boolean not null default false;
