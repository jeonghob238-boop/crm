import { isMaskedValue } from "./masking"

export interface NormalizedAddress {
  raw: string
  normalized: string
  isMasked: boolean
  /** 도로명주소에서 왔으면 true, 지번주소 fallback이면 false(추천엔진 주소 품질 점수에 쓴다). */
  isRoadAddress: boolean
  province: string | null
  city: string | null
  district: string | null
  dong: string | null
}

/** PRODUCT_SPEC.md 7.3 예시("경기도→경기", "인천광역시→인천")를 17개 광역시도 전체로 확장한다. */
const PROVINCE_STANDARDIZATION: readonly [string, string][] = [
  ["서울특별시", "서울"],
  ["부산광역시", "부산"],
  ["대구광역시", "대구"],
  ["인천광역시", "인천"],
  ["광주광역시", "광주"],
  ["대전광역시", "대전"],
  ["울산광역시", "울산"],
  ["세종특별자치시", "세종"],
  ["경기도", "경기"],
  ["강원특별자치도", "강원"],
  ["강원도", "강원"],
  ["충청북도", "충북"],
  ["충청남도", "충남"],
  ["전북특별자치도", "전북"],
  ["전라북도", "전북"],
  ["전라남도", "전남"],
  ["경상북도", "경북"],
  ["경상남도", "경남"],
  ["제주특별자치도", "제주"],
]

const SHORT_PROVINCE_NAMES = new Set(PROVINCE_STANDARDIZATION.map(([, short]) => short))

/**
 * 실제 QDB 도로명주소는 지번주소와 달리 시도명이 이미 축약형("경기", "서울")으로 들어온다
 * (예: 지번주소 "경기도 포천시..." vs 같은 행의 도로명주소 "경기 포천시..."). 그래서 축약형도
 * 그대로 인정해야 한다 — 정식명칭만 찾으면 도로명주소 우선 정책 때문에 거의 항상 매칭에 실패한다.
 */
function standardizeProvince(token: string): string | null {
  if (SHORT_PROVINCE_NAMES.has(token)) return token
  const found = PROVINCE_STANDARDIZATION.find(([full]) => token === full)
  return found ? found[1] : null
}

const DONG_SUFFIX = /(동|읍|면|리)$/

/**
 * 도로명/지번주소 문자열에서 시도·시군구1·시군구2·읍면동을 최선 추정한다.
 * 행정동 정확도는 지오코딩이 보완하므로, 여기서는 정규식 기반 best-effort로 충분하다.
 */
function extractRegion(tokens: string[]): {
  province: string | null
  city: string | null
  district: string | null
  dong: string | null
} {
  if (tokens.length === 0) return { province: null, city: null, district: null, dong: null }

  const province = standardizeProvince(tokens[0])
  let cursor = province ? 1 : 0

  let city: string | null = null
  let district: string | null = null

  const level1 = tokens[cursor]
  if (level1 && /(시|군|구)$/.test(level1)) {
    city = level1
    cursor += 1
    const level2 = tokens[cursor]
    // 시 산하 구(예: 화성시 동탄구)만 district로 취급한다. 군은 하위 구가 없다.
    if (level2 && level2.endsWith("구") && level1.endsWith("시")) {
      district = level2
      cursor += 1
    }
  }

  let dong: string | null = null
  for (let i = cursor; i < tokens.length; i++) {
    if (DONG_SUFFIX.test(tokens[i]) && tokens[i].length <= 6) {
      dong = tokens[i]
      break
    }
  }

  return { province, city, district, dong }
}

/**
 * 괄호 안 내용이 읍면동 정보면 dong으로 추출하고 정규화 주소에서는 제거한다(중복정보 정리).
 * 그 외 괄호(동/호수 등 상세 정보)는 정규화 주소에 남겨 중복판정 정확도를 지키다.
 */
function extractTrailingDongParen(text: string): { text: string; dong: string | null } {
  const match = text.match(/\(([^()]+)\)\s*$/)
  if (!match) return { text, dong: null }

  const content = match[1].trim()
  if (DONG_SUFFIX.test(content)) {
    return { text: text.slice(0, match.index).trim(), dong: content }
  }
  return { text, dong: null }
}

/**
 * PRODUCT_SPEC.md 7.3: 연속 공백 정리, 원본 보존, 정규화 주소, 지역 추출.
 * CLAUDE.md: 도로명주소 우선, 지번주소는 fallback. 마스킹된 주소는 별도 표시한다.
 */
export function normalizeAddress(input: {
  addressRoad: string | null
  addressLot: string | null
}): NormalizedAddress {
  const trimmedRoad = input.addressRoad?.trim()
  const raw = (trimmedRoad || input.addressLot?.trim() || "").replace(/\s+/g, " ")
  const isMasked = isMaskedValue(raw)
  const isRoadAddress = Boolean(trimmedRoad)

  const { text: withoutTrailingDong, dong: parenDong } = extractTrailingDongParen(raw)
  const normalized = withoutTrailingDong.replace(/\s+/g, " ").trim()

  const tokens = normalized.split(" ").filter(Boolean)
  const region = extractRegion(tokens)

  return {
    raw,
    normalized,
    isMasked,
    isRoadAddress,
    province: region.province,
    city: region.city,
    district: region.district,
    dong: parenDong ?? region.dong,
  }
}
