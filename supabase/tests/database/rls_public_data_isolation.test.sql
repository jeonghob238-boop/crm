-- V2 수집 계층 RLS 검증
-- docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §19.2, §22 Phase 1 완료조건
-- ("두 workspace 사이 데이터 격리 테스트 통과")
--
-- 실행: supabase test db (로컬 스택이 떠 있어야 한다)

begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

-- 두 워크스페이스와 각 워크스페이스 사용자를 postgres(관리자) 권한으로 준비한다.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'pd-test-a@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'pd-test-b@example.com'),
  ('33333333-3333-3333-3333-333333333333', 'pd-test-caller@example.com');

insert into public.workspaces (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '테스트 워크스페이스 A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '테스트 워크스페이스 B');

insert into public.workspace_members (workspace_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'ADMIN'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'ADMIN'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 'CALLER');

-- 두 워크스페이스 각각에 수집 이력·원본이벤트·소스레코드·중복검토 행을 넣는다.
with src as (
  select id from public.data_sources where code = 'HIRA_HOSPITAL'
)
insert into public.source_sync_runs (id, workspace_id, data_source_id, status)
select
  ids.id,
  ids.ws,
  (select id from src),
  'SUCCESS'
from (values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd'::uuid, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid)
) as ids(id, ws);

insert into public.raw_business_events
  (workspace_id, data_source_id, source_record_id, payload_json, payload_checksum)
select
  ids.ws,
  (select id from public.data_sources where code = 'HIRA_HOSPITAL'),
  ids.rec,
  '{}'::jsonb,
  ids.rec
from (values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'rec-a'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, 'rec-b')
) as ids(ws, rec);

insert into public.businesses
  (id, workspace_id, business_name, normalized_name, industry_name, address_raw, address_normalized)
values
  ('e1111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A업체1', 'A업체1', '의원', '주소', '주소'),
  ('e2222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A업체2', 'A업체2', '의원', '주소', '주소'),
  ('e3333333-3333-3333-3333-333333333333', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'B업체1', 'B업체1', '의원', '주소', '주소');

insert into public.business_source_records
  (workspace_id, business_id, data_source_id, source_record_id, record_fingerprint)
select
  ids.ws,
  ids.biz,
  (select id from public.data_sources where code = 'HIRA_HOSPITAL'),
  ids.rec,
  ids.rec
from (values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'e1111111-1111-1111-1111-111111111111'::uuid, 'bsr-a'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, 'e3333333-3333-3333-3333-333333333333'::uuid, 'bsr-b')
) as ids(ws, biz, rec);

insert into public.duplicate_review_queue
  (workspace_id, business_id_a, business_id_b, match_rule, confidence)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'e1111111-1111-1111-1111-111111111111',
   'e2222222-2222-2222-2222-222222222222',
   'NAME_ADDRESS', 0.82);

-- ===================================================================
-- 워크스페이스 A의 ADMIN으로 요청
-- ===================================================================
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text,
  true
);

select is(
  (select count(*)::int from public.source_sync_runs),
  1,
  'A는 자기 워크스페이스의 수집 이력만 본다'
);

select is(
  (select count(*)::int from public.raw_business_events),
  1,
  'A는 자기 워크스페이스의 원본 이벤트만 본다'
);

select is(
  (select count(*)::int from public.business_source_records),
  1,
  'A는 자기 워크스페이스의 소스 레코드만 본다'
);

select is(
  (select count(*)::int from public.duplicate_review_queue),
  1,
  'A는 자기 워크스페이스의 중복검토 큐만 본다'
);

-- data_sources는 워크스페이스에 종속되지 않는 전역 레지스트리라 모두 읽을 수 있다.
select ok(
  (select count(*) from public.data_sources) >= 5,
  'data_sources 전역 레지스트리는 로그인 사용자가 읽을 수 있다'
);

-- 쓰기는 서버(service_role) 전용이다. 커넥터 실행 결과를 클라이언트가 조작하면
-- 커버리지 표시가 거짓이 된다(§6.3).
-- 주의: Postgres RLS는 UPDATE/DELETE에 해당 정책이 없으면 예외를 던지지 않고
-- 조용히 0행을 처리한다(예외를 던지는 것은 INSERT의 WITH CHECK 위반뿐이다).
-- 즉 보호는 정상 작동하지만 호출자에게는 "성공"처럼 보인다.
-- 서버 코드는 update 결과의 영향 행 수를 반드시 확인해야 한다.
update public.data_sources set enabled = false where code = 'HIRA_HOSPITAL';

select is(
  (select enabled from public.data_sources where code = 'HIRA_HOSPITAL'),
  true,
  'authenticated가 data_sources를 수정해도 값이 바뀌지 않는다 (조용히 차단)'
);

select is(
  (select count(*)::int from public.source_sync_runs
    where workspace_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  0,
  'A는 B의 수집 이력을 명시적으로 조회해도 볼 수 없다'
);

-- 수집은 cron·서버 라우트에서만 실행된다. 클라이언트가 가짜 수집 이력을 만들 수 없어야 한다.
select throws_ok(
  $$ insert into public.source_sync_runs (workspace_id, data_source_id, status)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
             (select id from public.data_sources where code = 'HIRA_HOSPITAL'),
             'RUNNING') $$,
  42501,
  null,
  'authenticated는 수집 이력을 직접 만들 수 없다'
);

-- ===================================================================
-- 같은 워크스페이스의 CALLER로 전환
-- §7.5 개인정보 최소화: 원본 payload는 ADMIN만 읽는다.
-- ===================================================================
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '33333333-3333-3333-3333-333333333333', 'role', 'authenticated')::text,
  true
);

select is(
  (select count(*)::int from public.raw_business_events),
  0,
  'CALLER는 원본 payload를 읽을 수 없다 (§7.5 개인정보 최소화)'
);

select is(
  (select count(*)::int from public.source_sync_runs),
  1,
  'CALLER도 수집 이력 자체는 볼 수 있다'
);

-- 병합은 되돌리기 어려워 ADMIN에게만 연다.
select is(
  (select count(*)::int from public.duplicate_review_queue),
  1,
  'CALLER는 중복검토 큐를 읽을 수 있다'
);

-- 위와 같은 이유로 예외가 아니라 0행으로 차단된다.
update public.duplicate_review_queue set status = 'MERGED'
 where business_id_a = 'e1111111-1111-1111-1111-111111111111';

select is(
  (select status::text from public.duplicate_review_queue
    where business_id_a = 'e1111111-1111-1111-1111-111111111111'),
  'PENDING',
  'CALLER가 중복검토 결정을 시도해도 상태가 바뀌지 않는다 (ADMIN 전용, 조용히 차단)'
);

select * from finish();

rollback;
