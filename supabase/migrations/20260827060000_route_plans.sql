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
