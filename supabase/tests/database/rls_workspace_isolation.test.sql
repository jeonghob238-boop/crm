-- RLS 워크스페이스 격리 검증 (PRODUCT_SPEC.md Phase 1 완료조건:
-- "다른 워크스페이스 데이터 접근 테스트 실패")
--
-- 실행: supabase test db (로컬 스택이 떠 있어야 한다)

begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

-- 두 워크스페이스와 각 워크스페이스에 속한 사용자를 postgres(관리자) 권한으로 준비한다.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'rls-test-a@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'rls-test-b@example.com');

insert into public.workspaces (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '테스트 워크스페이스 A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '테스트 워크스페이스 B');

insert into public.workspace_members (workspace_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'ADMIN'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'ADMIN');

-- 이후부터는 워크스페이스 A 사용자로 요청하는 것처럼 시뮬레이션한다.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text,
  true
);

select is(
  (select count(*)::int from public.workspaces),
  1,
  'A는 자신의 워크스페이스 1개만 볼 수 있다'
);

select is(
  (select name from public.workspaces limit 1),
  '테스트 워크스페이스 A',
  'A가 보는 워크스페이스는 A여야 한다'
);

select is(
  (select count(*)::int from public.workspace_members where workspace_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  0,
  'A는 B 워크스페이스의 멤버 목록을 볼 수 없다'
);

select throws_ok(
  $$ insert into public.workspace_members (workspace_id, user_id, role)
     values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111', 'ADMIN') $$,
  'new row violates row-level security policy for table "workspace_members"',
  'A는 B 워크스페이스에 스스로를 멤버로 추가할 수 없다'
);

-- 워크스페이스 B 사용자로 전환
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '22222222-2222-2222-2222-222222222222', 'role', 'authenticated')::text,
  true
);

select is(
  (select count(*)::int from public.workspaces),
  1,
  'B는 자신의 워크스페이스 1개만 볼 수 있다'
);

select is(
  (select name from public.workspaces limit 1),
  '테스트 워크스페이스 B',
  'B가 보는 워크스페이스는 B여야 한다'
);

select * from finish();

rollback;
