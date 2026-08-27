/**
 * `resolve_region` 도구.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §30.4, §30.8, §30.19
 *
 * parser가 뽑은 지역 **문자열**을 실제 행정구역으로 확정한다.
 * §30.4: "행정구역명은 문자열만으로 쿼리하지 말고 공식 행정구역 코드 매핑을 통해 정규화한다."
 *
 * 지켜야 할 두 가지 (§30.19):
 *   - 모호한 지역(`중동`)은 임의로 하나를 고르지 않고 후보를 돌려준다.
 *   - 존재하지 않는 지역은 비슷한 이름으로 보정하지 않는다.
 *
 * 매칭 로직 자체는 순수함수(`matchRegions`)로 분리해 DB 없이 테스트한다.
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import type { Database } from "@/types/supabase"

export type RegionRow = {
  code: string
  parentCode: string | null
  level: "COUNTRY" | "METRO" | "DISTRICT" | "TOWN"
  nameKo: string
  fullNameKo: string
  regionGroup: string
  active: boolean
  aliases: string[]
}

export type RegionCandidate = {
  code: string
  displayName: string
  level: RegionRow["level"]
  /** 개편 전 명칭으로 매칭된 경우. 사용자에게 현재 명칭을 알려줘야 한다. */
  matchedViaAlias: string | null
  active: boolean
}

export type RegionResolution = {
  /** 후보가 정확히 하나일 때만 채워진다. */
  resolved: RegionCandidate | null
  candidates: RegionCandidate[]
  confidence: number
  needsClarification: boolean
  /** 후보가 없을 때 사용자에게 보여줄 사유. 임의 보정 대신 이걸 쓴다. */
  notFoundReason: string | null
}

const EMPTY: RegionResolution = {
  resolved: null,
  candidates: [],
  confidence: 0,
  needsClarification: false,
  notFoundReason: null,
}

/**
 * 지역 문자열을 후보 목록과 대조한다. 순수함수다.
 *
 * 입력이 "부천 원미구"처럼 여러 토큰이면 **가장 좁은 단위**를 우선한다.
 * 사용자가 구까지 말했는데 시 전체를 돌려주면 결과가 수백 배로 불어난다.
 */
export function matchRegions(query: string, regions: readonly RegionRow[]): RegionResolution {
  const cleaned = query.trim().replace(/\s+/g, " ")
  if (cleaned === "") return EMPTY

  const tokens = cleaned.split(" ")

  // 토큰별로 매칭 후보를 모은다.
  const perToken = tokens.map((token) => ({ token, matches: findByName(token, regions) }))

  const narrowest = perToken.filter((entry) => entry.matches.length > 0).pop()
  if (!narrowest) {
    return {
      ...EMPTY,
      notFoundReason: `'${cleaned}'에 해당하는 행정구역을 찾지 못했습니다.`,
    }
  }

  let candidates = narrowest.matches

  // 앞 토큰이 상위 지역이면 그걸로 좁힌다. "부천 원미구"의 원미구는 하나뿐이지만
  // "인천 중구"처럼 같은 이름이 여러 시도에 있는 경우에 필요하다.
  const priorTokens = perToken.slice(0, perToken.indexOf(narrowest)).map((e) => e.token)
  if (priorTokens.length > 0 && candidates.length > 1) {
    const narrowed = candidates.filter((candidate) =>
      priorTokens.some((token) => candidate.displayName.includes(stripParticles(token))),
    )
    if (narrowed.length > 0) candidates = narrowed
  }

  // 활성 지역을 우선한다. 개편 전 명칭만 남은 경우에는 비활성도 후보로 둔다.
  const activeOnly = candidates.filter((c) => c.active)
  if (activeOnly.length > 0) candidates = activeOnly

  if (candidates.length === 1) {
    return {
      resolved: candidates[0],
      candidates,
      confidence: candidates[0].matchedViaAlias ? 0.8 : 1,
      needsClarification: false,
      notFoundReason: null,
    }
  }

  // §30.19: 모호하면 고르지 않고 확인을 요청한다.
  return {
    resolved: null,
    candidates,
    confidence: 0.5,
    needsClarification: true,
    notFoundReason: null,
  }
}

function findByName(rawToken: string, regions: readonly RegionRow[]): RegionCandidate[] {
  const token = stripParticles(rawToken)
  if (token === "") return []

  const results: RegionCandidate[] = []

  for (const region of regions) {
    if (region.nameKo === token) {
      results.push(toCandidate(region, null))
      continue
    }

    // "부천"으로 "부천시"를 찾는다. 사용자는 접미사를 자주 생략한다.
    if (region.nameKo === `${token}시` || region.nameKo === `${token}군` || region.nameKo === `${token}구`) {
      results.push(toCandidate(region, null))
      continue
    }

    const alias = region.aliases.find((value) => value === token)
    if (alias) results.push(toCandidate(region, alias))
  }

  return results
}

function toCandidate(region: RegionRow, matchedViaAlias: string | null): RegionCandidate {
  return {
    code: region.code,
    displayName: region.fullNameKo,
    level: region.level,
    matchedViaAlias,
    active: region.active,
  }
}

/** "인천에서" -> "인천". parser가 대부분 떼지만 사용자 입력이 직접 올 수도 있다. */
function stripParticles(token: string): string {
  return token.replace(/(?:에서|에게|에|의|은|는|이|가|로|으로|만|도)$/, "")
}

/** DB에서 지역 목록을 읽어 매칭한다. */
export async function resolveRegion(
  supabase: SupabaseClient<Database>,
  query: string,
): Promise<RegionResolution> {
  const { data, error } = await supabase
    .from("administrative_regions")
    .select("code, parent_code, level, name_ko, full_name_ko, region_group, active, aliases_json")

  if (error || !data) {
    return { ...EMPTY, notFoundReason: "행정구역 정보를 불러오지 못했습니다." }
  }

  const regions: RegionRow[] = data.map((row) => ({
    code: row.code,
    parentCode: row.parent_code,
    level: row.level,
    nameKo: row.name_ko,
    fullNameKo: row.full_name_ko,
    regionGroup: row.region_group,
    active: row.active,
    aliases: Array.isArray(row.aliases_json) ? (row.aliases_json as string[]) : [],
  }))

  return matchRegions(query, regions)
}

/**
 * 확정된 지역을 `businesses` 조회 조건으로 바꾼다.
 *
 * `full_name_ko`("경기 부천시 원미구")를 province/city/district로 되돌린다.
 * businesses에 저장된 형태와 같은 규칙으로 시드했기 때문에 이 분해가 성립한다.
 */
export function toBusinessFilter(candidate: RegionCandidate): {
  province: string | null
  city: string | null
  district: string | null
} {
  const parts = candidate.displayName.split(" ")

  return {
    province: parts[0] ?? null,
    city: parts[1] ?? null,
    district: parts[2] ?? null,
  }
}
