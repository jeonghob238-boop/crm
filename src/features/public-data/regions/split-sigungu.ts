/**
 * HIRA 시군구명을 표준 행정구역(시군구 / 구)으로 분해한다.
 *
 * HIRA는 시군구를 한 덩어리 문자열로 준다. 그런데 `businesses` 스키마는
 * `city`(시군구1)와 `district`(시군구2)를 나눠 쓰고, §9.1의 기본 지역 필터가
 * `city = '부천시'`로 조회한다. 분해하지 않으면 수집된 업체가 **지역 필터에 한 건도 걸리지 않는다**
 * (실제로 UI에서 이 현상을 확인하고 만든 모듈이다).
 *
 * 접두사 규칙이 두 가지다.
 *
 *   광역시: 시도명이 붙는다.        "인천부평구"  -> city "부평구"
 *   경기 등: 시명이 붙는다.          "부천원미구"  -> city "부천시", district "원미구"
 *   서울:   접두사가 없다.           "강남구"      -> city "강남구"
 *   시·군:  접두사가 없다.           "광명시"      -> city "광명시"
 *
 * 두 번째 규칙의 시명 목록을 하드코딩하지 않는다. 코드표에서 유도한다 —
 * 구를 둔 시는 반드시 구가 둘 이상이라, 같은 시도 안에서 `구`로 끝나는 이름들의
 * 공통 접두사가 곧 시명이다. 이렇게 하면 경기 부천·성남·수원뿐 아니라
 * 경남 창원처럼 나중에 생기거나 바뀌는 경우도 목록 수정 없이 따라간다.
 */

import { HIRA_REGIONS } from "./hira-regions"

export type SplitSigungu = {
  /** `businesses.city` (시군구1) */
  city: string
  /** `businesses.district` (시군구2). 구를 둔 시가 아니면 null. */
  district: string | null
}

/**
 * 시도별로 "구를 둔 시"의 이름 집합을 코드표에서 유도한다.
 * 예: 경기 -> {부천, 성남, 수원, 안양, 안산, 고양, 용인, 화성}
 */
function deriveGuCityPrefixes(): Map<string, Set<string>> {
  const bySido = new Map<string, string[]>()

  for (const region of HIRA_REGIONS) {
    // 광역시 접두사가 붙은 이름은 여기서 제외한다. 그건 시명이 아니라 시도명이다.
    if (region.sgguNm.startsWith(region.sidoNm)) continue
    if (!region.sgguNm.endsWith("구")) continue

    const list = bySido.get(region.sidoNm) ?? []
    list.push(region.sgguNm)
    bySido.set(region.sidoNm, list)
  }

  const result = new Map<string, Set<string>>()

  for (const [sido, names] of bySido) {
    const prefixes = new Set<string>()

    for (const name of names) {
      // 접두사 후보를 짧은 것부터 본다. "고양일산서구"에서 "고양"을 먼저 잡아야
      // "고양일산"처럼 과하게 긴 접두사를 만들지 않는다.
      for (let length = 2; length <= name.length - 2; length++) {
        const candidate = name.slice(0, length)
        const shared = names.filter((other) => other.startsWith(candidate)).length
        if (shared >= 2) {
          prefixes.add(candidate)
          break
        }
      }
    }

    result.set(sido, prefixes)
  }

  return result
}

const GU_CITY_PREFIXES = deriveGuCityPrefixes()

export function splitSigungu(sidoNm: string, sgguNm: string): SplitSigungu {
  const name = sgguNm.trim()
  if (name === "") return { city: "", district: null }

  // 광역시: 시도명 접두사를 떼면 순수 구·군 이름이 남는다.
  if (name.startsWith(sidoNm) && name.length > sidoNm.length) {
    return { city: name.slice(sidoNm.length), district: null }
  }

  // 구를 둔 시: 시명을 떼어 city로, 나머지를 district로.
  if (name.endsWith("구")) {
    const prefixes = GU_CITY_PREFIXES.get(sidoNm)
    if (prefixes) {
      // 여러 후보가 맞으면 가장 긴 것을 쓴다.
      let best: string | null = null
      for (const prefix of prefixes) {
        if (name.startsWith(prefix) && name.length > prefix.length) {
          if (best === null || prefix.length > best.length) best = prefix
        }
      }

      if (best) {
        return { city: `${best}시`, district: name.slice(best.length) }
      }
    }
  }

  // 서울의 구, 그리고 구가 없는 시·군은 그대로 쓴다.
  return { city: name, district: null }
}
