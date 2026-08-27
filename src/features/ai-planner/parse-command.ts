/**
 * 규칙 기반 한국어 명령 parser.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §30.5, §30.9
 *
 * §30.9: "`AI_API_KEY`가 없는 경우 핵심 기능을 막지 않는다."
 * 현재 이 프로젝트에는 생성형 AI 키가 없으므로 **이 parser가 유일하게 동작하는 경로**다.
 * 키가 생기면 LLM이 intent 추출을 맡되, 이 모듈은 fallback으로 계속 남는다.
 *
 * 순수함수다. DB·네트워크·시계에 의존하지 않는다.
 *
 * 이 parser는 **의도와 조건만** 뽑는다. 업체 사실·점수·순서는 절대 만들지 않는다(§30.2).
 * 지역명도 여기서 확정하지 않는다 — 문자열만 뽑고, 실제 행정구역 매핑은 region 서비스가 한다
 * (§30.4: "행정구역명은 문자열만으로 쿼리하지 말고 공식 행정구역 코드 매핑을 통해 정규화한다").
 */

export type PlannerIntent =
  | "RECOMMEND_BUSINESSES"
  | "MODIFY_SELECTION"
  | "BUILD_ROUTE"
  | "SET_ROUTE_DEFAULTS"
  | "UNKNOWN"

/** CLAUDE.md 사용자 지시: 추천 개수는 1~10개 사이에서 고른다(명세의 고정 5곳보다 우선). */
export const MIN_COUNT = 1
export const MAX_COUNT = 10
export const DEFAULT_COUNT = 5

/** §30.6 기본값 정책. 개수를 말하지 않으면 기본 5, 기간은 최근 90일. */
export const DEFAULT_OPENED_WITHIN_DAYS = 90

export type SelectionEdit =
  | { kind: "EXCLUDE_INDEX"; indexes: number[] }
  | { kind: "SELECT_INDEX"; indexes: number[] }
  | { kind: "SELECT_ALL" }
  | { kind: "REPLACE"; count: number; withCategory: string | null; requirePhone: boolean | null }

export type ParsedCommand = {
  intent: PlannerIntent
  /** 원문에서 뽑은 지역 표현. 행정구역 확정은 region 서비스가 한다. */
  regionText: string | null
  count: number | null
  /** 요청 개수가 1~10을 벗어나 보정된 경우 원래 값. 사용자에게 알려야 한다. */
  requestedCountBeforeClamp: number | null
  openedWithinDays: number | null
  /** 업종 키워드. `recommendation_rules`의 category와 대조해 해석한다. */
  categories: string[]
  minimumGrade: string | null
  /** `전화번호 없어도` = false(요구 안 함), `전화번호 있는` = true. 미언급은 null. */
  requirePhone: boolean | null
  selectionEdit: SelectionEdit | null
  /** 동선 관련 조건. 경로엔진에 넘길 값이며 여기서 계산하지 않는다. */
  route: {
    startFromCurrentLocation: boolean
    endByTime: string | null
    lastStopIndex: number | null
  } | null
}

/** `한/두/세…열`을 숫자로. §30.19가 "원미구 다섯 군데"를 요구한다. */
const KOREAN_NUMERALS: Record<string, number> = {
  한: 1, 하나: 1, 일: 1,
  두: 2, 둘: 2, 이: 2,
  세: 3, 셋: 3, 삼: 3,
  네: 4, 넷: 4, 사: 4,
  다섯: 5, 오: 5,
  여섯: 6, 육: 6,
  일곱: 7, 칠: 7,
  여덟: 8, 팔: 8,
  아홉: 9, 구: 9,
  열: 10, 십: 10,
}

/** 개수 단위. `곳·군데·개·개소·군데`를 모두 받는다. */
const COUNT_UNIT = "(?:곳|군데|개소|개)"

/**
 * 업종 키워드 -> 내부 카테고리.
 * 여기 목록은 **분류 힌트**일 뿐이고 실제 포함·제외 판정은 `recommendation_rules`가 한다(§9.2).
 * parser가 업종을 확정하면 규칙 테이블을 우회하게 되므로, 카테고리 이름만 넘긴다.
 */
