-- route_plans / route_stops RLS 및 제약 검증
-- docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §16.11~16.12, §19.2

begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'route-a@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'route-b@example.com');

insert into public.workspaces (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '워크스페이스 A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '워크스페이스 B');

insert into public.workspace_members (workspace_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'FIELD'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'FIELD');

insert into public.businesses
  (id, workspace_id, business_name, normalized_name, industry_name, address_raw, address_normalized)
values
  ('e1111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A업체', 'A업체', '의원', '주소', '주소'),
  ('e2222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'B업체', 'B업체', '의원', '주소', '주소');

insert into public.route_plans (id, workspace_id, route_date, assigned_to, status) values
  ('c1111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-08-28', '11111111-1111-1111-1111-111111111111', 'ACTIVE'),
  ('c2222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '2026-08-28', '22222222-2222-2222-2222-222222222222', 'ACTIVE');

insert into public.route_stops (route_plan_id, workspace_id, business_id, sequence) values
  ('c1111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e1111111-1111-1111-1111-111111111111', 1),
  ('c2222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'e2222222-2222-2222-2222-222222222222', 1);

-- 하루에 활성 동선은 담당자당 하나여야 한다.
select throws_ok(
  $$ insert into public.route_plans (workspace_id, route_date, assigned_to, status)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-08-28',
             '11111111-1111-1111-1111-111111111111', 'ACTIVE') $$,
  23505,
  null,
  '같은 날 같은 담당자에게 활성 동선이 둘일 수 없다'
);

-- 취소된 동선은 여러 개 있어도 된다. 재계산 이력이 남아야 하기 때문이다.
select lives_ok(
  $$ insert into public.route_plans (workspace_id, route_date, assigned_to, status)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-08-28',
             '11111111-1111-1111-1111-111111111111', 'CANCELLED') $$,
  '취소된 동선은 같은 날 여러 개 존재할 수 있다'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text,
  true
);

select is(
  (select count(*)::int from public.route_plans),
  2,
  'A는 자기 워크스페이스 동선만 본다 (활성 1 + 취소 1)'
);

select is(
  (select count(*)::int from public.route_stops),
  1,
  'A는 자기 워크스페이스 방문지만 본다'
);

select is(
  (select count(*)::int from public.route_plans
    where workspace_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  0,
  'A는 B의 동선을 명시적으로 조회해도 볼 수 없다'
);

-- 다른 워크스페이스에 동선을 만들 수 없다.
select throws_ok(
  $$ insert into public.route_plans (workspace_id, route_date, assigned_to)
     values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '2026-08-29',
             '11111111-1111-1111-1111-111111111111') $$,
  42501,
  null,
  'A는 B 워크스페이스에 동선을 만들 수 없다'
);

select * from finish();

rollback;
