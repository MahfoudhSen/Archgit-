-- Spec 39: "User A must never be able to query User B's project. Test this
-- explicitly." Run with scripts/test-db.sh. Any failed assertion raises.

\set ON_ERROR_STOP on
\o /dev/null

create schema if not exists tests;
grant usage on schema tests to anon, authenticated;

create or replace function tests.expect_count(query text, expected bigint, label text)
returns void language plpgsql as $$
declare actual bigint;
begin
  execute format('select count(*) from (%s) q', query) into actual;
  if actual <> expected then
    raise exception 'FAIL %: expected % rows, got %', label, expected, actual;
  end if;
  raise notice 'ok - %', label;
end $$;

create or replace function tests.expect_affected(stmt text, expected bigint, label text)
returns void language plpgsql as $$
declare actual bigint;
begin
  execute stmt;
  get diagnostics actual = row_count;
  if actual <> expected then
    raise exception 'FAIL %: expected % affected rows, got %', label, expected, actual;
  end if;
  raise notice 'ok - %', label;
end $$;

create or replace function tests.expect_error(stmt text, label text)
returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok - % (%)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL %: statement succeeded but should have been rejected', label;
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- Fixtures, created as superuser (bypasses RLS).
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.com', '{"full_name": "User A"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.com', '{"name": "User B"}');

insert into public.projects (id, user_id, name) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'A project'),
  ('bbbbbbbb-1111-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'B project');

insert into public.conversations (id, project_id, user_id, title) values
  ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'A chat'),
  ('bbbbbbbb-2222-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'B chat');

insert into public.messages (conversation_id, user_id, role, content) values
  ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'user', 'hi from A'),
  ('bbbbbbbb-2222-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'user', 'hi from B');

insert into public.project_decisions (project_id, title) values
  ('bbbbbbbb-1111-0000-0000-000000000002', 'B decision');
insert into public.learning_events (user_id, project_id, type, concept) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000002', 'implemented', 'REST APIs');
insert into public.code_changes (project_id, file_path, change_type) values
  ('bbbbbbbb-1111-0000-0000-000000000002', 'src/b.ts', 'created');
insert into public.ai_usage_events (user_id, request_type) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'chat');

-- Profile trigger
select tests.expect_count($q$select 1 from public.profiles where display_name = 'User A' and plan = 'free'$q$, 1, 'signup trigger creates a free profile from full_name');
select tests.expect_count($q$select 1 from public.profiles where display_name = 'User B'$q$, 1, 'signup trigger falls back to name');

-- ---------------------------------------------------------------------------
-- Act as User A
-- ---------------------------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);

select tests.expect_count('select 1 from public.profiles', 1, 'A sees only their own profile');
select tests.expect_count('select 1 from public.projects', 1, 'A sees only their own project');
select tests.expect_count($q$select 1 from public.projects where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$, 0, 'A cannot query B''s project');
select tests.expect_count('select 1 from public.conversations', 1, 'A sees only their own conversations');
select tests.expect_count('select 1 from public.messages', 1, 'A sees only their own messages');
select tests.expect_count('select 1 from public.project_decisions', 0, 'A cannot see B''s decisions');
select tests.expect_count('select 1 from public.learning_events', 0, 'A cannot see B''s learning events');
select tests.expect_count('select 1 from public.code_changes', 0, 'A cannot see B''s code changes');
select tests.expect_count('select 1 from public.ai_usage_events', 0, 'A cannot see B''s AI usage');

select tests.expect_affected($q$update public.projects set name = 'hacked' where id = 'bbbbbbbb-1111-0000-0000-000000000002'$q$, 0, 'A cannot rename B''s project');
select tests.expect_affected($q$update public.projects set architecture_state = '{}' where id = 'bbbbbbbb-1111-0000-0000-000000000002'$q$, 0, 'A cannot change B''s architecture');
select tests.expect_affected($q$delete from public.projects where id = 'bbbbbbbb-1111-0000-0000-000000000002'$q$, 0, 'A cannot delete B''s project');
select tests.expect_affected($q$delete from public.messages where conversation_id = 'bbbbbbbb-2222-0000-0000-000000000002'$q$, 0, 'A cannot delete B''s messages');

select tests.expect_error($q$insert into public.projects (user_id, name) values ('bbbbbbbb-0000-0000-0000-000000000002', 'planted')$q$, 'A cannot create a project owned by B');
select tests.expect_error($q$insert into public.conversations (project_id, user_id) values ('bbbbbbbb-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001')$q$, 'A cannot open a conversation in B''s project');
select tests.expect_error($q$insert into public.messages (conversation_id, user_id, role, content) values ('bbbbbbbb-2222-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'user', 'x')$q$, 'A cannot post into B''s conversation');
select tests.expect_error($q$insert into public.project_decisions (project_id, title) values ('bbbbbbbb-1111-0000-0000-000000000002', 'x')$q$, 'A cannot add a decision to B''s project');
select tests.expect_error($q$insert into public.code_changes (project_id, file_path, change_type) values ('bbbbbbbb-1111-0000-0000-000000000002', 'x', 'created')$q$, 'A cannot record a change in B''s project');
select tests.expect_error($q$update public.projects set user_id = 'bbbbbbbb-0000-0000-0000-000000000002' where id = 'aaaaaaaa-1111-0000-0000-000000000001'$q$, 'A cannot hand a project to B');
select tests.expect_error($q$update public.conversations set project_id = 'bbbbbbbb-1111-0000-0000-000000000002' where id = 'aaaaaaaa-2222-0000-0000-000000000001'$q$, 'A cannot move a conversation into B''s project');

select tests.expect_error($q$update public.profiles set plan = 'pro'$q$, 'A cannot upgrade their own plan');
select tests.expect_error($q$update public.profiles set email = 'x@example.com'$q$, 'A cannot change their profile email directly');
select tests.expect_affected($q$update public.profiles set display_name = 'Renamed A'$q$, 1, 'A can rename themselves');
select tests.expect_error($q$insert into public.ai_usage_events (user_id, request_type) values ('aaaaaaaa-0000-0000-0000-000000000001', 'chat')$q$, 'A cannot write their own AI usage counter');
select tests.expect_error($q$delete from public.ai_usage_events$q$, 'A cannot reset AI usage');
select tests.expect_error($q$insert into public.learning_events (user_id, type, concept) values ('aaaaaaaa-0000-0000-0000-000000000001', 'x', 'y')$q$, 'A cannot self-award learning events');

-- Happy path for A's own data
select tests.expect_affected($q$insert into public.projects (user_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'A second project')$q$, 1, 'A can create their own project');
select tests.expect_affected($q$insert into public.conversations (project_id, user_id) values ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001')$q$, 1, 'A can open a conversation in their project');
select tests.expect_affected($q$insert into public.project_decisions (project_id, title, reason) values ('aaaaaaaa-1111-0000-0000-000000000001', 'Use Postgres', 'relational data')$q$, 1, 'A can record a decision in their project');

-- ---------------------------------------------------------------------------
-- Anonymous visitors see nothing
-- ---------------------------------------------------------------------------
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select tests.expect_count('select 1 from public.projects', 0, 'anon sees no projects');
select tests.expect_count('select 1 from public.profiles', 0, 'anon sees no profiles');
select tests.expect_count('select 1 from public.messages', 0, 'anon sees no messages');
select tests.expect_error($q$insert into public.projects (user_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'anon')$q$, 'anon cannot create projects');

reset role;
\o
\echo 'All RLS tests passed.'
