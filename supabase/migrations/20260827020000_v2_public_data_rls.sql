-- V2 Phase 1: 수집 계층 RLS
-- docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §19.2
--
-- 기존 20260826030000_rls_policies.sql의 헬퍼 함수
-- is_workspace_member(uuid) / has_workspace_role(uuid, user_role[])를 재사용한다.

-- ===================================================================
-- data_sources
-- 워크스페이스에 종속되지 않는 전역 소스 레지스트리다.
-- 읽기는 로그인 사용자 전체, 쓰기는 서버(service_role) 전용으로 한정한다.
-- 커넥터 실행 결과(last_success_at 등)를 클라이언트가 조작하면 커버리지 표시가 거짓이 된다.
-- ===================================================================

alter table public.data_sources enable row level security;

create policy data_sources_select on public.data_sources
  for select to authenticated
  using (true);

-- insert/update/delete 정책을 만들지 않는다 -> authenticated는 쓰기 불가.
-- service_role은 RLS를 우회하므로 서버 라우트에서만 갱신된다.

-- ===================================================================
-- source_sync_runs
-- 같은 워크스페이스 구성원은 수집 이력을 볼 수 있다 (V2 §14.4 공공데이터 관리 화면).
-- 쓰기는 서버 전용이다. 수집은 cron/서버 라우트에서만 실행된다.
-- ===================================================================

alter table public.source_sync_runs enable row level security;

create policy source_sync_runs_select on public.source_sync_runs
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

-- ===================================================================
-- raw_business_events
-- V2 §7.5 개인정보 최소화: 원본 payload는 운영 진단용이므로 ADMIN만 읽는다.
-- 쓰기는 서버 전용이다.
-- ===================================================================

alter table public.raw_business_events enable row level security;

create policy raw_business_events_select on public.raw_business_events
  for select to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- business_source_records
-- 업체 상세에서 "이 업체는 어느 소스에서 언제 확인됐는가"를 보여주기 위해 읽기를 허용한다.
-- 쓰기는 수집 파이프라인(서버) 전용이다.
-- ===================================================================

alter table public.business_source_records enable row level security;

create policy business_source_records_select on public.business_source_records
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

-- ===================================================================
-- duplicate_review_queue
-- V2 §8.4: 자동병합하기에 확신이 낮은 쌍을 사람이 검토한다.
-- 읽기는 구성원 전체, 검토 결정(update)은 ADMIN만 할 수 있다.
-- 병합은 되돌리기 어려우므로 CALLER/FIELD에게 열지 않는다.
-- ===================================================================

alter table public.duplicate_review_queue enable row level security;

create policy duplicate_review_queue_select on public.duplicate_review_queue
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy duplicate_review_queue_update on public.duplicate_review_queue
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]))
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));
