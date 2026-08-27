-- V2 Phase 1: 공공데이터 수집 계층
-- docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §16.3~16.7, §8
--
-- V1의 QDB 파일 업로드(import_runs)는 그대로 유지한다 (V2 §6.2에서 보조 수단으로 남김).
-- 이 마이그레이션은 API 기반 수집 계층을 "추가"할 뿐 기존 테이블을 파괴하지 않는다.

-- ===================================================================
-- ENUM 타입
-- ===================================================================

-- V2 §16.3: 소스 코드. EDU_*(시도교육청)는 교육청별로 늘어나므로 text 컬럼 + check가 아니라
-- 자유 text로 두고, 여기 enum은 "수집 계층의 상태값"에만 사용한다.
create type public.source_sync_status as enum (
  'RUNNING',
  'SUCCESS',
  'PARTIAL',
  'FAILED'
);

-- V2 §7.3: 잘못된 행 하나 때문에 페이지 전체를 폐기하지 않고 quarantine에 보관한다.
create type public.raw_event_processing_status as enum (
  'PENDING',
  'PROCESSED',
  'QUARANTINED',
  'SKIPPED'
);

-- V2 §8.2: 신규 판정 기준일의 근거와 신뢰도
create type public.start_date_basis as enum (
  'OPENED_AT',
  'PERMIT_DATE',
  'UNKNOWN'
);

create type public.confidence_level as enum ('HIGH', 'MEDIUM', 'LOW');

-- V2 §8.3: 신규 구간
create type public.freshness_tier as enum ('S', 'A', 'B', 'C', 'OLD', 'UNKNOWN');

-- V2 §7.4: 영업상태 표준화
create type public.operation_status as enum (
  'OPEN',
  'SUSPENDED',
  'CLOSED',
  'UNKNOWN'
);

-- V2 §16.8
create type public.duplicate_review_status as enum ('PENDING', 'MERGED', 'SEPARATE');

-- V2 §6.3: 지역·업종별 커버리지 상태
create type public.coverage_status as enum ('NORMAL', 'PARTIAL', 'UNSUPPORTED', 'ERROR');

-- ===================================================================
-- data_sources (V2 §16.3)
-- 비밀키는 이 테이블에 저장하지 않는다. 환경변수에서만 읽는다.
-- ===================================================================

create table public.data_sources (
  id uuid primary key default gen_random_uuid(),

  -- LOCALDATA, HIRA_HOSPITAL, HIRA_PHARMACY, EDU_*, NTS_VALIDATE, MANUAL
  code text not null unique,
  name text not null,
  connector_version integer not null default 1,
  enabled boolean not null default true,

  -- V2 §6.3: "전국 모든 신규사업장"이라고 과장하지 않기 위한 정직한 커버리지 기술
  coverage_note text,
  coverage_status public.coverage_status not null default 'NORMAL',

  last_success_at timestamptz,
  last_error_code text,
  next_run_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.data_sources is
  'V2 §16.3 공공데이터 소스 레지스트리. 인증키는 절대 저장하지 않는다.';

-- ===================================================================
-- source_sync_runs (V2 §16.4)
-- ===================================================================

create table public.source_sync_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  data_source_id uuid not null references public.data_sources (id) on delete cascade,

  started_at timestamptz not null default now(),
  finished_at timestamptz,

  -- 조회한 개설일 범위 (API가 날짜 필터를 지원하지 않는 소스에서는 수집측 필터 기준)
  date_from date,
  date_to date,

  status public.source_sync_status not null default 'RUNNING',

  -- V2 §7.3: 중간 실패 시 처음부터 다시 돌지 않기 위한 재개 지점
  checkpoint_json jsonb not null default '{}'::jsonb,

  fetched_count integer not null default 0,
  new_count integer not null default 0,
  updated_count integer not null default 0,
  duplicate_count integer not null default 0,
  quarantined_count integer not null default 0,

  -- V2 §5.1: 오류 요약에서 serviceKey를 반드시 제거한 뒤 저장한다.
  error_summary_redacted text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index source_sync_runs_source_idx
  on public.source_sync_runs (workspace_id, data_source_id, started_at desc);

create index source_sync_runs_status_idx
  on public.source_sync_runs (workspace_id, status, started_at desc);

-- ===================================================================
-- raw_business_events (V2 §16.5)
-- 원본 payload 보존. V2 §7.5에 따라 기본 180일 후 정리 대상이다.
-- ===================================================================

create table public.raw_business_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  data_source_id uuid not null references public.data_sources (id) on delete cascade,
  source_sync_run_id uuid references public.source_sync_runs (id) on delete set null,

  source_record_id text not null,
  payload_json jsonb not null,
  payload_checksum text not null,

  source_updated_at timestamptz,
  collected_at timestamptz not null default now(),

  processing_status public.raw_event_processing_status not null default 'PENDING',
  quarantine_reason text,

  created_at timestamptz not null default now()
);

