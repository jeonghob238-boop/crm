-- 추천엔진 주소 품질 점수(PRODUCT_SPEC.md 8.4 "도로명주소 5점")를 계산하려면
-- 최종 저장된 주소가 도로명주소에서 왔는지 지번주소 fallback인지 알아야 한다.
alter table public.businesses
  add column is_road_address boolean not null default true;

comment on column public.businesses.is_road_address is
  '주소가 도로명주소(우선)에서 왔으면 true, 지번주소 fallback이면 false. 추천점수 주소 품질 계산에 쓴다.';
