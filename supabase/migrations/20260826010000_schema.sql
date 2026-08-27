-- 엘베타깃 CRM 초기 스키마
-- docs/PRODUCT_SPEC.md 13장, CLAUDE.md 실제 QDB 데이터 보정사항 반영

-- ===================================================================
-- ENUM 타입
-- ===================================================================

create type public.user_role as enum ('ADMIN', 'CALLER', 'FIELD');

create type public.lead_status as enum (
  'NEW',
  'CALL_QUEUED',
  'CALLING',
  'INTERESTED',
  'QUOTE_SENT',
  'VISIT_SCHEDULED',
  'NEGOTIATING',
  'WON',
  'HOLD',
  'LOST',
  'DO_NOT_CALL'
);

create type public.activity_type as enum (
  'IMPORT',
  'CALL_ATTEMPT',
  'CALL_CONNECTED',
  'SMS',
  'KAKAO_MESSAGE',
  'VISIT',
  'QUOTE',
  'STATUS_CHANGE',
  'MEMO',
  'DO_NOT_CALL'
);

create type public.business_grade as enum ('A', 'B', 'C', 'EXCLUDED');

create type public.geocode_status as enum ('PENDING', 'SUCCESS', 'FAILED');

-- CLAUDE.md "실제 QDB 데이터 보정사항" 참고: 실제 포털DB 소스에는 인허가일자가 없어
-- opened_at 값의 출처(인허가 원본 vs 포털 등록일)를 구분해야 한다.
create type public.opened_at_source as enum ('LICENSE_DATE', 'PORTAL_REGISTERED_AT', 'UNKNOWN');

create type public.import_status as enum ('ANALYZING', 'READY', 'IMPORTING', 'DONE', 'FAILED');

create type public.appointment_status as enum ('SCHEDULED', 'COMPLETED', 'CANCELED', 'NO_SHOW');

create type public.recommendation_rule_type as enum ('INCLUDE', 'EXCLUDE', 'SCORE');

-- ===================================================================
-- workspaces
-- ===================================================================

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  default_region_preset_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ===================================================================
-- profiles (auth.users 1:1)
-- ===================================================================

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ===================================================================
-- workspace_members
-- ===================================================================

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.user_role not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id, role)
);

create index workspace_members_user_id_idx on public.workspace_members (user_id);
create index workspace_members_workspace_id_idx on public.workspace_members (workspace_id);

-- ===================================================================
-- recommendation_rules
-- ===================================================================

create table public.recommendation_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  rule_type public.recommendation_rule_type not null,
  category text not null,
  keyword text not null,
  score_value integer not null default 0,
  priority integer not null default 0,
  is_active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now()
);

create index recommendation_rules_workspace_id_idx on public.recommendation_rules (workspace_id);
create index recommendation_rules_active_idx on public.recommendation_rules (is_active) where is_active;

-- ===================================================================
-- import_runs
-- ===================================================================

create table public.import_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  uploaded_by uuid not null references public.profiles (id),
  file_name text not null,
  file_hash text not null,
  total_rows integer not null default 0,
  inserted_rows integer not null default 0,
  updated_rows integer not null default 0,
  excluded_rows integer not null default 0,
  error_rows integer not null default 0,
  status public.import_status not null default 'ANALYZING',
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index import_runs_workspace_id_idx on public.import_runs (workspace_id, created_at desc);
create index import_runs_file_hash_idx on public.import_runs (workspace_id, file_hash);