-- V2 §16.5: 같은 소스의 같은 레코드가 내용까지 같으면 중복 저장하지 않는다.
-- 7일치를 매일 재조회해도 payload가 그대로면 행이 늘지 않는다.
create unique index raw_business_events_dedup_uidx
  on public.raw_business_events (data_source_id, source_record_id, payload_checksum);

create index raw_business_events_pending_idx
  on public.raw_business_events (workspace_id, processing_status, collected_at);

create index raw_business_events_collected_idx
  on public.raw_business_events (collected_at);

comment on column public.raw_business_events.payload_json is
  'V2 §7.5 보존기간 기본 180일. 개인 연락처는 저장하지 않고 공개 대표전화만 포함한다.';

-- ===================================================================
-- businesses 확장 (V2 §16.6, §8.1~8.3)
-- 기존 컬럼은 건드리지 않고 추가만 한다.
-- ===================================================================

alter table public.businesses
  -- V2 §8.1: 반드시 분리해야 하는 날짜들
  add column permit_date date,
  add column closed_at date,
  add column first_seen_at timestamptz,
  add column last_seen_at timestamptz,
  add column source_updated_at timestamptz,

  -- V2 §8.2: 신규 판정에 실제로 사용하는 기준일과 그 근거
  add column business_start_date date,
  add column start_date_basis public.start_date_basis not null default 'UNKNOWN',
  add column start_date_confidence public.confidence_level not null default 'LOW',

  -- V2 §8.3
  add column freshness_tier public.freshness_tier not null default 'UNKNOWN',

  -- V2 §7.4
  add column operation_status public.operation_status not null default 'UNKNOWN',
  add column permit_number text,
  -- V2 §7.5: 사업자번호 원문 대신 단방향 hash만 보관한다.
  add column business_number_hash text,

  -- V2 §16.6: 소스가 좌표를 직접 제공하는 경우(HIRA XPos/YPos)를 구분한다.
  add column geocode_confidence public.confidence_level,
  add column coordinate_source text,

  -- V2 §16.6: 제외 사유를 grade와 별도로 보관 (음식점 제외인지, 폐업인지 구분)
  add column excluded boolean not null default false,
  add column excluded_reason text;

comment on column public.businesses.business_start_date is
  'V2 §8.2 chooseBusinessStartDate() 결과. opened_at > permit_date 순으로 선택하며 '
  'first_seen_at은 절대 기준일로 쓰지 않는다(발견 신규 != 개업 신규).';

comment on column public.businesses.coordinate_source is
  'SOURCE_PROVIDED(HIRA XPos/YPos 등) 또는 KAKAO_GEOCODE. 소스 제공 좌표를 우선한다.';

-- V2 §16.6 인덱스
create index businesses_region_start_idx
  on public.businesses (workspace_id, province, city, business_start_date desc);

create index businesses_freshness_idx
  on public.businesses (workspace_id, freshness_tier, business_start_date desc);

create index businesses_permit_number_idx
  on public.businesses (workspace_id, permit_number)
  where permit_number is not null;

create index businesses_business_number_hash_idx
  on public.businesses (workspace_id, business_number_hash)
  where business_number_hash is not null;

-- ===================================================================
-- business_source_records (V2 §16.7)
-- 한 업체가 여러 소스에서 발견될 수 있다 (예: 의원이 HIRA와 LOCALDATA 양쪽에).
-- ===================================================================

