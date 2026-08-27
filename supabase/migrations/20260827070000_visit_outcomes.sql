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
