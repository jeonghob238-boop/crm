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