create table public.business_source_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  data_source_id uuid not null references public.data_sources (id) on delete cascade,

  source_record_id text not null,
  source_status text,

  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  source_updated_at timestamptz,

  record_fingerprint text not null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- V2 §16.7 + §8.4 1순위: 같은 소스의 같은 source_record_id는 언제나 같은 업체다.
create unique index business_source_records_uidx
  on public.business_source_records (data_source_id, source_record_id);

create index business_source_records_business_idx
  on public.business_source_records (workspace_id, business_id);

-- ===================================================================
-- duplicate_review_queue (V2 §16.8)
-- §8.4의 4~5순위 매칭은 confidence가 낮으면 자동병합하지 않고 여기로 보낸다.
-- ===================================================================

create table public.duplicate_review_queue (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,

  business_id_a uuid not null references public.businesses (id) on delete cascade,
  business_id_b uuid not null references public.businesses (id) on delete cascade,

  match_rule text not null,
  match_evidence jsonb not null default '{}'::jsonb,
  confidence numeric(4, 3) not null,

  status public.duplicate_review_status not null default 'PENDING',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint duplicate_review_queue_distinct_pair check (business_id_a <> business_id_b)
);

-- 같은 쌍이 매일 재수집으로 반복 등록되지 않게 한다 (순서 무관하게 1건).
create unique index duplicate_review_queue_pair_uidx
  on public.duplicate_review_queue (
    workspace_id,
    least(business_id_a, business_id_b),
    greatest(business_id_a, business_id_b)
  );

create index duplicate_review_queue_pending_idx
  on public.duplicate_review_queue (workspace_id, status, confidence desc);

-- ===================================================================
-- updated_at 트리거 (기존 set_updated_at() 재사용)
-- ===================================================================

create trigger data_sources_set_updated_at
  before update on public.data_sources
  for each row execute function public.set_updated_at();

create trigger source_sync_runs_set_updated_at
  before update on public.source_sync_runs
  for each row execute function public.set_updated_at();

create trigger business_source_records_set_updated_at
  before update on public.business_source_records
  for each row execute function public.set_updated_at();

create trigger duplicate_review_queue_set_updated_at
  before update on public.duplicate_review_queue
  for each row execute function public.set_updated_at();

-- ===================================================================
-- 소스 레지스트리 seed (V2 §6.1~6.3)
-- 실호출로 검증된 커버리지를 정직하게 기록한다.
-- ===================================================================

insert into public.data_sources (code, name, coverage_note, coverage_status, enabled)
values
  (
    'HIRA_HOSPITAL',
    '건강보험심사평가원 병원정보서비스',
    '전국 병원·의원·치과·한의원 약 8만 건. 개설일자(estbDd)와 좌표(XPos/YPos)를 소스가 직접 제공한다. '
      || '개설일 범위 검색 파라미터가 없어 시도·시군구로 조회한 뒤 수집측에서 필터링한다.',
    'NORMAL',
    true
  ),
  (
    'HIRA_PHARMACY',
    '건강보험심사평가원 약국정보서비스',
    '전국 약국. 응답 구조는 병원정보서비스와 동일하다.',
    'NORMAL',
    true
  ),
  (
    'LOCALDATA',
    '지방행정 인허가데이터개방',
    '운동·뷰티·주거생활·숙박 등 비의료 업종의 1차 발견 소스. '
      || '2026-08-27 기준 인증키가 없어 비활성이며, 해당 업종 커버리지는 미지원 상태다.',
    'UNSUPPORTED',
    false
  ),
  (
    'NTS_VALIDATE',
    '국세청 사업자등록 상태조회',
    '이미 확보한 사업자번호의 계속·휴업·폐업 검증 전용. 신규 사업자 발견 API로 사용하지 않는다. '
      || 'HIRA 응답에는 사업자번호가 없어 현재 연결 대상이 없다.',
    'PARTIAL',
    false
  ),
  (
    'MANUAL',
    '수동 CSV/QDB 업로드',
    'V1에서 구현된 파일 업로드 경로. V2에서는 누락지역 긴급 보완용 보조 수단이다.',
    'PARTIAL',
    true
  );
