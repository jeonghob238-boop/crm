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
