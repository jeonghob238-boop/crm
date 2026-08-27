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
