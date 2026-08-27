/**
 * 심평원(HIRA) 시도·시군구 코드표.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §11 지역 검색
 *
 * `hira-regions.json`은 2026-08-27에 병원정보서비스 전체(79,812건)를 훑어 수집한
 * 실제 응답값이다. HIRA는 코드 조회용 오퍼레이션을 제공하지 않아 이 방법 외에는
 * 코드표를 얻을 수 없다. 재수집이 필요하면 API 호출 80건을 소비한다.
 *
 * ── 이 코드체계의 함정 세 가지 (전부 실측으로 확인) ──────────────────────
 *
 * 1. **시도코드가 표준 행정코드와 다르다.**
 *    HIRA는 `220000=인천`, `230000=대구`를 쓴다. 흔히 통용되는 배열
 *    (인천 230000)과 뒤바뀌어 있어, 표준 코드를 넣으면 **오류 없이 엉뚱한 지역**이
 *    조회된다. 코드를 추측해서 쓰지 말고 반드시 이 표를 거친다.
 *
 * 2. **부천시는 폐지된 3개 구로 쪼개져 있다.**
 *    부천시는 2016년에 구를 폐지했지만 HIRA는 여전히 소사구·오정구·원미구를 쓴다.
 *    "부천시" 하나로 조회할 수 없고 세 코드를 모두 조회해야 §9.1의 부천 영업지역이 완성된다.
 *    `BUCHEON_SIGUNGU_CODES`가 그 세 개다.
 *
 * 3. **광주광역시가 두 시도코드에 걸쳐 있다.**
 *    `240000=광주`에는 동구·북구뿐이고, 서구·광산구·남구는 `360000=전남광주`에
 *    전남 시군들과 섞여 있다. 동구·북구는 양쪽에 중복 등장한다.
 *    240000만 조회하면 광주 시내 대부분이 조용히 누락된다.
 *    `findSigungu()`로 이름 기준 조회를 하면 이 문제를 피할 수 있다.
 * ──────────────────────────────────────────────────────────────────
 */

import regionsJson from "./hira-regions.json"

export type HiraRegion = {
  sidoCd: string
  sidoNm: string
  sgguCd: string
  sgguNm: string
}

export const HIRA_REGIONS: readonly HiraRegion[] = regionsJson as HiraRegion[]

export type HiraSido = { sidoCd: string; sidoNm: string }

export function listSido(): HiraSido[] {
  const seen = new Map<string, HiraSido>()
  for (const region of HIRA_REGIONS) {
    if (!seen.has(region.sidoCd)) seen.set(region.sidoCd, { sidoCd: region.sidoCd, sidoNm: region.sidoNm })
  }
  return [...seen.values()]
}

export function listSigungu(sidoCd: string): HiraRegion[] {
  return HIRA_REGIONS.filter((region) => region.sidoCd === sidoCd)
}

/**
 * 시군구명으로 찾는다. 부분일치이며 여러 건이 나올 수 있다.
 *
 * 광주처럼 한 도시가 두 시도코드에 걸쳐 있는 경우(위 함정 3)에도
 * 이름으로 찾으면 흩어진 구를 모두 회수할 수 있다.
 */
export function findSigungu(name: string): HiraRegion[] {
  const needle = name.replace(/\s+/g, "")
  if (needle === "") return []
  return HIRA_REGIONS.filter((region) => region.sgguNm.replace(/\s+/g, "").includes(needle))
}

/** V2 §9.1·§11.1 기본 영업지역: 부천·인천 주무대. */
export const INCHEON_SIDO_CODE = "220000"
export const GYEONGGI_SIDO_CODE = "310000"

/** 부천시는 폐지된 3개 구로만 조회할 수 있다 (위 함정 2). */
export const BUCHEON_SIGUNGU_CODES = ["310301", "310302", "310303"] as const

/**
 * 기본 영업지역의 조회 대상 목록.
 * 인천 전체 + 부천 3개 구. 이 배열을 그대로 커넥터에 돌리면 §9.1의 기본 필터가 된다.
 */
export function defaultSalesRegions(): { sidoCode: string; sigunguCode: string }[] {
  const incheon = listSigungu(INCHEON_SIDO_CODE).map((region) => ({
    sidoCode: region.sidoCd,
    sigunguCode: region.sgguCd,
  }))

  const bucheon = BUCHEON_SIGUNGU_CODES.map((sigunguCode) => ({
    sidoCode: GYEONGGI_SIDO_CODE,
    sigunguCode,
  }))

  return [...incheon, ...bucheon]
}
