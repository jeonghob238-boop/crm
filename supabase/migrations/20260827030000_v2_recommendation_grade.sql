-- V2 추천점수 컬럼
-- docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §10.1, §10.5
--
-- V1의 `score`/`grade`(A/B/C/EXCLUDED, 40/25/10/10/10/5 배점)는 QDB 업로드 경로가
-- 계속 쓰므로 그대로 둔다. V2 배점(35/30/15/10/5/5)과 등급(A+/A/B/C/D)은 별도 컬럼에 넣어
-- 두 경로가 서로를 덮어쓰지 않게 한다.

-- §10.5: A+ 85~100, A 70~84, B 55~69, C 40~54, D 0~39.
-- EXCLUDED는 §9.3의 제외 대상이며 "점수가 낮음"과 구분된다.
create type public.recommendation_grade_v2 as enum ('A_PLUS', 'A', 'B', 'C', 'D', 'EXCLUDED');

alter table public.businesses
  add column recommendation_score smallint not null default 0,
  add column recommendation_grade public.recommendation_grade_v2 not null default 'D',
  add column recommendation_reasons_json jsonb not null default '[]'::jsonb,
  -- 점수 산출에 쓴 규칙 버전. 규칙이 바뀌면 재평가 대상을 이 값으로 고른다(§16.14).
  add column recommendation_rule_version integer not null default 1,
  add column recommendation_scored_at timestamptz;

comment on column public.businesses.recommendation_score is
  'V2 §10.1 100점 모델 총점. V1의 score 컬럼과 배점 체계가 다르므로 섞어 쓰지 않는다.';

comment on column public.businesses.recommendation_grade is
  'V2 §10.5 등급. 기본 화면 노출은 이 값만으로 결정하지 않고 freshness_tier와 함께 본다 '
  '(isVisibleByDefaultV2 참고) — 신규성 배점이 35점뿐이라 3년 된 업체도 B등급이 될 수 있다.';

-- §14.3 신규사업장 표의 기본 정렬: 등급 우선, 같은 등급이면 최근 개업 순.
create index businesses_recommendation_idx
  on public.businesses (workspace_id, recommendation_grade, business_start_date desc);

-- 재평가 대상(규칙 버전이 뒤처진 업체)을 빠르게 찾는다.
create index businesses_rule_version_idx
  on public.businesses (workspace_id, recommendation_rule_version);