const CATEGORY_KEYWORDS: [RegExp, string][] = [
  [/병원|의원|치과|한의원|피부과|안과|정형외과|소아과|이비인후과|의료/, "의료"],
  [/약국/, "약국"],
  [/학원|교습소|보습|공부방|영어|수학|코딩/, "교육"],
  [/필라테스|헬스|요가|피트니스|체육|골프|수영/, "운동"],
  [/미용|헤어|네일|피부관리|에스테틱|왁싱|뷰티/, "뷰티"],
  // 키워드는 `recommendation_rules`의 주거생활 항목과 맞춘다.
  // `세탁`·`빨래방`이 빠져 있어 "인천 세탁 5곳"이 업종 조건 없이 조회되던 것을 실제로 관측했다.
  [/인테리어|이사|청소|방역|줄눈|입주|주거|세탁|빨래방|정수기|보일러|에어컨/, "주거생활"],
  [/세무|법무|노무|행정사|보험|공인중개|부동산|회계/, "전문서비스"],
  [/발달센터|심리|언어|재활|방문요양|주간보호|돌봄/, "돌봄"],
]

export function parseKoreanCommand(input: string): ParsedCommand {
  const text = input.trim()

  const base: ParsedCommand = {
    intent: "UNKNOWN",
    regionText: null,
    count: null,
    requestedCountBeforeClamp: null,
    openedWithinDays: null,
    categories: [],
    minimumGrade: null,
    requirePhone: null,
    selectionEdit: null,
    route: null,
  }

  if (text === "") return base

  // ── 목록 수정을 먼저 본다. "3번 빼줘"에도 숫자가 있어 추천 요청으로 오인하기 쉽다.
  const selectionEdit = parseSelectionEdit(text)

  // ── 동선 요청
  const routeRequested = /동선|경로|코스|루트/.test(text) && /짜|만들|생성|해줘|시작/.test(text)
  const routeDefaults = parseRouteDefaults(text)

  const { count, requestedBeforeClamp } = parseCount(text)
  const openedWithinDays = parseOpenedWithinDays(text)
  const categories = parseCategories(text)
  const minimumGrade = parseGrade(text)
  const requirePhone = parsePhoneRequirement(text)
  const regionText = parseRegionText(text)

  if (selectionEdit) {
    return { ...base, intent: "MODIFY_SELECTION", selectionEdit, count, requestedCountBeforeClamp: requestedBeforeClamp }
  }

  if (routeRequested) {
    return { ...base, intent: "BUILD_ROUTE", route: routeDefaults, count, requestedCountBeforeClamp: requestedBeforeClamp }
  }

  // 동선 없이 출발지·종료시간만 말한 경우
  if (routeDefaults.startFromCurrentLocation || routeDefaults.endByTime !== null) {
    return { ...base, intent: "SET_ROUTE_DEFAULTS", route: routeDefaults }
  }

  const looksLikeRecommendation =
    regionText !== null ||
    count !== null ||
    categories.length > 0 ||
    openedWithinDays !== null ||
    minimumGrade !== null ||
    /추천|찾아|골라|보여|알려/.test(text)

  if (!looksLikeRecommendation) return base

  return {
    ...base,
    intent: "RECOMMEND_BUSINESSES",
    regionText,
    count,
    requestedCountBeforeClamp: requestedBeforeClamp,
    openedWithinDays,
    categories,
    minimumGrade,
    requirePhone,
  }
}

/**
 * 개수를 뽑고 1~10으로 맞춘다.
 * 범위를 벗어나면 조용히 자르지 않고 원래 값을 함께 돌려준다 —
 * 사용자가 "20곳"이라고 했는데 말없이 10곳만 주면 결과를 오해한다.
 */
