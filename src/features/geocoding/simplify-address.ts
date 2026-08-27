/**
 * 지오코딩 재시도용 주소 단순화.
 *
 * 실제 실패 사례에서 나온 모듈이다. 부천·인천 2,563건을 지오코딩했을 때 20건이 실패했고,
 * 원인이 두 가지로 갈렸다.
 *
 *   복구 가능: `인천광역시 남동구 구월로 308 2층`
 *              — 도로명주소는 온전한데 `2층` 때문에 실패한다.
 *   복구 불가: `인천광역시 서구 285 현해타워2 3층 301, 302호`
 *              — **도로명이 통째로 빠져** 있다. QDB 원본 데이터의 결함이라
 *                정규화로 만들어낼 수 없다. 지어내면 엉뚱한 좌표가 박힌다.
 *
 * 이 모듈은 첫 번째만 고친다. 두 번째는 `isLikelyMissingRoadName`으로 구분해
 * "주소 보완 필요"로 보고한다 — 조용히 실패로 묻으면 왜 안 되는지 알 수 없다.
 *
 * 순수함수다.
 */

/** 건물 내부 위치를 나타내는 꼬리. 지오코더는 건물까지만 알면 된다. */
const UNIT_SUFFIX = /\s*(?:지하\s*)?[0-9]+(?:[~-][0-9]+)?\s*(?:층|호|동)\b.*$/

/** `301, 302호`처럼 쉼표로 나열된 호수. */
const UNIT_LIST_SUFFIX = /\s*[0-9]+(?:\s*,\s*[0-9]+)+\s*호.*$/

/** 괄호 안의 법정동 표기. `(상동)` 같은 것은 있어도 되지만 없어도 찾는다. */
const PAREN_SUFFIX = /\s*\([^)]*\)\s*$/

/** 도로명 접미사. 이게 없으면 도로명주소가 아니다. */
const ROAD_NAME = /(?:[가-힣0-9]+(?:로|길))\s*\d/

/**
 * 지오코딩 재시도용으로 주소를 줄인다.
 * 원본과 같으면 재시도할 의미가 없으므로 호출부가 건너뛸 수 있게 그대로 돌려준다.
 */
export function simplifyAddressForGeocoding(address: string): string {
  let simplified = address.trim()

  // 순서가 중요하다. 나열형 호수를 먼저 떼야 `301, 302호`가 `301`만 남지 않는다.
  simplified = simplified.replace(UNIT_LIST_SUFFIX, "")
  simplified = simplified.replace(UNIT_SUFFIX, "")
  simplified = simplified.replace(PAREN_SUFFIX, "")

  /**
   * 건물명이 남아 있으면 도로명+건물번호까지만 남긴다.
   *
   * `.*`를 **탐욕적으로** 써서 마지막 "로/길 + 숫자"를 잡아야 한다.
   * 비탐욕(`.*?`)이면 `경인로536번길 20`에서 `경인로536`만 잡고 끊어져
   * 전혀 다른 위치가 된다(테스트로 잡았다).
   */
  const roadMatch = simplified.match(/^(.*(?:로|길)\s*\d+(?:-\d+)?)/)
  if (roadMatch) simplified = roadMatch[1]

  return simplified.replace(/\s+/g, " ").trim()
}

/**
 * 도로명이 없어 보이는 주소인지.
 *
 * `인천광역시 서구 285 현해타워2`처럼 시·구 다음에 바로 숫자가 오면
 * 도로명이 누락된 것이다. 이런 주소는 단순화해도 찾을 수 없다 —
 * 재시도해봐야 API 호출만 낭비하고, 사용자에게는 "주소 보완 필요"라고 알려야 한다.
 */
export function isLikelyMissingRoadName(address: string): boolean {
  return !ROAD_NAME.test(address)
}

export type GeocodeAttempt = {
  /** 실제로 시도할 주소 목록. 앞에서부터 순서대로 시도한다. */
  candidates: string[]
  /** 도로명 자체가 없어 시도해도 소용없는 주소. */
  hopeless: boolean
}

export function planGeocodeAttempts(address: string): GeocodeAttempt {
  const trimmed = address.trim()
  if (trimmed === "") return { candidates: [], hopeless: true }

  if (isLikelyMissingRoadName(trimmed)) {
    return { candidates: [], hopeless: true }
  }

  const simplified = simplifyAddressForGeocoding(trimmed)
  const candidates = simplified === trimmed ? [trimmed] : [trimmed, simplified]

  return { candidates, hopeless: false }
}
