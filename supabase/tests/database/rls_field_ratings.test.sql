-- field_ratings RLS 및 제약 검증
-- docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §16.15

begin;

create extension if not exists pgtap with schema extensions;

select plan(5);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'fr-a@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'fr-b@example.com');

insert into public.workspaces (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '워크스페이스 A');

insert into public.workspace_members (workspace_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'FIELD'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222', 'FIELD');

insert into public.businesses
  (id, workspace_id, business_name, normalized_name, industry_name, address_raw, address_normalized)
values
  ('e1111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A업체', 'A업체', '의원', '주소', '주소');

-- 적합도는 1~5만 허용한다.
select throws_ok(
  $$ insert into public.field_ratings (workspace_id, business_id, user_id, rating)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e1111111-1111-1111-1111-111111111111',
             '11111111-1111-1111-1111-111111111111', 6) $$,
  23514,
  null,
  '적합도는 6점을 허용하지 않는다'
);

insert into public.field_ratings (workspace_id, business_id, user_id, rating, fit) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e1111111-1111-1111-1111-111111111111',
   '11111111-1111-1111-1111-111111111111', 4, 'HIGH');

-- 같은 사람이 같은 업체를 두 번 평가할 수 없다(최신으로 덮어써야 한다).
select throws_ok(
  $$ insert into public.field_ratings (workspace_id, business_id, user_id, rating)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e1111111-1111-1111-1111-111111111111',
             '11111111-1111-1111-1111-111111111111', 2) $$,
  23505,
  null,
  '같은 사람의 같은 업체 평가는 하나만 존재한다'
);

-- 다른 사람은 같은 업체를 따로 평가할 수 있다(조직 평균을 내려면 필요하다).
select lives_ok(
  $$ insert into public.field_ratings (workspace_id, business_id, user_id, rating)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e1111111-1111-1111-1111-111111111111',
             '22222222-2222-2222-2222-222222222222', 3) $$,
  '다른 사용자는 같은 업체를 별도로 평가할 수 있다'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text,
  true
);

select is(
  (select count(*)::int from public.field_ratings),
  2,
  '같은 워크스페이스의 평가는 모두 볼 수 있다 (조직 평균 산출용)'
);

-- 남의 평가를 대신 쓰면 조직 평균이 왜곡된다.
select throws_ok(
  $$ insert into public.field_ratings (workspace_id, business_id, user_id, rating)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e1111111-1111-1111-1111-111111111111',
             '22222222-2222-2222-2222-222222222222', 5) $$,
  42501,
  null,
  '남의 이름으로 평가를 남길 수 없다'
);

select * from finish();

rollback;
