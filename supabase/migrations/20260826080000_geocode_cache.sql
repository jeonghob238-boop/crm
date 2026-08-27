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
