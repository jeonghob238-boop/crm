-- =====================================================================
-- 엘베타깃 CRM — 클라우드 스키마 일괄 적용 스크립트
--
-- Supabase CLI 로그인 없이 대시보드에서 바로 적용하기 위한 파일이다.
-- supabase/migrations/*.sql 16개를 순서대로 이어붙여 자동 생성했다.
-- 이 파일을 직접 고치지 말고, 마이그레이션을 고친 뒤 다시 생성한다.
--
-- 사용법:
--   Supabase 콘솔 > SQL Editor > New query > 이 파일 전체를 붙여넣고 Run
--
-- 전체가 하나의 트랜잭션이다. 중간에 실패하면 아무것도 적용되지 않으므로
-- 반쯤 적용된 상태로 남지 않는다.
--
-- 마지막에 supabase_migrations.schema_migrations에 16개 버전을 기록한다.
-- 이걸 빼먹으면 나중에 `supabase db push`가 같은 마이그레이션을 다시 적용하려 한다.
-- =====================================================================

BEGIN;

-- CLI가 쓰는 마이그레이션 이력 테이블. 클라우드 프로젝트에는 보통 이미 있지만,
-- 없을 수도 있으므로 만들어 둔다.
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text NOT NULL PRIMARY KEY,
  statements text[],
  name text
);


-- ---------------------------------------------------------------------
-- 20260826010000_schema.sql
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 20260826020000_functions_triggers.sql
-- ---------------------------------------------------------------------

-- updated_at 자동 갱신, 신규 auth.users 가입 시 profile 생성,
-- 최초 관리자가 워크스페이스를 만들며 가입하는 흐름을 지원하는 함수/트리거

-- ===================================================================
-- updated_at 자동 갱신
-- ===================================================================

create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger workspaces_set_updated_at
  before update on public.workspaces
  for each row execute function public.set_updated_at();

create trigger businesses_set_updated_at
  before update on public.businesses
  for each row execute function public.set_updated_at();

create trigger appointments_set_updated_at
  before update on public.appointments
  for each row execute function public.set_updated_at();

-- businesses.version은 낙관적 동시수정 충돌감지(PRODUCT_SPEC.md 2.2, 15.3)에 쓰이므로
-- 매 UPDATE마다 자동 증가시킨다.
create function public.bump_business_version()
returns trigger
language plpgsql
as $$
begin
  new.version = old.version + 1;
  return new;
end;
$$;

create trigger businesses_bump_version
  before update on public.businesses
  for each row execute function public.bump_business_version();

-- ===================================================================
-- auth.users -> public.profiles 자동 생성
-- ===================================================================

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'phone'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===================================================================
-- 최초 관리자 워크스페이스 생성
-- ===================================================================

-- 로그인한 사용자가 새 워크스페이스를 만들고 그 자리에서 ADMIN+FIELD로 가입한다.
-- PRODUCT_SPEC.md 4.1: "초기 관리자 계정은 ADMIN + FIELD 권한을 함께 가진다."
-- SECURITY DEFINER로 workspace_members INSERT RLS(ADMIN만 신규멤버 추가 가능)를 우회해
-- 최초 1건의 ADMIN 멤버십을 안전하게 발급한다.
create function public.create_workspace_and_join_as_admin(workspace_name text)
returns public.workspaces
language plpgsql
security definer
set search_path = public
as $$
declare
  new_workspace public.workspaces;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  insert into public.workspaces (name)
  values (workspace_name)
  returning * into new_workspace;

  insert into public.workspace_members (workspace_id, user_id, role)
  values
    (new_workspace.id, auth.uid(), 'ADMIN'),
    (new_workspace.id, auth.uid(), 'FIELD');

  return new_workspace;
end;
$$;

revoke all on function public.create_workspace_and_join_as_admin(text) from public;
grant execute on function public.create_workspace_and_join_as_admin(text) to authenticated;


-- ---------------------------------------------------------------------
-- 20260826030000_rls_policies.sql
-- ---------------------------------------------------------------------

-- Row Level Security
-- PRODUCT_SPEC.md 4.2: 모든 공개 스키마 테이블에 RLS 활성화, 사용자는 자신이 속한
-- 워크스페이스 데이터만 읽고 쓸 수 있어야 한다.
--
-- 참고: business/appointment/activity 등 업무 테이블의 "필드 단위" 권한 차이
-- (예: CALLER는 담당자·상태·메모만 수정 가능, business_no 등 원본정보는 수정 불가)는
-- Postgres RLS의 컬럼 단위 정책만으로 표현하기 어려워 API 레이어(Zod 스키마 + 서버 검증)에서
-- 강제한다. RLS는 "다른 워크스페이스 데이터 접근 차단"이라는 핵심 보안경계를 담당한다.

-- ===================================================================
-- 헬퍼 함수 (SECURITY DEFINER: workspace_members RLS와 순환참조 방지)
-- ===================================================================

create function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = auth.uid()
  );
$$;

create function public.has_workspace_role(p_workspace_id uuid, p_roles public.user_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = auth.uid()
      and wm.role = any(p_roles)
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
revoke all on function public.has_workspace_role(uuid, public.user_role[]) from public;
grant execute on function public.has_workspace_role(uuid, public.user_role[]) to authenticated;

-- ===================================================================
-- workspaces
-- ===================================================================

alter table public.workspaces enable row level security;

create policy workspaces_select on public.workspaces
  for select to authenticated
  using (public.is_workspace_member(id));

-- 신규 워크스페이스 생성은 create_workspace_and_join_as_admin() RPC(SECURITY DEFINER)로만
-- 수행한다. 클라이언트의 직접 INSERT는 막는다(정책 없음 = 기본 거부).

create policy workspaces_update on public.workspaces
  for update to authenticated
  using (public.has_workspace_role(id, array['ADMIN']::public.user_role[]))
  with check (public.has_workspace_role(id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- profiles
-- ===================================================================

alter table public.profiles enable row level security;

-- 같은 워크스페이스 멤버끼리는 담당자 배정 등을 위해 서로의 프로필을 볼 수 있어야 한다.
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.workspace_members mine
      join public.workspace_members theirs on theirs.workspace_id = mine.workspace_id
      where mine.user_id = auth.uid()
        and theirs.user_id = profiles.id
    )
  );

-- 본인 프로필만 직접 수정 가능(표시명·연락처). is_active 등 관리 항목은 서버(service role)에서 처리한다.
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ===================================================================
-- workspace_members
-- ===================================================================

alter table public.workspace_members enable row level security;

create policy workspace_members_select on public.workspace_members
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy workspace_members_insert on public.workspace_members
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

create policy workspace_members_update on public.workspace_members
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]))
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

create policy workspace_members_delete on public.workspace_members
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- recommendation_rules
-- ===================================================================

alter table public.recommendation_rules enable row level security;

-- workspace_id가 null인 행은 시스템 기본규칙으로 모든 로그인 사용자가 읽을 수 있다.
create policy recommendation_rules_select on public.recommendation_rules
  for select to authenticated
  using (
    workspace_id is null
    or public.is_workspace_member(workspace_id)
  );

create policy recommendation_rules_insert on public.recommendation_rules
  for insert to authenticated
  with check (
    workspace_id is not null
    and public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  );

create policy recommendation_rules_update on public.recommendation_rules
  for update to authenticated
  using (
    workspace_id is not null
    and public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  )
  with check (
    workspace_id is not null
    and public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  );

create policy recommendation_rules_delete on public.recommendation_rules
  for delete to authenticated
  using (
    workspace_id is not null
    and public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  );

-- ===================================================================
-- import_runs (ADMIN만 업로드 실행)
-- ===================================================================

alter table public.import_runs enable row level security;

create policy import_runs_select on public.import_runs
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy import_runs_insert on public.import_runs
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

create policy import_runs_update on public.import_runs
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]))
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- businesses
-- ===================================================================

alter table public.businesses enable row level security;

create policy businesses_select on public.businesses
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy businesses_insert on public.businesses
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

create policy businesses_update on public.businesses
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy businesses_delete on public.businesses
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- activities
-- ===================================================================

alter table public.activities enable row level security;

create policy activities_select on public.activities
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy activities_insert on public.activities
  for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id)
    and actor_id = auth.uid()
  );

-- 소프트삭제(is_deleted)와 오탈자 정정은 작성자 본인 또는 ADMIN만 가능하다.
create policy activities_update on public.activities
  for update to authenticated
  using (
    actor_id = auth.uid()
    or public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  )
  with check (
    actor_id = auth.uid()
    or public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  );

-- ===================================================================
-- appointments
-- ===================================================================

alter table public.appointments enable row level security;

create policy appointments_select on public.appointments
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy appointments_insert on public.appointments
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id));

create policy appointments_update on public.appointments
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy appointments_delete on public.appointments
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- saved_region_presets
-- ===================================================================

alter table public.saved_region_presets enable row level security;

create policy saved_region_presets_select on public.saved_region_presets
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy saved_region_presets_insert on public.saved_region_presets
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id));

create policy saved_region_presets_update on public.saved_region_presets
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy saved_region_presets_delete on public.saved_region_presets
  for delete to authenticated
  using (public.is_workspace_member(workspace_id));

-- ===================================================================
-- sync_mutations
-- ===================================================================

alter table public.sync_mutations enable row level security;

create policy sync_mutations_select on public.sync_mutations
  for select to authenticated
  using (user_id = auth.uid() and public.is_workspace_member(workspace_id));

create policy sync_mutations_insert on public.sync_mutations
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_workspace_member(workspace_id));


-- ---------------------------------------------------------------------
-- 20260826040000_grants.sql
-- ---------------------------------------------------------------------

-- 최근 Supabase CLI 기본값은 신규 테이블을 anon/authenticated/service_role에 자동 노출하지 않는다
-- (supabase/config.toml의 auto_expose_new_tables 주석 참고). RLS 정책은 "허용된 권한을 좁히는" 역할이지
-- 테이블 단위 GRANT 자체를 대신하지 않으므로, RLS만 걸어두면 모든 쿼리가
-- "permission denied for table ..."로 막힌다. 여기서 명시적으로 권한을 부여한다.
--
-- anon 역할에는 의도적으로 아무 권한도 주지 않는다(비로그인 접근 완전 차단, PRODUCT_SPEC.md 4.2).

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;

-- 이후 만들어질 테이블에도 동일한 기본 권한이 적용되도록 한다.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;


-- ---------------------------------------------------------------------
-- 20260826050000_business_road_address_flag.sql
-- ---------------------------------------------------------------------

-- 추천엔진 주소 품질 점수(PRODUCT_SPEC.md 8.4 "도로명주소 5점")를 계산하려면
-- 최종 저장된 주소가 도로명주소에서 왔는지 지번주소 fallback인지 알아야 한다.
alter table public.businesses
  add column is_road_address boolean not null default true;

comment on column public.businesses.is_road_address is
  '주소가 도로명주소(우선)에서 왔으면 true, 지번주소 fallback이면 false. 추천점수 주소 품질 계산에 쓴다.';


-- ---------------------------------------------------------------------
-- 20260826060000_seed_recommendation_rules.sql
-- ---------------------------------------------------------------------

-- 추천엔진 기본 규칙 seed (PRODUCT_SPEC.md 8.2, 8.3).
-- 8.7: "초기 기본규칙은 seed migration으로 넣는다" — seed.sql(로컬 전용)이 아니라 마이그레이션으로
-- 넣어야 운영 환경에도 동일하게 적용된다. workspace_id가 NULL인 행은 모든 워크스페이스가 공유하는
-- 시스템 기본값이다(recommendation_rules_select 정책 참고).

-- ===================================================================
-- 제외 규칙 (8.2) — priority 0
-- ===================================================================

insert into public.recommendation_rules (rule_type, category, keyword, score_value, priority, is_active, version)
select 'EXCLUDE', '음식·주점', keyword, 0, 0, true, 1
from unnest(array[
  '일반음식점', '휴게음식점', '한식', '중식', '일식', '양식',
  '식당', '분식', '뷔페', '카페', '커피', '제과', '제빵',
  '주점', '호프', '유흥', '단란', '치킨', '피자', '배달', '푸드',
  '단체급식', '식육', '축산', '수산'
]) as keyword;

insert into public.recommendation_rules (rule_type, category, keyword, score_value, priority, is_active, version)
select 'EXCLUDE', '전환가능성낮음', keyword, 0, 0, true, 1
from unnest(array[
  '제조공장', '도매전용', '창고', '물류센터', '건설현장',
  '농축산', '온라인전용', '통신판매', '본사', '지사',
  '폐업', '휴업', '영업정지'
]) as keyword;

-- ===================================================================
-- 추천 규칙 (8.3) — priority 1, score_value는 업종 기본점수(최대 40)
-- ===================================================================

insert into public.recommendation_rules (rule_type, category, keyword, score_value, priority, is_active, version)
select 'INCLUDE', '의료', keyword, 40, 1, true, 1
from unnest(array['병원', '의원', '치과', '한의원', '안과', '피부과', '소아과', '산부인과']) as keyword;

insert into public.recommendation_rules (rule_type, category, keyword, score_value, priority, is_active, version)
values ('INCLUDE', '약국', '약국', 38, 1, true, 1);

insert into public.recommendation_rules (rule_type, category, keyword, score_value, priority, is_active, version)
select 'INCLUDE', '교육', keyword, 36, 1, true, 1
from unnest(array['학원', '교습소', '공부방', '독서실', '영어', '수학', '미술', '음악', '태권도']) as keyword;

insert into public.recommendation_rules (rule_type, category, keyword, score_value, priority, is_active, version)
select 'INCLUDE', '운동', keyword, 34, 1, true, 1
from unnest(array['필라테스', '요가', '헬스', '골프', '체육관', '피트니스']) as keyword;

insert into public.recommendation_rules (rule_type, category, keyword, score_value, priority, is_active, version)
select 'INCLUDE', '뷰티', keyword, 32, 1, true, 1
from unnest(array['미용', '헤어', '네일', '피부관리', '에스테틱', '두피', '왁싱']) as keyword;

insert into public.recommendation_rules (rule_type, category, keyword, score_value, priority, is_active, version)
select 'INCLUDE', '주거생활', keyword, 31, 1, true, 1
from unnest(array['이사', '인테리어', '청소', '세탁', '방역', '정수기', '보일러', '에어컨', '입주', '줄눈']) as keyword;

insert into public.recommendation_rules (rule_type, category, keyword, score_value, priority, is_active, version)
select 'INCLUDE', '전문서비스', keyword, 27, 1, true, 1
from unnest(array['법무사', '세무사', '노무사', '행정사', '보험', '공인중개사', '부동산']) as keyword;

insert into public.recommendation_rules (rule_type, category, keyword, score_value, priority, is_active, version)
select 'INCLUDE', '생활서비스', keyword, 25, 1, true, 1
from unnest(array['안경', '보청기', '사진관', '스튜디오', '산후조리', '반려동물', '동물병원']) as keyword;


-- ---------------------------------------------------------------------
-- 20260826070000_realtime_publication.sql
-- ---------------------------------------------------------------------

-- PRODUCT_SPEC.md 15.1: PC 상태변경이 모바일에 실시간 반영되려면 구독 대상 테이블이
-- supabase_realtime publication에 있어야 한다(기본적으로 아무 테이블도 포함되지 않는다).
alter publication supabase_realtime add table public.businesses;
alter publication supabase_realtime add table public.activities;
alter publication supabase_realtime add table public.appointments;


-- ---------------------------------------------------------------------
-- 20260826080000_geocode_cache.sql
-- ---------------------------------------------------------------------

-- PRODUCT_SPEC.md 12.1: 같은 정규화 주소는 geocode_cache에서 재사용해 Kakao API 호출을 줄인다.
-- 주소 -> 좌표 캐시는 워크스페이스 업무데이터가 아니라 순수 기술 캐시라 workspace_id를 두지 않는다
-- (CLAUDE.md의 "모든 업무 테이블에 workspace_id" 원칙은 리드/활동 등 업무 데이터 대상이다).
-- 서버(geocode 서비스 role)만 다루고 클라이언트에는 절대 직접 노출하지 않는다. RLS를 켜두고
-- authenticated/anon용 정책을 하나도 만들지 않는다 — 20260826040000_grants.sql의
-- alter default privileges 때문에 이 테이블도 authenticated에 테이블권한(GRANT) 자체는
-- 자동으로 붙지만, 정책이 없으면 RLS가 모든 행을 기본거부하므로 실질적으로 막힌다
-- (SELECT는 0행, INSERT/UPDATE는 "row-level security policy" 에러로 확인함).
-- service_role은 Postgres 역할 속성상 RLS를 완전히 우회하므로 그대로 접근 가능하다.

create table public.geocode_cache (
  address_normalized text primary key,
  latitude numeric,
  longitude numeric,
  status public.geocode_status not null default 'PENDING',
  provider_response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.geocode_cache enable row level security;

comment on table public.geocode_cache is
  'PRODUCT_SPEC.md 12.1 주소->좌표 캐시. service_role 서버 코드에서만 사용, 클라이언트 미노출.';


-- ---------------------------------------------------------------------
-- 20260827010000_v2_public_data_sources.sql
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 20260827020000_v2_public_data_rls.sql
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 20260827030000_v2_recommendation_grade.sql
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 20260827040000_administrative_regions.sql
-- ---------------------------------------------------------------------

-- v2.1 §16.1.1 administrative_regions
-- docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §11.1.2, §16.1.1, §30.4
--
-- §30.4: "행정구역명은 문자열만으로 쿼리하지 말고 공식 행정구역 코드 매핑을 통해 정규화한다."
-- §11.1.2: 구·군 목록은 "하드코딩된 임의 목록이 아니라 administrative_regions의 현재 활성 구·군"을 쓴다.
--
-- 시드는 HIRA 코드표(전국 259개 시군구 실측 수집)에서 생성했다. 이름은 splitSigungu를 거쳐
-- businesses.province/city/district와 같은 형태로 맞춰져 있다. 맞지 않으면 지역 필터가 어긋난다.

create type public.region_level as enum ('COUNTRY', 'METRO', 'DISTRICT', 'TOWN');

create type public.region_group as enum (
  'BUCHEON', 'INCHEON', 'SEOUL', 'GYEONGGI', 'BUSAN', 'DAEGU', 'OTHER'
);

create table public.administrative_regions (
  code text primary key,
  parent_code text references public.administrative_regions (code),
  level public.region_level not null,

  name_ko text not null,
  full_name_ko text not null,
  short_label text not null,

  -- §11.1.1: 부천·인천·서울을 각각 독립된 1차 선택값으로 취급한다.
  region_group public.region_group not null default 'OTHER',

  active boolean not null default true,
  valid_from date,
  valid_to date,

  -- 개편 전 명칭과 소스별 표기를 함께 보관한다. 과거 업체 주소가 깨지지 않게 하는 장치다.
  aliases_json jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index administrative_regions_parent_idx on public.administrative_regions (parent_code, sort_order);
create index administrative_regions_group_idx on public.administrative_regions (region_group, level, sort_order);
create index administrative_regions_name_idx on public.administrative_regions (name_ko);
create index administrative_regions_aliases_idx on public.administrative_regions using gin (aliases_json);

comment on column public.administrative_regions.aliases_json is
  '개편 전 명칭·소스별 표기. 예: 인천 서해구의 alias에 개편 전 "서구"를 둬서 과거 QDB 데이터가 매칭된다.';

create trigger administrative_regions_set_updated_at
  before update on public.administrative_regions
  for each row execute function public.set_updated_at();

-- 전역 참조 테이블이라 workspace에 종속되지 않는다. 읽기는 전체 허용, 쓰기는 서버 전용.
alter table public.administrative_regions enable row level security;

create policy administrative_regions_select on public.administrative_regions
  for select to authenticated
  using (true);

insert into public.administrative_regions
  (code, parent_code, level, name_ko, full_name_ko, short_label, region_group, aliases_json, sort_order)
values
  ('KR-110000', null, 'METRO', '서울', '서울', '서울', 'SEOUL', '[]'::jsonb, 0),
  ('KR-210000', null, 'METRO', '부산', '부산', '부산', 'BUSAN', '[]'::jsonb, 1),
  ('KR-220000', null, 'METRO', '인천', '인천', '인천', 'INCHEON', '[]'::jsonb, 2),
  ('KR-230000', null, 'METRO', '대구', '대구', '대구', 'DAEGU', '[]'::jsonb, 3),
  ('KR-240000', null, 'METRO', '광주', '광주', '광주', 'OTHER', '[]'::jsonb, 4),
  ('KR-250000', null, 'METRO', '대전', '대전', '대전', 'OTHER', '[]'::jsonb, 5),
  ('KR-260000', null, 'METRO', '울산', '울산', '울산', 'OTHER', '[]'::jsonb, 6),
  ('KR-310000', null, 'METRO', '경기', '경기', '경기', 'GYEONGGI', '[]'::jsonb, 7),
  ('KR-320000', null, 'METRO', '강원', '강원', '강원', 'OTHER', '[]'::jsonb, 8),
  ('KR-330000', null, 'METRO', '충북', '충북', '충북', 'OTHER', '[]'::jsonb, 9),
  ('KR-340000', null, 'METRO', '충남', '충남', '충남', 'OTHER', '[]'::jsonb, 10),
  ('KR-350000', null, 'METRO', '전북', '전북', '전북', 'OTHER', '[]'::jsonb, 11),
  ('KR-360000', null, 'METRO', '전남광주', '전남광주', '전남광주', 'OTHER', '[]'::jsonb, 12),
  ('KR-370000', null, 'METRO', '경북', '경북', '경북', 'OTHER', '[]'::jsonb, 13),
  ('KR-380000', null, 'METRO', '경남', '경남', '경남', 'OTHER', '[]'::jsonb, 14),
  ('KR-390000', null, 'METRO', '제주', '제주', '제주', 'OTHER', '[]'::jsonb, 15),
  ('KR-410000', null, 'METRO', '세종시', '세종시', '세종시', 'OTHER', '[]'::jsonb, 16),
  ('KR-110000-강남구', 'KR-110000', 'DISTRICT', '강남구', '서울 강남구', '강남구', 'SEOUL', '[]'::jsonb, 0),
  ('KR-110000-강동구', 'KR-110000', 'DISTRICT', '강동구', '서울 강동구', '강동구', 'SEOUL', '[]'::jsonb, 1),
  ('KR-110000-강서구', 'KR-110000', 'DISTRICT', '강서구', '서울 강서구', '강서구', 'SEOUL', '[]'::jsonb, 2),
  ('KR-110000-관악구', 'KR-110000', 'DISTRICT', '관악구', '서울 관악구', '관악구', 'SEOUL', '[]'::jsonb, 3),
  ('KR-110000-구로구', 'KR-110000', 'DISTRICT', '구로구', '서울 구로구', '구로구', 'SEOUL', '[]'::jsonb, 4),
  ('KR-110000-도봉구', 'KR-110000', 'DISTRICT', '도봉구', '서울 도봉구', '도봉구', 'SEOUL', '[]'::jsonb, 5),
  ('KR-110000-동대문구', 'KR-110000', 'DISTRICT', '동대문구', '서울 동대문구', '동대문구', 'SEOUL', '[]'::jsonb, 6),
  ('KR-110000-동작구', 'KR-110000', 'DISTRICT', '동작구', '서울 동작구', '동작구', 'SEOUL', '[]'::jsonb, 7),
  ('KR-110000-마포구', 'KR-110000', 'DISTRICT', '마포구', '서울 마포구', '마포구', 'SEOUL', '[]'::jsonb, 8),
  ('KR-110000-서대문구', 'KR-110000', 'DISTRICT', '서대문구', '서울 서대문구', '서대문구', 'SEOUL', '[]'::jsonb, 9),
  ('KR-110000-성동구', 'KR-110000', 'DISTRICT', '성동구', '서울 성동구', '성동구', 'SEOUL', '[]'::jsonb, 10),
  ('KR-110000-성북구', 'KR-110000', 'DISTRICT', '성북구', '서울 성북구', '성북구', 'SEOUL', '[]'::jsonb, 11),
  ('KR-110000-영등포구', 'KR-110000', 'DISTRICT', '영등포구', '서울 영등포구', '영등포구', 'SEOUL', '[]'::jsonb, 12),
  ('KR-110000-용산구', 'KR-110000', 'DISTRICT', '용산구', '서울 용산구', '용산구', 'SEOUL', '[]'::jsonb, 13),
  ('KR-110000-은평구', 'KR-110000', 'DISTRICT', '은평구', '서울 은평구', '은평구', 'SEOUL', '[]'::jsonb, 14),
  ('KR-110000-종로구', 'KR-110000', 'DISTRICT', '종로구', '서울 종로구', '종로구', 'SEOUL', '[]'::jsonb, 15),
  ('KR-110000-중구', 'KR-110000', 'DISTRICT', '중구', '서울 중구', '중구', 'SEOUL', '[]'::jsonb, 16),
  ('KR-110000-송파구', 'KR-110000', 'DISTRICT', '송파구', '서울 송파구', '송파구', 'SEOUL', '[]'::jsonb, 17),
  ('KR-110000-중랑구', 'KR-110000', 'DISTRICT', '중랑구', '서울 중랑구', '중랑구', 'SEOUL', '[]'::jsonb, 18),
  ('KR-110000-양천구', 'KR-110000', 'DISTRICT', '양천구', '서울 양천구', '양천구', 'SEOUL', '[]'::jsonb, 19),
  ('KR-110000-서초구', 'KR-110000', 'DISTRICT', '서초구', '서울 서초구', '서초구', 'SEOUL', '[]'::jsonb, 20),
  ('KR-110000-노원구', 'KR-110000', 'DISTRICT', '노원구', '서울 노원구', '노원구', 'SEOUL', '[]'::jsonb, 21),
  ('KR-110000-광진구', 'KR-110000', 'DISTRICT', '광진구', '서울 광진구', '광진구', 'SEOUL', '[]'::jsonb, 22),
  ('KR-110000-강북구', 'KR-110000', 'DISTRICT', '강북구', '서울 강북구', '강북구', 'SEOUL', '[]'::jsonb, 23),
  ('KR-110000-금천구', 'KR-110000', 'DISTRICT', '금천구', '서울 금천구', '금천구', 'SEOUL', '[]'::jsonb, 24),
  ('KR-210000-남구', 'KR-210000', 'DISTRICT', '남구', '부산 남구', '남구', 'BUSAN', '[]'::jsonb, 25),
  ('KR-210000-동구', 'KR-210000', 'DISTRICT', '동구', '부산 동구', '동구', 'BUSAN', '[]'::jsonb, 26),
  ('KR-210000-동래구', 'KR-210000', 'DISTRICT', '동래구', '부산 동래구', '동래구', 'BUSAN', '[]'::jsonb, 27),
  ('KR-210000-진구', 'KR-210000', 'DISTRICT', '진구', '부산 진구', '진구', 'BUSAN', '[]'::jsonb, 28),
  ('KR-210000-북구', 'KR-210000', 'DISTRICT', '북구', '부산 북구', '북구', 'BUSAN', '[]'::jsonb, 29),
  ('KR-210000-서구', 'KR-210000', 'DISTRICT', '서구', '부산 서구', '서구', 'BUSAN', '[]'::jsonb, 30),
  ('KR-210000-영도구', 'KR-210000', 'DISTRICT', '영도구', '부산 영도구', '영도구', 'BUSAN', '[]'::jsonb, 31),
  ('KR-210000-중구', 'KR-210000', 'DISTRICT', '중구', '부산 중구', '중구', 'BUSAN', '[]'::jsonb, 32),
  ('KR-210000-해운대구', 'KR-210000', 'DISTRICT', '해운대구', '부산 해운대구', '해운대구', 'BUSAN', '[]'::jsonb, 33),
  ('KR-210000-사하구', 'KR-210000', 'DISTRICT', '사하구', '부산 사하구', '사하구', 'BUSAN', '[]'::jsonb, 34),
  ('KR-210000-금정구', 'KR-210000', 'DISTRICT', '금정구', '부산 금정구', '금정구', 'BUSAN', '[]'::jsonb, 35),
  ('KR-210000-강서구', 'KR-210000', 'DISTRICT', '강서구', '부산 강서구', '강서구', 'BUSAN', '[]'::jsonb, 36),
  ('KR-210000-연제구', 'KR-210000', 'DISTRICT', '연제구', '부산 연제구', '연제구', 'BUSAN', '[]'::jsonb, 37),
  ('KR-210000-수영구', 'KR-210000', 'DISTRICT', '수영구', '부산 수영구', '수영구', 'BUSAN', '[]'::jsonb, 38),
  ('KR-210000-사상구', 'KR-210000', 'DISTRICT', '사상구', '부산 사상구', '사상구', 'BUSAN', '[]'::jsonb, 39),
  ('KR-210000-기장군', 'KR-210000', 'DISTRICT', '기장군', '부산 기장군', '기장군', 'BUSAN', '[]'::jsonb, 40),
  ('KR-220000-미추홀구', 'KR-220000', 'DISTRICT', '미추홀구', '인천 미추홀구', '미추홀구', 'INCHEON', '[]'::jsonb, 41),
  ('KR-220000-부평구', 'KR-220000', 'DISTRICT', '부평구', '인천 부평구', '부평구', 'INCHEON', '[]'::jsonb, 42),
  ('KR-220000-남동구', 'KR-220000', 'DISTRICT', '남동구', '인천 남동구', '남동구', 'INCHEON', '[]'::jsonb, 43),
  ('KR-220000-연수구', 'KR-220000', 'DISTRICT', '연수구', '인천 연수구', '연수구', 'INCHEON', '[]'::jsonb, 44),
  ('KR-220000-계양구', 'KR-220000', 'DISTRICT', '계양구', '인천 계양구', '계양구', 'INCHEON', '[]'::jsonb, 45),
  ('KR-220000-영종구', 'KR-220000', 'DISTRICT', '영종구', '인천 영종구', '영종구', 'INCHEON', '[]'::jsonb, 46),
  ('KR-220000-제물포구', 'KR-220000', 'DISTRICT', '제물포구', '인천 제물포구', '제물포구', 'INCHEON', '[]'::jsonb, 47),
  ('KR-220000-서해구', 'KR-220000', 'DISTRICT', '서해구', '인천 서해구', '서해구', 'INCHEON', '[]'::jsonb, 48),
  ('KR-220000-검단구', 'KR-220000', 'DISTRICT', '검단구', '인천 검단구', '검단구', 'INCHEON', '[]'::jsonb, 49),
  ('KR-220000-강화군', 'KR-220000', 'DISTRICT', '강화군', '인천 강화군', '강화군', 'INCHEON', '[]'::jsonb, 50),
  ('KR-220000-옹진군', 'KR-220000', 'DISTRICT', '옹진군', '인천 옹진군', '옹진군', 'INCHEON', '[]'::jsonb, 51),
  ('KR-230000-남구', 'KR-230000', 'DISTRICT', '남구', '대구 남구', '남구', 'DAEGU', '[]'::jsonb, 52),
  ('KR-230000-동구', 'KR-230000', 'DISTRICT', '동구', '대구 동구', '동구', 'DAEGU', '[]'::jsonb, 53),
  ('KR-230000-북구', 'KR-230000', 'DISTRICT', '북구', '대구 북구', '북구', 'DAEGU', '[]'::jsonb, 54),
  ('KR-230000-서구', 'KR-230000', 'DISTRICT', '서구', '대구 서구', '서구', 'DAEGU', '[]'::jsonb, 55),
  ('KR-230000-수성구', 'KR-230000', 'DISTRICT', '수성구', '대구 수성구', '수성구', 'DAEGU', '[]'::jsonb, 56),
  ('KR-230000-중구', 'KR-230000', 'DISTRICT', '중구', '대구 중구', '중구', 'DAEGU', '[]'::jsonb, 57),
  ('KR-230000-달서구', 'KR-230000', 'DISTRICT', '달서구', '대구 달서구', '달서구', 'DAEGU', '[]'::jsonb, 58),
  ('KR-230000-달성군', 'KR-230000', 'DISTRICT', '달성군', '대구 달성군', '달성군', 'DAEGU', '[]'::jsonb, 59),
  ('KR-230000-군위군', 'KR-230000', 'DISTRICT', '군위군', '대구 군위군', '군위군', 'DAEGU', '[]'::jsonb, 60),
  ('KR-240000-동구', 'KR-240000', 'DISTRICT', '동구', '광주 동구', '동구', 'OTHER', '[]'::jsonb, 61),
  ('KR-240000-북구', 'KR-240000', 'DISTRICT', '북구', '광주 북구', '북구', 'OTHER', '[]'::jsonb, 62),
  ('KR-250000-유성구', 'KR-250000', 'DISTRICT', '유성구', '대전 유성구', '유성구', 'OTHER', '[]'::jsonb, 63),
  ('KR-250000-대덕구', 'KR-250000', 'DISTRICT', '대덕구', '대전 대덕구', '대덕구', 'OTHER', '[]'::jsonb, 64),
  ('KR-250000-서구', 'KR-250000', 'DISTRICT', '서구', '대전 서구', '서구', 'OTHER', '[]'::jsonb, 65),
  ('KR-250000-동구', 'KR-250000', 'DISTRICT', '동구', '대전 동구', '동구', 'OTHER', '[]'::jsonb, 66),
  ('KR-250000-중구', 'KR-250000', 'DISTRICT', '중구', '대전 중구', '중구', 'OTHER', '[]'::jsonb, 67),
  ('KR-260000-남구', 'KR-260000', 'DISTRICT', '남구', '울산 남구', '남구', 'OTHER', '[]'::jsonb, 68),
  ('KR-260000-동구', 'KR-260000', 'DISTRICT', '동구', '울산 동구', '동구', 'OTHER', '[]'::jsonb, 69),
  ('KR-260000-중구', 'KR-260000', 'DISTRICT', '중구', '울산 중구', '중구', 'OTHER', '[]'::jsonb, 70),
  ('KR-260000-북구', 'KR-260000', 'DISTRICT', '북구', '울산 북구', '북구', 'OTHER', '[]'::jsonb, 71),
  ('KR-260000-울주군', 'KR-260000', 'DISTRICT', '울주군', '울산 울주군', '울주군', 'OTHER', '[]'::jsonb, 72),
  ('KR-310000-가평군', 'KR-310000', 'DISTRICT', '가평군', '경기 가평군', '가평군', 'GYEONGGI', '[]'::jsonb, 73),
  ('KR-310000-양평군', 'KR-310000', 'DISTRICT', '양평군', '경기 양평군', '양평군', 'GYEONGGI', '[]'::jsonb, 74),
  ('KR-310000-연천군', 'KR-310000', 'DISTRICT', '연천군', '경기 연천군', '연천군', 'GYEONGGI', '[]'::jsonb, 75),
  ('KR-310000-광명시', 'KR-310000', 'DISTRICT', '광명시', '경기 광명시', '광명시', 'GYEONGGI', '[]'::jsonb, 76),
  ('KR-310000-동두천시', 'KR-310000', 'DISTRICT', '동두천시', '경기 동두천시', '동두천시', 'GYEONGGI', '[]'::jsonb, 77),
  ('KR-310000-부천시', 'KR-310000', 'DISTRICT', '부천시', '경기 부천시', '부천시', 'BUCHEON', '[]'::jsonb, 78),
  ('KR-310301', 'KR-310000-부천시', 'TOWN', '소사구', '경기 부천시 소사구', '소사구', 'BUCHEON', '["부천소사구"]'::jsonb, 79),
  ('KR-310302', 'KR-310000-부천시', 'TOWN', '오정구', '경기 부천시 오정구', '오정구', 'BUCHEON', '["부천오정구"]'::jsonb, 80),
  ('KR-310303', 'KR-310000-부천시', 'TOWN', '원미구', '경기 부천시 원미구', '원미구', 'BUCHEON', '["부천원미구"]'::jsonb, 81),
  ('KR-310000-성남시', 'KR-310000', 'DISTRICT', '성남시', '경기 성남시', '성남시', 'GYEONGGI', '[]'::jsonb, 82),
  ('KR-310401', 'KR-310000-성남시', 'TOWN', '수정구', '경기 성남시 수정구', '수정구', 'GYEONGGI', '["성남수정구"]'::jsonb, 83),
  ('KR-310402', 'KR-310000-성남시', 'TOWN', '중원구', '경기 성남시 중원구', '중원구', 'GYEONGGI', '["성남중원구"]'::jsonb, 84),
  ('KR-310403', 'KR-310000-성남시', 'TOWN', '분당구', '경기 성남시 분당구', '분당구', 'GYEONGGI', '["성남분당구"]'::jsonb, 85),
  ('KR-310000-수원시', 'KR-310000', 'DISTRICT', '수원시', '경기 수원시', '수원시', 'GYEONGGI', '[]'::jsonb, 86),
  ('KR-310601', 'KR-310000-수원시', 'TOWN', '권선구', '경기 수원시 권선구', '권선구', 'GYEONGGI', '["수원권선구"]'::jsonb, 87),
  ('KR-310602', 'KR-310000-수원시', 'TOWN', '장안구', '경기 수원시 장안구', '장안구', 'GYEONGGI', '["수원장안구"]'::jsonb, 88),
  ('KR-310603', 'KR-310000-수원시', 'TOWN', '팔달구', '경기 수원시 팔달구', '팔달구', 'GYEONGGI', '["수원팔달구"]'::jsonb, 89),
  ('KR-310604', 'KR-310000-수원시', 'TOWN', '영통구', '경기 수원시 영통구', '영통구', 'GYEONGGI', '["수원영통구"]'::jsonb, 90),
  ('KR-310000-안양시', 'KR-310000', 'DISTRICT', '안양시', '경기 안양시', '안양시', 'GYEONGGI', '[]'::jsonb, 91),
  ('KR-310701', 'KR-310000-안양시', 'TOWN', '만안구', '경기 안양시 만안구', '만안구', 'GYEONGGI', '["안양만안구"]'::jsonb, 92),
  ('KR-310702', 'KR-310000-안양시', 'TOWN', '동안구', '경기 안양시 동안구', '동안구', 'GYEONGGI', '["안양동안구"]'::jsonb, 93),
  ('KR-310000-의정부시', 'KR-310000', 'DISTRICT', '의정부시', '경기 의정부시', '의정부시', 'GYEONGGI', '[]'::jsonb, 94),
  ('KR-310000-과천시', 'KR-310000', 'DISTRICT', '과천시', '경기 과천시', '과천시', 'GYEONGGI', '[]'::jsonb, 95),
  ('KR-310000-구리시', 'KR-310000', 'DISTRICT', '구리시', '경기 구리시', '구리시', 'GYEONGGI', '[]'::jsonb, 96),
  ('KR-310000-안산시', 'KR-310000', 'DISTRICT', '안산시', '경기 안산시', '안산시', 'GYEONGGI', '[]'::jsonb, 97),
  ('KR-311101', 'KR-310000-안산시', 'TOWN', '단원구', '경기 안산시 단원구', '단원구', 'GYEONGGI', '["안산단원구"]'::jsonb, 98),
  ('KR-311102', 'KR-310000-안산시', 'TOWN', '상록구', '경기 안산시 상록구', '상록구', 'GYEONGGI', '["안산상록구"]'::jsonb, 99),
  ('KR-310000-평택시', 'KR-310000', 'DISTRICT', '평택시', '경기 평택시', '평택시', 'GYEONGGI', '[]'::jsonb, 100),
  ('KR-310000-하남시', 'KR-310000', 'DISTRICT', '하남시', '경기 하남시', '하남시', 'GYEONGGI', '[]'::jsonb, 101),
  ('KR-310000-군포시', 'KR-310000', 'DISTRICT', '군포시', '경기 군포시', '군포시', 'GYEONGGI', '[]'::jsonb, 102),
  ('KR-310000-남양주시', 'KR-310000', 'DISTRICT', '남양주시', '경기 남양주시', '남양주시', 'GYEONGGI', '[]'::jsonb, 103),
  ('KR-310000-의왕시', 'KR-310000', 'DISTRICT', '의왕시', '경기 의왕시', '의왕시', 'GYEONGGI', '[]'::jsonb, 104),
  ('KR-310000-시흥시', 'KR-310000', 'DISTRICT', '시흥시', '경기 시흥시', '시흥시', 'GYEONGGI', '[]'::jsonb, 105),
  ('KR-310000-오산시', 'KR-310000', 'DISTRICT', '오산시', '경기 오산시', '오산시', 'GYEONGGI', '[]'::jsonb, 106),
  ('KR-310000-고양시', 'KR-310000', 'DISTRICT', '고양시', '경기 고양시', '고양시', 'GYEONGGI', '[]'::jsonb, 107),
  ('KR-311901', 'KR-310000-고양시', 'TOWN', '덕양구', '경기 고양시 덕양구', '덕양구', 'GYEONGGI', '["고양덕양구"]'::jsonb, 108),
  ('KR-311902', 'KR-310000-고양시', 'TOWN', '일산서구', '경기 고양시 일산서구', '일산서구', 'GYEONGGI', '["고양일산서구"]'::jsonb, 109),
  ('KR-311903', 'KR-310000-고양시', 'TOWN', '일산동구', '경기 고양시 일산동구', '일산동구', 'GYEONGGI', '["고양일산동구"]'::jsonb, 110),
  ('KR-310000-용인시', 'KR-310000', 'DISTRICT', '용인시', '경기 용인시', '용인시', 'GYEONGGI', '[]'::jsonb, 111),
  ('KR-312001', 'KR-310000-용인시', 'TOWN', '기흥구', '경기 용인시 기흥구', '기흥구', 'GYEONGGI', '["용인기흥구"]'::jsonb, 112),
  ('KR-312002', 'KR-310000-용인시', 'TOWN', '수지구', '경기 용인시 수지구', '수지구', 'GYEONGGI', '["용인수지구"]'::jsonb, 113),
  ('KR-312003', 'KR-310000-용인시', 'TOWN', '처인구', '경기 용인시 처인구', '처인구', 'GYEONGGI', '["용인처인구"]'::jsonb, 114),
  ('KR-310000-이천시', 'KR-310000', 'DISTRICT', '이천시', '경기 이천시', '이천시', 'GYEONGGI', '[]'::jsonb, 115),
  ('KR-310000-파주시', 'KR-310000', 'DISTRICT', '파주시', '경기 파주시', '파주시', 'GYEONGGI', '[]'::jsonb, 116),
  ('KR-310000-김포시', 'KR-310000', 'DISTRICT', '김포시', '경기 김포시', '김포시', 'GYEONGGI', '[]'::jsonb, 117),
  ('KR-310000-안성시', 'KR-310000', 'DISTRICT', '안성시', '경기 안성시', '안성시', 'GYEONGGI', '[]'::jsonb, 118),
  ('KR-310000-화성시', 'KR-310000', 'DISTRICT', '화성시', '경기 화성시', '화성시', 'GYEONGGI', '[]'::jsonb, 119),
  ('KR-312501', 'KR-310000-화성시', 'TOWN', '만세구', '경기 화성시 만세구', '만세구', 'GYEONGGI', '["화성만세구"]'::jsonb, 120),
  ('KR-312502', 'KR-310000-화성시', 'TOWN', '효행구', '경기 화성시 효행구', '효행구', 'GYEONGGI', '["화성효행구"]'::jsonb, 121),
  ('KR-312503', 'KR-310000-화성시', 'TOWN', '병점구', '경기 화성시 병점구', '병점구', 'GYEONGGI', '["화성병점구"]'::jsonb, 122),
  ('KR-312504', 'KR-310000-화성시', 'TOWN', '동탄구', '경기 화성시 동탄구', '동탄구', 'GYEONGGI', '["화성동탄구"]'::jsonb, 123),
  ('KR-310000-광주시', 'KR-310000', 'DISTRICT', '광주시', '경기 광주시', '광주시', 'GYEONGGI', '[]'::jsonb, 124),
  ('KR-310000-양주시', 'KR-310000', 'DISTRICT', '양주시', '경기 양주시', '양주시', 'GYEONGGI', '[]'::jsonb, 125),
  ('KR-310000-포천시', 'KR-310000', 'DISTRICT', '포천시', '경기 포천시', '포천시', 'GYEONGGI', '[]'::jsonb, 126),
  ('KR-310000-여주시', 'KR-310000', 'DISTRICT', '여주시', '경기 여주시', '여주시', 'GYEONGGI', '[]'::jsonb, 127),
  ('KR-320000-고성군', 'KR-320000', 'DISTRICT', '고성군', '강원 고성군', '고성군', 'OTHER', '[]'::jsonb, 128),
  ('KR-320000-양구군', 'KR-320000', 'DISTRICT', '양구군', '강원 양구군', '양구군', 'OTHER', '[]'::jsonb, 129),
  ('KR-320000-양양군', 'KR-320000', 'DISTRICT', '양양군', '강원 양양군', '양양군', 'OTHER', '[]'::jsonb, 130),
  ('KR-320000-영월군', 'KR-320000', 'DISTRICT', '영월군', '강원 영월군', '영월군', 'OTHER', '[]'::jsonb, 131),
  ('KR-320000-인제군', 'KR-320000', 'DISTRICT', '인제군', '강원 인제군', '인제군', 'OTHER', '[]'::jsonb, 132),
  ('KR-320000-정선군', 'KR-320000', 'DISTRICT', '정선군', '강원 정선군', '정선군', 'OTHER', '[]'::jsonb, 133),
  ('KR-320000-철원군', 'KR-320000', 'DISTRICT', '철원군', '강원 철원군', '철원군', 'OTHER', '[]'::jsonb, 134),
  ('KR-320000-평창군', 'KR-320000', 'DISTRICT', '평창군', '강원 평창군', '평창군', 'OTHER', '[]'::jsonb, 135),
  ('KR-320000-홍천군', 'KR-320000', 'DISTRICT', '홍천군', '강원 홍천군', '홍천군', 'OTHER', '[]'::jsonb, 136),
  ('KR-320000-화천군', 'KR-320000', 'DISTRICT', '화천군', '강원 화천군', '화천군', 'OTHER', '[]'::jsonb, 137),
  ('KR-320000-횡성군', 'KR-320000', 'DISTRICT', '횡성군', '강원 횡성군', '횡성군', 'OTHER', '[]'::jsonb, 138),
  ('KR-320000-강릉시', 'KR-320000', 'DISTRICT', '강릉시', '강원 강릉시', '강릉시', 'OTHER', '[]'::jsonb, 139),
  ('KR-320000-동해시', 'KR-320000', 'DISTRICT', '동해시', '강원 동해시', '동해시', 'OTHER', '[]'::jsonb, 140),
  ('KR-320000-속초시', 'KR-320000', 'DISTRICT', '속초시', '강원 속초시', '속초시', 'OTHER', '[]'::jsonb, 141),
  ('KR-320000-원주시', 'KR-320000', 'DISTRICT', '원주시', '강원 원주시', '원주시', 'OTHER', '[]'::jsonb, 142),
  ('KR-320000-춘천시', 'KR-320000', 'DISTRICT', '춘천시', '강원 춘천시', '춘천시', 'OTHER', '[]'::jsonb, 143),
  ('KR-320000-태백시', 'KR-320000', 'DISTRICT', '태백시', '강원 태백시', '태백시', 'OTHER', '[]'::jsonb, 144),
  ('KR-320000-삼척시', 'KR-320000', 'DISTRICT', '삼척시', '강원 삼척시', '삼척시', 'OTHER', '[]'::jsonb, 145),
  ('KR-330000-괴산군', 'KR-330000', 'DISTRICT', '괴산군', '충북 괴산군', '괴산군', 'OTHER', '[]'::jsonb, 146),
  ('KR-330000-단양군', 'KR-330000', 'DISTRICT', '단양군', '충북 단양군', '단양군', 'OTHER', '[]'::jsonb, 147),
  ('KR-330000-보은군', 'KR-330000', 'DISTRICT', '보은군', '충북 보은군', '보은군', 'OTHER', '[]'::jsonb, 148),
  ('KR-330000-영동군', 'KR-330000', 'DISTRICT', '영동군', '충북 영동군', '영동군', 'OTHER', '[]'::jsonb, 149),
  ('KR-330000-옥천군', 'KR-330000', 'DISTRICT', '옥천군', '충북 옥천군', '옥천군', 'OTHER', '[]'::jsonb, 150),
  ('KR-330000-음성군', 'KR-330000', 'DISTRICT', '음성군', '충북 음성군', '음성군', 'OTHER', '[]'::jsonb, 151),
  ('KR-330000-진천군', 'KR-330000', 'DISTRICT', '진천군', '충북 진천군', '진천군', 'OTHER', '[]'::jsonb, 152),
  ('KR-330000-증평군', 'KR-330000', 'DISTRICT', '증평군', '충북 증평군', '증평군', 'OTHER', '[]'::jsonb, 153),
  ('KR-330000-청주시', 'KR-330000', 'DISTRICT', '청주시', '충북 청주시', '청주시', 'OTHER', '[]'::jsonb, 154),
  ('KR-330101', 'KR-330000-청주시', 'TOWN', '상당구', '충북 청주시 상당구', '상당구', 'OTHER', '["청주상당구"]'::jsonb, 155),
  ('KR-330102', 'KR-330000-청주시', 'TOWN', '흥덕구', '충북 청주시 흥덕구', '흥덕구', 'OTHER', '["청주흥덕구"]'::jsonb, 156),
  ('KR-330103', 'KR-330000-청주시', 'TOWN', '청원구', '충북 청주시 청원구', '청원구', 'OTHER', '["청주청원구"]'::jsonb, 157),
  ('KR-330104', 'KR-330000-청주시', 'TOWN', '서원구', '충북 청주시 서원구', '서원구', 'OTHER', '["청주서원구"]'::jsonb, 158),
  ('KR-330000-충주시', 'KR-330000', 'DISTRICT', '충주시', '충북 충주시', '충주시', 'OTHER', '[]'::jsonb, 159),
  ('KR-330000-제천시', 'KR-330000', 'DISTRICT', '제천시', '충북 제천시', '제천시', 'OTHER', '[]'::jsonb, 160),
  ('KR-340000-금산군', 'KR-340000', 'DISTRICT', '금산군', '충남 금산군', '금산군', 'OTHER', '[]'::jsonb, 161),
  ('KR-340000-부여군', 'KR-340000', 'DISTRICT', '부여군', '충남 부여군', '부여군', 'OTHER', '[]'::jsonb, 162),
  ('KR-340000-서천군', 'KR-340000', 'DISTRICT', '서천군', '충남 서천군', '서천군', 'OTHER', '[]'::jsonb, 163),
  ('KR-340000-예산군', 'KR-340000', 'DISTRICT', '예산군', '충남 예산군', '예산군', 'OTHER', '[]'::jsonb, 164),
  ('KR-340000-청양군', 'KR-340000', 'DISTRICT', '청양군', '충남 청양군', '청양군', 'OTHER', '[]'::jsonb, 165),
  ('KR-340000-홍성군', 'KR-340000', 'DISTRICT', '홍성군', '충남 홍성군', '홍성군', 'OTHER', '[]'::jsonb, 166),
  ('KR-340000-태안군', 'KR-340000', 'DISTRICT', '태안군', '충남 태안군', '태안군', 'OTHER', '[]'::jsonb, 167),
  ('KR-340000-천안시', 'KR-340000', 'DISTRICT', '천안시', '충남 천안시', '천안시', 'OTHER', '[]'::jsonb, 168),
  ('KR-340201', 'KR-340000-천안시', 'TOWN', '서북구', '충남 천안시 서북구', '서북구', 'OTHER', '["천안서북구"]'::jsonb, 169),
  ('KR-340202', 'KR-340000-천안시', 'TOWN', '동남구', '충남 천안시 동남구', '동남구', 'OTHER', '["천안동남구"]'::jsonb, 170),
  ('KR-340000-공주시', 'KR-340000', 'DISTRICT', '공주시', '충남 공주시', '공주시', 'OTHER', '[]'::jsonb, 171),
  ('KR-340000-보령시', 'KR-340000', 'DISTRICT', '보령시', '충남 보령시', '보령시', 'OTHER', '[]'::jsonb, 172),
  ('KR-340000-아산시', 'KR-340000', 'DISTRICT', '아산시', '충남 아산시', '아산시', 'OTHER', '[]'::jsonb, 173),
  ('KR-340000-서산시', 'KR-340000', 'DISTRICT', '서산시', '충남 서산시', '서산시', 'OTHER', '[]'::jsonb, 174),
  ('KR-340000-논산시', 'KR-340000', 'DISTRICT', '논산시', '충남 논산시', '논산시', 'OTHER', '[]'::jsonb, 175),
  ('KR-340000-계룡시', 'KR-340000', 'DISTRICT', '계룡시', '충남 계룡시', '계룡시', 'OTHER', '[]'::jsonb, 176),
  ('KR-340000-당진시', 'KR-340000', 'DISTRICT', '당진시', '충남 당진시', '당진시', 'OTHER', '[]'::jsonb, 177),
  ('KR-350000-고창군', 'KR-350000', 'DISTRICT', '고창군', '전북 고창군', '고창군', 'OTHER', '[]'::jsonb, 178),
  ('KR-350000-무주군', 'KR-350000', 'DISTRICT', '무주군', '전북 무주군', '무주군', 'OTHER', '[]'::jsonb, 179),
  ('KR-350000-부안군', 'KR-350000', 'DISTRICT', '부안군', '전북 부안군', '부안군', 'OTHER', '[]'::jsonb, 180),
  ('KR-350000-순창군', 'KR-350000', 'DISTRICT', '순창군', '전북 순창군', '순창군', 'OTHER', '[]'::jsonb, 181),
  ('KR-350000-완주군', 'KR-350000', 'DISTRICT', '완주군', '전북 완주군', '완주군', 'OTHER', '[]'::jsonb, 182),
  ('KR-350000-임실군', 'KR-350000', 'DISTRICT', '임실군', '전북 임실군', '임실군', 'OTHER', '[]'::jsonb, 183),
  ('KR-350000-장수군', 'KR-350000', 'DISTRICT', '장수군', '전북 장수군', '장수군', 'OTHER', '[]'::jsonb, 184),
  ('KR-350000-진안군', 'KR-350000', 'DISTRICT', '진안군', '전북 진안군', '진안군', 'OTHER', '[]'::jsonb, 185),
  ('KR-350000-군산시', 'KR-350000', 'DISTRICT', '군산시', '전북 군산시', '군산시', 'OTHER', '[]'::jsonb, 186),
  ('KR-350000-남원시', 'KR-350000', 'DISTRICT', '남원시', '전북 남원시', '남원시', 'OTHER', '[]'::jsonb, 187),
  ('KR-350000-익산시', 'KR-350000', 'DISTRICT', '익산시', '전북 익산시', '익산시', 'OTHER', '[]'::jsonb, 188),
  ('KR-350000-전주시', 'KR-350000', 'DISTRICT', '전주시', '전북 전주시', '전주시', 'OTHER', '[]'::jsonb, 189),
  ('KR-350401', 'KR-350000-전주시', 'TOWN', '완산구', '전북 전주시 완산구', '완산구', 'OTHER', '["전주완산구"]'::jsonb, 190),
  ('KR-350402', 'KR-350000-전주시', 'TOWN', '덕진구', '전북 전주시 덕진구', '덕진구', 'OTHER', '["전주덕진구"]'::jsonb, 191),
  ('KR-350000-정읍시', 'KR-350000', 'DISTRICT', '정읍시', '전북 정읍시', '정읍시', 'OTHER', '[]'::jsonb, 192),
  ('KR-350000-김제시', 'KR-350000', 'DISTRICT', '김제시', '전북 김제시', '김제시', 'OTHER', '[]'::jsonb, 193),
  ('KR-360000-강진군', 'KR-360000', 'DISTRICT', '강진군', '전남광주 강진군', '강진군', 'OTHER', '[]'::jsonb, 194),
  ('KR-360000-고흥군', 'KR-360000', 'DISTRICT', '고흥군', '전남광주 고흥군', '고흥군', 'OTHER', '[]'::jsonb, 195),
  ('KR-360000-곡성군', 'KR-360000', 'DISTRICT', '곡성군', '전남광주 곡성군', '곡성군', 'OTHER', '[]'::jsonb, 196),
  ('KR-360000-구례군', 'KR-360000', 'DISTRICT', '구례군', '전남광주 구례군', '구례군', 'OTHER', '[]'::jsonb, 197),
  ('KR-360000-담양군', 'KR-360000', 'DISTRICT', '담양군', '전남광주 담양군', '담양군', 'OTHER', '[]'::jsonb, 198),
  ('KR-360000-무안군', 'KR-360000', 'DISTRICT', '무안군', '전남광주 무안군', '무안군', 'OTHER', '[]'::jsonb, 199),
  ('KR-360000-보성군', 'KR-360000', 'DISTRICT', '보성군', '전남광주 보성군', '보성군', 'OTHER', '[]'::jsonb, 200),
  ('KR-360000-신안군', 'KR-360000', 'DISTRICT', '신안군', '전남광주 신안군', '신안군', 'OTHER', '[]'::jsonb, 201),
  ('KR-360000-영광군', 'KR-360000', 'DISTRICT', '영광군', '전남광주 영광군', '영광군', 'OTHER', '[]'::jsonb, 202),
  ('KR-360000-영암군', 'KR-360000', 'DISTRICT', '영암군', '전남광주 영암군', '영암군', 'OTHER', '[]'::jsonb, 203),
  ('KR-360000-완도군', 'KR-360000', 'DISTRICT', '완도군', '전남광주 완도군', '완도군', 'OTHER', '[]'::jsonb, 204),
  ('KR-360000-장성군', 'KR-360000', 'DISTRICT', '장성군', '전남광주 장성군', '장성군', 'OTHER', '[]'::jsonb, 205),
  ('KR-360000-장흥군', 'KR-360000', 'DISTRICT', '장흥군', '전남광주 장흥군', '장흥군', 'OTHER', '[]'::jsonb, 206),
  ('KR-360000-진도군', 'KR-360000', 'DISTRICT', '진도군', '전남광주 진도군', '진도군', 'OTHER', '[]'::jsonb, 207),
  ('KR-360000-함평군', 'KR-360000', 'DISTRICT', '함평군', '전남광주 함평군', '함평군', 'OTHER', '[]'::jsonb, 208),
  ('KR-360000-해남군', 'KR-360000', 'DISTRICT', '해남군', '전남광주 해남군', '해남군', 'OTHER', '[]'::jsonb, 209),
  ('KR-360000-화순군', 'KR-360000', 'DISTRICT', '화순군', '전남광주 화순군', '화순군', 'OTHER', '[]'::jsonb, 210),
  ('KR-360000-나주시', 'KR-360000', 'DISTRICT', '나주시', '전남광주 나주시', '나주시', 'OTHER', '[]'::jsonb, 211),
  ('KR-360000-목포시', 'KR-360000', 'DISTRICT', '목포시', '전남광주 목포시', '목포시', 'OTHER', '[]'::jsonb, 212),
  ('KR-360000-순천시', 'KR-360000', 'DISTRICT', '순천시', '전남광주 순천시', '순천시', 'OTHER', '[]'::jsonb, 213),
  ('KR-360000-여수시', 'KR-360000', 'DISTRICT', '여수시', '전남광주 여수시', '여수시', 'OTHER', '[]'::jsonb, 214),
  ('KR-360000-광양시', 'KR-360000', 'DISTRICT', '광양시', '전남광주 광양시', '광양시', 'OTHER', '[]'::jsonb, 215),
  ('KR-360000-광주시', 'KR-360000', 'DISTRICT', '광주시', '전남광주 광주시', '광주시', 'OTHER', '[]'::jsonb, 216),
  ('KR-360801', 'KR-360000-광주시', 'TOWN', '동구', '전남광주 광주시 동구', '동구', 'OTHER', '["광주동구"]'::jsonb, 217),
  ('KR-360802', 'KR-360000-광주시', 'TOWN', '북구', '전남광주 광주시 북구', '북구', 'OTHER', '["광주북구"]'::jsonb, 218),
  ('KR-360803', 'KR-360000-광주시', 'TOWN', '서구', '전남광주 광주시 서구', '서구', 'OTHER', '["광주서구"]'::jsonb, 219),
  ('KR-360804', 'KR-360000-광주시', 'TOWN', '광산구', '전남광주 광주시 광산구', '광산구', 'OTHER', '["광주광산구"]'::jsonb, 220),
  ('KR-360805', 'KR-360000-광주시', 'TOWN', '남구', '전남광주 광주시 남구', '남구', 'OTHER', '["광주남구"]'::jsonb, 221),
  ('KR-370000-고령군', 'KR-370000', 'DISTRICT', '고령군', '경북 고령군', '고령군', 'OTHER', '[]'::jsonb, 222),
  ('KR-370000-봉화군', 'KR-370000', 'DISTRICT', '봉화군', '경북 봉화군', '봉화군', 'OTHER', '[]'::jsonb, 223),
  ('KR-370000-성주군', 'KR-370000', 'DISTRICT', '성주군', '경북 성주군', '성주군', 'OTHER', '[]'::jsonb, 224),
  ('KR-370000-영덕군', 'KR-370000', 'DISTRICT', '영덕군', '경북 영덕군', '영덕군', 'OTHER', '[]'::jsonb, 225),
  ('KR-370000-영양군', 'KR-370000', 'DISTRICT', '영양군', '경북 영양군', '영양군', 'OTHER', '[]'::jsonb, 226),
  ('KR-370000-예천군', 'KR-370000', 'DISTRICT', '예천군', '경북 예천군', '예천군', 'OTHER', '[]'::jsonb, 227),
  ('KR-370000-울릉군', 'KR-370000', 'DISTRICT', '울릉군', '경북 울릉군', '울릉군', 'OTHER', '[]'::jsonb, 228),
  ('KR-370000-울진군', 'KR-370000', 'DISTRICT', '울진군', '경북 울진군', '울진군', 'OTHER', '[]'::jsonb, 229),
  ('KR-370000-의성군', 'KR-370000', 'DISTRICT', '의성군', '경북 의성군', '의성군', 'OTHER', '[]'::jsonb, 230),
  ('KR-370000-청도군', 'KR-370000', 'DISTRICT', '청도군', '경북 청도군', '청도군', 'OTHER', '[]'::jsonb, 231),
  ('KR-370000-청송군', 'KR-370000', 'DISTRICT', '청송군', '경북 청송군', '청송군', 'OTHER', '[]'::jsonb, 232),
  ('KR-370000-칠곡군', 'KR-370000', 'DISTRICT', '칠곡군', '경북 칠곡군', '칠곡군', 'OTHER', '[]'::jsonb, 233),
  ('KR-370000-경주시', 'KR-370000', 'DISTRICT', '경주시', '경북 경주시', '경주시', 'OTHER', '[]'::jsonb, 234),
  ('KR-370000-구미시', 'KR-370000', 'DISTRICT', '구미시', '경북 구미시', '구미시', 'OTHER', '[]'::jsonb, 235),
  ('KR-370000-김천시', 'KR-370000', 'DISTRICT', '김천시', '경북 김천시', '김천시', 'OTHER', '[]'::jsonb, 236),
  ('KR-370000-안동시', 'KR-370000', 'DISTRICT', '안동시', '경북 안동시', '안동시', 'OTHER', '[]'::jsonb, 237),
  ('KR-370000-영주시', 'KR-370000', 'DISTRICT', '영주시', '경북 영주시', '영주시', 'OTHER', '[]'::jsonb, 238),
  ('KR-370000-영천시', 'KR-370000', 'DISTRICT', '영천시', '경북 영천시', '영천시', 'OTHER', '[]'::jsonb, 239),
  ('KR-370000-포항시', 'KR-370000', 'DISTRICT', '포항시', '경북 포항시', '포항시', 'OTHER', '[]'::jsonb, 240),
  ('KR-370701', 'KR-370000-포항시', 'TOWN', '남구', '경북 포항시 남구', '남구', 'OTHER', '["포항남구"]'::jsonb, 241),
  ('KR-370702', 'KR-370000-포항시', 'TOWN', '북구', '경북 포항시 북구', '북구', 'OTHER', '["포항북구"]'::jsonb, 242),
  ('KR-370000-문경시', 'KR-370000', 'DISTRICT', '문경시', '경북 문경시', '문경시', 'OTHER', '[]'::jsonb, 243),
  ('KR-370000-상주시', 'KR-370000', 'DISTRICT', '상주시', '경북 상주시', '상주시', 'OTHER', '[]'::jsonb, 244),
  ('KR-370000-경산시', 'KR-370000', 'DISTRICT', '경산시', '경북 경산시', '경산시', 'OTHER', '[]'::jsonb, 245),
  ('KR-380000-거창군', 'KR-380000', 'DISTRICT', '거창군', '경남 거창군', '거창군', 'OTHER', '[]'::jsonb, 246),
  ('KR-380000-고성군', 'KR-380000', 'DISTRICT', '고성군', '경남 고성군', '고성군', 'OTHER', '[]'::jsonb, 247),
  ('KR-380000-남해군', 'KR-380000', 'DISTRICT', '남해군', '경남 남해군', '남해군', 'OTHER', '[]'::jsonb, 248),
  ('KR-380000-산청군', 'KR-380000', 'DISTRICT', '산청군', '경남 산청군', '산청군', 'OTHER', '[]'::jsonb, 249),
  ('KR-380000-의령군', 'KR-380000', 'DISTRICT', '의령군', '경남 의령군', '의령군', 'OTHER', '[]'::jsonb, 250),
  ('KR-380000-창녕군', 'KR-380000', 'DISTRICT', '창녕군', '경남 창녕군', '창녕군', 'OTHER', '[]'::jsonb, 251),
  ('KR-380000-하동군', 'KR-380000', 'DISTRICT', '하동군', '경남 하동군', '하동군', 'OTHER', '[]'::jsonb, 252),
  ('KR-380000-함안군', 'KR-380000', 'DISTRICT', '함안군', '경남 함안군', '함안군', 'OTHER', '[]'::jsonb, 253),
  ('KR-380000-함양군', 'KR-380000', 'DISTRICT', '함양군', '경남 함양군', '함양군', 'OTHER', '[]'::jsonb, 254),
  ('KR-380000-합천군', 'KR-380000', 'DISTRICT', '합천군', '경남 합천군', '합천군', 'OTHER', '[]'::jsonb, 255),
  ('KR-380000-김해시', 'KR-380000', 'DISTRICT', '김해시', '경남 김해시', '김해시', 'OTHER', '[]'::jsonb, 256),
  ('KR-380000-사천시', 'KR-380000', 'DISTRICT', '사천시', '경남 사천시', '사천시', 'OTHER', '[]'::jsonb, 257),
  ('KR-380000-진주시', 'KR-380000', 'DISTRICT', '진주시', '경남 진주시', '진주시', 'OTHER', '[]'::jsonb, 258),
  ('KR-380000-창원시', 'KR-380000', 'DISTRICT', '창원시', '경남 창원시', '창원시', 'OTHER', '[]'::jsonb, 259),
  ('KR-380701', 'KR-380000-창원시', 'TOWN', '마산회원구', '경남 창원시 마산회원구', '마산회원구', 'OTHER', '["창원마산회원구"]'::jsonb, 260),
  ('KR-380702', 'KR-380000-창원시', 'TOWN', '마산합포구', '경남 창원시 마산합포구', '마산합포구', 'OTHER', '["창원마산합포구"]'::jsonb, 261),
  ('KR-380703', 'KR-380000-창원시', 'TOWN', '진해구', '경남 창원시 진해구', '진해구', 'OTHER', '["창원진해구"]'::jsonb, 262),
  ('KR-380704', 'KR-380000-창원시', 'TOWN', '의창구', '경남 창원시 의창구', '의창구', 'OTHER', '["창원의창구"]'::jsonb, 263),
  ('KR-380705', 'KR-380000-창원시', 'TOWN', '성산구', '경남 창원시 성산구', '성산구', 'OTHER', '["창원성산구"]'::jsonb, 264),
  ('KR-380000-통영시', 'KR-380000', 'DISTRICT', '통영시', '경남 통영시', '통영시', 'OTHER', '[]'::jsonb, 265),
  ('KR-380000-밀양시', 'KR-380000', 'DISTRICT', '밀양시', '경남 밀양시', '밀양시', 'OTHER', '[]'::jsonb, 266),
  ('KR-380000-거제시', 'KR-380000', 'DISTRICT', '거제시', '경남 거제시', '거제시', 'OTHER', '[]'::jsonb, 267),
  ('KR-380000-양산시', 'KR-380000', 'DISTRICT', '양산시', '경남 양산시', '양산시', 'OTHER', '[]'::jsonb, 268),
  ('KR-390000-서귀포시', 'KR-390000', 'DISTRICT', '서귀포시', '제주 서귀포시', '서귀포시', 'OTHER', '[]'::jsonb, 269),
  ('KR-390000-시', 'KR-390000', 'DISTRICT', '시', '제주 시', '시', 'OTHER', '[]'::jsonb, 270),
  ('KR-410000-세종시', 'KR-410000', 'DISTRICT', '세종시', '세종시 세종시', '세종시', 'OTHER', '[]'::jsonb, 271)
;

-- ===================================================================
-- 2026년 인천 행정구역 개편 alias
--
-- HIRA는 개편 후 명칭(제물포구·영종구·서해구·검단구)을 주고,
-- QDB 업로드 데이터는 개편 전 명칭(중구·동구·서구)으로 저장되어 있다.
-- 같은 지역을 두 이름으로 부르는 상태라 alias 없이는 지역 검색이 절반씩 누락된다.
-- ===================================================================

update public.administrative_regions
   set aliases_json = aliases_json || '["중구"]'::jsonb
 where name_ko = '제물포구' and full_name_ko like '인천%';

update public.administrative_regions
   set aliases_json = aliases_json || '["중구", "영종도"]'::jsonb
 where name_ko = '영종구' and full_name_ko like '인천%';

update public.administrative_regions
   set aliases_json = aliases_json || '["서구"]'::jsonb
 where name_ko = '서해구' and full_name_ko like '인천%';

update public.administrative_regions
   set aliases_json = aliases_json || '["서구"]'::jsonb
 where name_ko = '검단구' and full_name_ko like '인천%';

-- 개편 전 명칭도 검색 가능하도록 비활성 행으로 남긴다.
-- active=false라 §11.1.2의 선택 목록에는 나오지 않지만, 과거 데이터 매칭에는 쓰인다.
insert into public.administrative_regions
  (code, parent_code, level, name_ko, full_name_ko, short_label, region_group, active, valid_to, sort_order)
select
  'KR-LEGACY-INCHEON-' || legacy.name,
  (select code from public.administrative_regions where name_ko = '인천' and level = 'METRO'),
  'DISTRICT',
  legacy.name,
  '인천 ' || legacy.name,
  legacy.name,
  'INCHEON',
  false,
  date '2026-01-01',
  900
from (values ('중구'), ('동구'), ('서구')) as legacy(name)
where not exists (
  select 1 from public.administrative_regions r
   where r.name_ko = legacy.name and r.full_name_ko like '인천%'
);


-- ---------------------------------------------------------------------
-- 20260827050000_travel_time_cache.sql
-- ---------------------------------------------------------------------

-- §16.13 travel_time_cache
-- docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §12.4, §12.5, §16.13
--
-- 왜 필요한가: NCP Directions API는 **1:1만 지원한다**(콜론으로 목적지를 여러 개 줘도
-- 경로 하나만 돌아오는 것을 실호출로 확인했다). 방문지 N곳이면 N×(N-1) 호출이 필요하고,
-- 8곳짜리 동선 한 번에 90회다. 2-opt가 같은 구간을 반복해 묻기까지 하면 호출한도를 즉시 소진한다.
--
-- §12.4: "외부 API가 한 번에 완전한 NxN matrix를 제공하지 않으면 호출한도 내에서
--         필요한 origin-destination 쌍만 묶어 요청하고 travel_time_cache에 저장한다."
--
-- 지오코딩 캐시와 마찬가지로 업무 데이터가 아니라 순수 기술 캐시라 workspace_id를 두지 않는다.
-- 서버 전용이며 RLS를 켜고 정책을 만들지 않아 authenticated는 접근할 수 없다.

create table public.travel_time_cache (
  -- 출발·도착 좌표와 시간대 bucket을 합친 key. 소수점을 잘라 미세한 차이로 캐시가 갈라지지 않게 한다.
  cache_key text primary key,

  origin_latitude numeric not null,
  origin_longitude numeric not null,
  destination_latitude numeric not null,
  destination_longitude numeric not null,

  -- §12.5: 출퇴근 시간대의 이동시간이 크게 달라 bucket을 나눈다.
  time_bucket text not null,
  provider text not null,

  duration_seconds integer not null,
  distance_meters integer not null,

  -- §12.5: 이동시간 TTL 기본 24시간. 실패 응답은 짧은 TTL을 쓴다.
  expires_at timestamptz not null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index travel_time_cache_expires_idx on public.travel_time_cache (expires_at);

comment on table public.travel_time_cache is
  '§16.13 이동시간 캐시. NCP Directions가 1:1만 지원해 호출량이 N²로 늘어나는 것을 막는다. 서버 전용.';

create trigger travel_time_cache_set_updated_at
  before update on public.travel_time_cache
  for each row execute function public.set_updated_at();

alter table public.travel_time_cache enable row level security;
-- 정책을 만들지 않는다 -> authenticated는 접근 불가, service_role만 사용한다.


-- ---------------------------------------------------------------------
-- 20260827060000_route_plans.sql
-- ---------------------------------------------------------------------

-- §16.11 route_plans / §16.12 route_stops
-- docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §12.1, §16.11~16.12, §30.8
--
-- §30.8: `confirm_route_plan`은 사용자가 `이 동선으로 시작`을 눌렀을 때만 저장한다.
-- AI가 대화만으로 임의 확정하지 않는다. preview는 저장하지 않고, 이 테이블은 확정본만 담는다.

create type public.route_plan_status as enum ('DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED');

create type public.route_stop_status as enum (
  'PLANNED',
  'EN_ROUTE',
  'ARRIVED',
  'COMPLETED',
  'SKIPPED'
);

create table public.route_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,

  route_date date not null,
  assigned_to uuid references public.profiles (id),

  start_address text,
  start_latitude numeric,
  start_longitude numeric,
  end_address text,
  end_latitude numeric,
  end_longitude numeric,

  work_start time not null default '09:00',
  work_end time not null default '18:00',
  default_visit_minutes integer not null default 20,

  status public.route_plan_status not null default 'DRAFT',

  optimization_version integer not null default 1,
  -- §12.6: 어떤 provider로 만든 경로인지 남긴다. 직선거리 fallback으로 만든 경로를
  -- 나중에 "최적 동선"으로 오해하지 않으려면 이 값이 필요하다.
  matrix_provider text not null default 'HAVERSINE_FALLBACK',
  used_fallback boolean not null default true,

  total_travel_seconds integer not null default 0,
  total_visit_seconds integer not null default 0,

  -- §12.5: "캐시를 사용해도 경로 생성시각을 화면에 표시한다."
  generated_at timestamptz not null default now(),

  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 하루에 담당자당 활성 동선은 하나다. 두 개가 활성이면 "오늘 동선"이 무엇인지 모호해진다.
create unique index route_plans_active_per_day_uidx
  on public.route_plans (workspace_id, route_date, assigned_to)
  where status = 'ACTIVE';

create index route_plans_date_idx on public.route_plans (workspace_id, route_date desc, status);

create table public.route_stops (
  id uuid primary key default gen_random_uuid(),
  route_plan_id uuid not null references public.route_plans (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  appointment_id uuid references public.appointments (id) on delete set null,

  sequence integer not null,

  planned_arrival_at timestamptz,
  planned_departure_at timestamptz,
  actual_arrival_at timestamptz,
  actual_departure_at timestamptz,

  travel_seconds_from_previous integer not null default 0,
  -- 고정 약속이면 true. 경로 재계산 때 순서를 바꾸면 안 되는 지점이다(§12.2).
  is_fixed boolean not null default false,

  status public.route_stop_status not null default 'PLANNED',
  skip_reason text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index route_stops_sequence_uidx on public.route_stops (route_plan_id, sequence);
create index route_stops_plan_idx on public.route_stops (route_plan_id, sequence);
create index route_stops_business_idx on public.route_stops (workspace_id, business_id);

create trigger route_plans_set_updated_at
  before update on public.route_plans
  for each row execute function public.set_updated_at();

create trigger route_stops_set_updated_at
  before update on public.route_stops
  for each row execute function public.set_updated_at();

-- ===================================================================
-- RLS
-- 동선은 업무 데이터다. 같은 워크스페이스 구성원이 읽고, 현장영업이 방문결과를 기록한다.
-- ===================================================================

alter table public.route_plans enable row level security;
alter table public.route_stops enable row level security;

create policy route_plans_select on public.route_plans
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy route_plans_insert on public.route_plans
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id));

create policy route_plans_update on public.route_plans
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy route_stops_select on public.route_stops
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy route_stops_insert on public.route_stops
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id));

-- 방문결과(도착·완료·건너뜀) 기록은 현장에서 이뤄진다.
create policy route_stops_update on public.route_stops
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

comment on table public.route_plans is
  '§16.11 확정된 방문동선. §30.8에 따라 사용자가 명시적으로 확정할 때만 생성된다 — preview는 저장하지 않는다.';


-- ---------------------------------------------------------------------
-- 20260827070000_visit_outcomes.sql
-- ---------------------------------------------------------------------

-- §13.4 방문결과 / §16.15 field_ratings
-- docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §13.4, §16.15

-- §13.4가 정한 8가지. 화면의 버튼 하나하나가 이 값에 대응한다.
create type public.visit_outcome as enum (
  'INTERESTED',
  'QUOTE_REQUESTED',
  'REVISIT_REQUIRED',
  'ABSENT',
  'REJECTED',
  'CLOSED_CONFIRMED',
  'ADDRESS_ERROR',
  'DO_NOT_VISIT'
);

-- §16.15: 현장 적합도. "조직 평균과 최근 현장평가는 추천이유에 표시하되
-- MVP에서는 자동가중치 변경에 사용하지 않는다."
create type public.field_fit as enum ('HIGH', 'MEDIUM', 'LOW');

create table public.field_ratings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,

  rating smallint not null check (rating between 1 and 5),
  fit public.field_fit,
  memo text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- §16.15: "최신 사용자별 평가와 조직 평균 조회".
-- 한 사람이 같은 업체를 여러 번 방문하면 최신 평가로 덮어쓴다 —
-- 이력이 쌓이면 "이 사람의 현재 판단"이 무엇인지 모호해진다. 방문 이력 자체는 activities에 남는다.
create unique index field_ratings_user_business_uidx
  on public.field_ratings (business_id, user_id);

create index field_ratings_business_idx on public.field_ratings (workspace_id, business_id);

create trigger field_ratings_set_updated_at
  before update on public.field_ratings
  for each row execute function public.set_updated_at();

alter table public.field_ratings enable row level security;

create policy field_ratings_select on public.field_ratings
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

-- 자기 평가만 남길 수 있다. 남의 평가를 대신 쓰면 조직 평균이 왜곡된다.
create policy field_ratings_insert on public.field_ratings
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());

create policy field_ratings_update on public.field_ratings
  for update to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid())
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());

-- ===================================================================
-- activities에 방문결과를 담을 자리
-- ===================================================================

alter table public.activities
  add column visit_outcome public.visit_outcome;

comment on column public.activities.visit_outcome is
  '§13.4 방문결과. activity_type=VISIT일 때만 채워진다. 리드 상태 변화는 from_status/to_status에 별도로 남는다.';

create index activities_visit_outcome_idx
  on public.activities (workspace_id, visit_outcome, occurred_at desc)
  where visit_outcome is not null;


-- ---------------------------------------------------------------------
-- 20260827080000_add_laundromat_keyword.sql
-- ---------------------------------------------------------------------

-- 주거생활 규칙에 `빨래방` 추가
--
-- 왜: 세탁 업종 데이터를 적재해 보니 `셀프빨래방` 2,409건이 전부 EXCLUDED로 떨어졌다.
-- 규칙에 `세탁`은 있지만 `빨래방`이 없어서 업종점수 0점을 받았기 때문이다
-- (`셀프빨래방`이라는 문자열에는 `세탁`이 들어 있지 않다).
--
-- 셀프빨래방은 아파트 주민이 반복 이용하는 대표적인 근거리 생활업종이라
-- 엘리베이터 광고 적합도가 낮을 이유가 없다. 같은 카테고리·같은 점수로 넣는다.
--
-- §8.7에 따라 키워드는 DB에서 관리하며, 이후 조정은 /rules 화면에서 할 수 있다.

insert into public.recommendation_rules
  (rule_type, category, keyword, score_value, priority, is_active, version)
select 'INCLUDE', '주거생활', '빨래방', score_value, priority, true, version
from public.recommendation_rules
where rule_type = 'INCLUDE'
  and category = '주거생활'
  and keyword = '세탁'
  and workspace_id is null
  and not exists (
    select 1 from public.recommendation_rules existing
    where existing.rule_type = 'INCLUDE'
      and existing.category = '주거생활'
      and existing.keyword = '빨래방'
      and existing.workspace_id is null
  );


-- 적용 이력 기록 --------------------------------------------------------

INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES
  ('20260826010000', 'schema'),
  ('20260826020000', 'functions_triggers'),
  ('20260826030000', 'rls_policies'),
  ('20260826040000', 'grants'),
  ('20260826050000', 'business_road_address_flag'),
  ('20260826060000', 'seed_recommendation_rules'),
  ('20260826070000', 'realtime_publication'),
  ('20260826080000', 'geocode_cache'),
  ('20260827010000', 'v2_public_data_sources'),
  ('20260827020000', 'v2_public_data_rls'),
  ('20260827030000', 'v2_recommendation_grade'),
  ('20260827040000', 'administrative_regions'),
  ('20260827050000', 'travel_time_cache'),
  ('20260827060000', 'route_plans'),
  ('20260827070000', 'visit_outcomes'),
  ('20260827080000', 'add_laundromat_keyword')
ON CONFLICT (version) DO NOTHING;

COMMIT;
