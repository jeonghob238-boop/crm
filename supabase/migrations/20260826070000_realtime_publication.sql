-- PRODUCT_SPEC.md 15.1: PC 상태변경이 모바일에 실시간 반영되려면 구독 대상 테이블이
-- supabase_realtime publication에 있어야 한다(기본적으로 아무 테이블도 포함되지 않는다).
alter publication supabase_realtime add table public.businesses;
alter publication supabase_realtime add table public.activities;
alter publication supabase_realtime add table public.appointments;