function parseCount(text: string): { count: number | null; requestedBeforeClamp: number | null } {
  const numeric = text.match(new RegExp(`(\\d+)\\s*${COUNT_UNIT}`))
  if (numeric) return clampCount(Number(numeric[1]))

  const koreanPattern = Object.keys(KOREAN_NUMERALS).sort((a, b) => b.length - a.length).join("|")
  const korean = text.match(new RegExp(`(${koreanPattern})\\s*${COUNT_UNIT}`))
  if (korean) {
    const value = KOREAN_NUMERALS[korean[1]]
    if (value !== undefined) return clampCount(value)
  }

  return { count: null, requestedBeforeClamp: null }
}

function clampCount(value: number): { count: number; requestedBeforeClamp: number | null } {
  if (!Number.isFinite(value) || value < MIN_COUNT) {
    return { count: MIN_COUNT, requestedBeforeClamp: value }
  }
  if (value > MAX_COUNT) return { count: MAX_COUNT, requestedBeforeClamp: value }
  return { count: value, requestedBeforeClamp: null }
}

/** `최근 14일`, `한 달`, `90일 이내`, `일주일`. */
function parseOpenedWithinDays(text: string): number | null {
  const days = text.match(/(\d+)\s*일/)
  if (days) return Number(days[1])

  const weeks = text.match(/(\d+)\s*주/)
  if (weeks) return Number(weeks[1]) * 7

  const months = text.match(/(\d+)\s*(?:개월|달)/)
  if (months) return Number(months[1]) * 30

  if (/한\s*달|1개월/.test(text)) return 30
  if (/두\s*달|2개월/.test(text)) return 60
  if (/석\s*달|세\s*달|분기/.test(text)) return 90
  if (/일주일|한\s*주/.test(text)) return 7

  return null
}

function parseCategories(text: string): string[] {
  const found = new Set<string>()
  for (const [pattern, category] of CATEGORY_KEYWORDS) {
    if (pattern.test(text)) found.add(category)
  }
  return [...found]
}

/**
 * 교체 대상 업종을 고른다.
 *
 * "세무사는 빼고 학원으로 바꿔줘"에는 업종이 둘(세무사·학원) 나온다.
 * 교체해 **넣을** 것은 `~(으)로 바꿔` 바로 앞에 있는 쪽이다.
 * 키워드 목록 순서로 고르면 문장 어디에 있든 목록 뒤쪽 업종이 뽑혀 정반대가 된다
 * (세무사가 뽑혀 "세무사로 바꿔줘"가 되는 실제 오작동을 테스트로 잡았다).
 *
 * 그래서 동사 위치를 찾고, 그 앞에서 **가장 가까운** 업종 키워드를 쓴다.
 */
function parseReplacementCategory(text: string): string | null {
  const verb = text.match(/(?:으로|로)\s*(?:바꿔|교체|변경)/)
  const boundary = verb?.index ?? text.length

  let best: { category: string; position: number } | null = null

  for (const [pattern, category] of CATEGORY_KEYWORDS) {
    // 전역 검색으로 문장 안의 모든 등장 위치를 본다.
    const global = new RegExp(pattern.source, "g")
    let match: RegExpExecArray | null
    while ((match = global.exec(text)) !== null) {
      if (match.index >= boundary) break
      if (best === null || match.index > best.position) {
        best = { category, position: match.index }
      }
    }
  }

  return best?.category ?? null
}

/** `A등급만`, `A+ 이상`, `B등급 이상`. */
function parseGrade(text: string): string | null {
  if (/A\s*\+/i.test(text)) return "A_PLUS"
  if (/A\s*등급|A급/i.test(text)) return "A"
  if (/B\s*등급|B급/i.test(text)) return "B"
  return null
}

/**
 * §2.3·§9.4: 전화번호 없음은 제외 조건이 아니다.
 * "전화번호 없어도 괜찮으니"는 **전화를 요구하지 않는다**는 뜻이지 전화 없는 곳만 달라는 게 아니다.
 */
function parsePhoneRequirement(text: string): boolean | null {
  if (/전화(?:번호)?\s*없어도|전화\s*상관없/.test(text)) return false
  if (/전화(?:번호)?\s*(?:있는|있고|보유)/.test(text)) return true
  return null
}