-- ===================================================================
-- businesses
-- ===================================================================

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,

  fingerprint text,
  business_no text,

  business_name text not null,
  normalized_name text not null,
  -- CLAUDE.md: 마스킹된 상호명("남원연****과의원")은 정규화 매칭·중복판정에서 제외해야 하므로 별도 플래그로 표시한다.
  is_name_masked boolean not null default false,

  industry_name text not null,
  industry_category text,

  phone_raw text,
  phone_normalized text,
  is_phone_masked boolean not null default false,

  address_raw text not null,
  address_normalized text not null,
  is_address_masked boolean not null default false,

  province text,
  city text,
  district text,
  dong text,

  latitude numeric,
  longitude numeric,
  geocode_status public.geocode_status not null default 'PENDING',
  geocoded_at timestamptz,

  opened_at date,
  -- CLAUDE.md: 실제 QDB(포털DB) 소스는 개업일이 아니라 "포털 등록일"만 제공하므로 출처를 구분 저장한다.
  opened_at_source public.opened_at_source not null default 'UNKNOWN',

  source_status text,

  score smallint not null default 0,
  grade public.business_grade not null default 'EXCLUDED',
  recommendation_reasons jsonb not null default '[]'::jsonb,
  rule_version integer not null default 1,
  manual_override boolean not null default false,
  override_reason text,

  -- CLAUDE.md: 마스킹된 레코드는 fingerprint 계산에서 제외되어 자동 병합 대상이 아니므로,
  -- 수동 검토가 필요함을 표시하는 플래그를 둔다.
  manual_review_required boolean not null default false,
  manual_review_reason text,

  lead_status public.lead_status not null default 'NEW',
  assigned_to uuid references public.profiles (id),
  next_action_at timestamptz,
  last_contacted_at timestamptz,

  do_not_call boolean not null default false,
  do_not_call_at timestamptz,

  source_file_name text,
  source_import_id uuid references public.import_runs (id),

  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index businesses_workspace_fingerprint_uidx
  on public.businesses (workspace_id, fingerprint)
  where fingerprint is not null;

create index businesses_region_opened_idx
  on public.businesses (workspace_id, province, city, opened_at desc);

create index businesses_score_idx
  on public.businesses (workspace_id, score desc, opened_at desc);

create index businesses_lead_status_idx
  on public.businesses (workspace_id, lead_status, next_action_at);

create index businesses_phone_idx
  on public.businesses (workspace_id, phone_normalized);

create index businesses_dnc_idx
  on public.businesses (workspace_id, do_not_call);

-- ===================================================================
-- activities
-- ===================================================================

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  activity_type public.activity_type not null,
  actor_id uuid not null references public.profiles (id),
  title text not null,
  content text,
  from_status public.lead_status,
  to_status public.lead_status,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  is_deleted boolean not null default false
);

create index activities_business_id_idx on public.activities (business_id, occurred_at desc);
create index activities_workspace_id_idx on public.activities (workspace_id, occurred_at desc);

-- ===================================================================
-- appointments
-- ===================================================================

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  assigned_to uuid not null references public.profiles (id),
  starts_at timestamptz not null,
  ends_at timestamptz,
  status public.appointment_status not null default 'SCHEDULED',
  memo text,
  route_order integer,
  reminder_minutes integer not null default 30,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index appointments_assignee_idx on public.appointments (workspace_id, assigned_to, starts_at);
create index appointments_business_idx on public.appointments (business_id, starts_at desc);

-- ===================================================================
-- saved_region_presets
-- ===================================================================

create table public.saved_region_presets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  regions jsonb not null default '[]'::jsonb,
  days integer,
  min_score integer,
  industries jsonb not null default '[]'::jsonb,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create index saved_region_presets_workspace_idx on public.saved_region_presets (workspace_id);

alter table public.workspaces
  add constraint workspaces_default_region_preset_id_fk
  foreign key (default_region_preset_id) references public.saved_region_presets (id)
  on delete set null
  deferrable initially deferred;

-- ===================================================================
-- sync_mutations (오프라인 변경 중복적용 방지)
-- ===================================================================

create table public.sync_mutations (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  entity_type text not null,
  entity_id uuid not null,
  applied_at timestamptz not null default now()
);

create index sync_mutations_workspace_idx on public.sync_mutations (workspace_id, applied_at desc);
