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