function parseRouteDefaults(text: string): NonNullable<ParsedCommand["route"]> {
  const endMatch = text.match(/(?:오후|저녁)?\s*(\d{1,2})\s*시\s*(?:까지|이전|전에)/)
  let endByTime: string | null = null
  if (endMatch) {
    let hour = Number(endMatch[1])
    // "오후 5시"는 17시다. 오전/오후가 없고 1~8시면 업무 종료시각으로 보아 오후로 읽는다.
    if (/오후|저녁/.test(text) && hour < 12) hour += 12
    else if (!/오전/.test(text) && hour >= 1 && hour <= 8) hour += 12
    endByTime = `${String(hour).padStart(2, "0")}:00`
  }

  const lastMatch = text.match(/(\d+)\s*번(?:은|이)?\s*(?:마지막|끝)/)

  return {
    startFromCurrentLocation: /현재\s*위치|지금\s*위치|여기서/.test(text),
    endByTime,
    lastStopIndex: lastMatch ? Number(lastMatch[1]) : null,
  }
}

function parseSelectionEdit(text: string): SelectionEdit | null {
  if (/모두|전부|다\s*담아|전체\s*선택/.test(text)) return { kind: "SELECT_ALL" }

  // "3번 빼줘", "2번이랑 4번 제외"
  if (/빼|제외|삭제|없애/.test(text)) {
    const indexes = collectIndexes(text)
    if (indexes.length > 0) return { kind: "EXCLUDE_INDEX", indexes }
  }

  // "1번이랑 4번만 선택"
  if (/선택|담아|골라/.test(text)) {
    const indexes = collectIndexes(text)
    if (indexes.length > 0) return { kind: "SELECT_INDEX", indexes }
  }

  if (/교체|바꿔|변경/.test(text)) {
    const countMatch = text.match(new RegExp(`(\\d+)\\s*${COUNT_UNIT}`))
    return {
      kind: "REPLACE",
      count: countMatch ? Number(countMatch[1]) : 1,
      withCategory: parseReplacementCategory(text),
      requirePhone: parsePhoneRequirement(text),
    }
  }

  return null
}

/** "1번이랑 4번" -> [1, 4] */
function collectIndexes(text: string): number[] {
  const matches = [...text.matchAll(/(\d+)\s*번/g)].map((m) => Number(m[1]))
  return [...new Set(matches)].filter((n) => n >= 1)
}

/**
 * 지역 표현을 원문에서 뽑는다. **확정하지 않는다.**
 *
 * 행정구역 접미사(시/군/구/동)로 끝나는 토큰과, 그 앞의 광역지역명을 함께 모은다.
 * "중동 5곳"처럼 모호한 지역은 여기서 판단하지 않고 그대로 넘긴다 —
 * §30.19가 모호한 지역은 후보를 제시해 확인하라고 요구하므로, 판단은 region 서비스의 몫이다.
 */
function parseRegionText(text: string): string | null {
  // 개수·기간 표현을 먼저 제거해 "5곳"의 숫자가 지역으로 섞이지 않게 한다.
  const cleaned = text
    .replace(new RegExp(`\\d+\\s*${COUNT_UNIT}`, "g"), " ")
    .replace(/최근|이내|안에|생긴|신규|새로/g, " ")
    .replace(/\d+\s*(?:일|주|개월|달)/g, " ")

  const tokens = cleaned.split(/\s+/).filter(Boolean)
  const regionTokens: string[] = []

  for (const raw of tokens) {
    // 조사를 떼어낸다: "인천에서" -> "인천"
    const token = raw.replace(/(?:에서|에|의|은|는|이|가|로|으로|만)$/, "")
    if (token === "") continue

    if (/(?:시|군|구|동|읍|면)$/.test(token) && token.length >= 2) {
      regionTokens.push(token)
      continue
    }

    // 광역지역 단독 표기
    if (/^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|부천|전국)$/.test(token)) {
      regionTokens.push(token)
    }
  }

  return regionTokens.length > 0 ? regionTokens.join(" ") : null
}
