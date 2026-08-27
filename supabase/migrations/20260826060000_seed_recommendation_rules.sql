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
