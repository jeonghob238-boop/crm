/**
 * 동일 업체 판정.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §8.4
 *
 * 우선순위:
 *   1. 같은 소스의 source_record_id
 *   2. 같은 인허가번호 + 같은 인허가 종류
 *   3. 사업자번호 hash
 *   4. 정규화 상호 + 도로명주소 건물번호 + 전화번호
 *   5. 정규화 상호 + 좌표 30m 이내 + 유사업종
 *
 * 1~3번은 식별자가 일치하므로 자동 병합한다.
 * 4~5번은 추정이라 confidence를 계산하고, 낮으면 `duplicate_review_queue`로 보낸다.
 *
 * 잘못된 병합은 되돌리기가 매우 어렵다 — 두 업체의 통화이력·방문일정이 한쪽으로 합쳐지면
 * 어느 활동이 어느 업체 것이었는지 복원할 수 없다. 그래서 애매하면 병합하지 않고 사람에게 넘긴다.
 *
 * 전부 순수함수다.
 */

export type MatchRule =
  | "SOURCE_RECORD_ID"
  | "PERMIT_NUMBER"
  | "BUSINESS_NUMBER_HASH"
  | "NAME_BUILDING_PHONE"
  | "NAME_PROXIMITY_CATEGORY"

export type MatchDecision = "AUTO_MERGE" | "REVIEW" | "NO_MATCH"

export type MatchResult = {
  decision: MatchDecision
  rule: MatchRule | null
  confidence: number
  candidateId: string | null
  evidence: Record<string, unknown>
}

/** 어느 소스에서 어떤 레코드로 확인됐는지. 소스코드까지 있어야 §8.4 1순위를 정확히 적용한다. */
export type SourceLink = {
  sourceCode: string
  sourceRecordId: string
}

/** 매칭 대상이 되는 기존 업체의 최소 형태. */
export type MatchCandidate = {
  id: string
  sourceLinks: readonly SourceLink[]
  permitNumber: string | null
  permitCategory: string | null
  businessNumberHash: string | null
  normalizedName: string
  normalizedAddress: string | null
  phoneNormalized: string | null
  latitude: number | null
  longitude: number | null
  categoryCode: string | null
}

export type MatchInput = {
  sourceCode: string
  sourceRecordId: string
  permitNumber: string | null
  permitCategory: string | null
  businessNumberHash: string | null
  normalizedName: string
  normalizedAddress: string | null
  phoneNormalized: string | null
  latitude: number | null
  longitude: number | null
  categoryCode: string | null
}

/**
 * 4~5번 규칙에서 이 값 이상이면 자동 병합한다.
 * 0.9는 "상호·건물번호·전화가 모두 맞은" 수준이라, 실무상 다른 업체일 가능성이 희박하다.
 */
export const AUTO_MERGE_CONFIDENCE = 0.9

/** §8.4 5번의 "좌표 30m 이내". */
export const PROXIMITY_METERS = 30

export function matchBusiness(
  input: MatchInput,
  candidates: readonly MatchCandidate[],
): MatchResult {
  // ── 1순위: 같은 소스의 같은 레코드. 소스가 보증하는 식별자라 의심의 여지가 없다.
  // 소스코드까지 비교한다. 서로 다른 소스가 우연히 같은 문자열 ID를 쓸 수 있다.
  const bySourceRecord = candidates.find((c) =>
    c.sourceLinks.some(
      (link) => link.sourceCode === input.sourceCode && link.sourceRecordId === input.sourceRecordId,
    ),
  )
  if (bySourceRecord) {
    return {
      decision: "AUTO_MERGE",
      rule: "SOURCE_RECORD_ID",
      confidence: 1,
      candidateId: bySourceRecord.id,
      evidence: { sourceRecordId: input.sourceRecordId },
    }
  }

  // ── 2순위: 인허가번호 + 인허가 종류.
  // 종류까지 같아야 하는 이유: 같은 건물의 서로 다른 인허가가 번호를 재사용하는 소스가 있다.
  if (input.permitNumber) {
    const byPermit = candidates.find(
      (c) =>
        c.permitNumber !== null &&
        c.permitNumber === input.permitNumber &&
        c.permitCategory === input.permitCategory,
    )
    if (byPermit) {
      return {
        decision: "AUTO_MERGE",
        rule: "PERMIT_NUMBER",
        confidence: 1,
        candidateId: byPermit.id,
        evidence: { permitNumber: input.permitNumber, permitCategory: input.permitCategory },
      }
    }
  }

  // ── 3순위: 사업자번호 hash.
  if (input.businessNumberHash) {
    const byBizNo = candidates.find((c) => c.businessNumberHash === input.businessNumberHash)
    if (byBizNo) {
      return {
        decision: "AUTO_MERGE",
        rule: "BUSINESS_NUMBER_HASH",
        confidence: 1,
        candidateId: byBizNo.id,
        evidence: { businessNumberHash: "matched" },
      }
    }
  }

  // ── 4~5순위: 추정 매칭. 가장 높은 confidence 하나만 고른다.
  let best: MatchResult | null = null

  for (const candidate of candidates) {
    const heuristic = scoreHeuristicMatch(input, candidate)
    if (heuristic && (best === null || heuristic.confidence > best.confidence)) {
      best = heuristic
    }
  }

  if (!best) {
    return { decision: "NO_MATCH", rule: null, confidence: 0, candidateId: null, evidence: {} }
  }

  return {
    ...best,
    decision: best.confidence >= AUTO_MERGE_CONFIDENCE ? "AUTO_MERGE" : "REVIEW",
  }
}

function scoreHeuristicMatch(input: MatchInput, candidate: MatchCandidate): MatchResult | null {
  // 상호가 다르면 4·5번 규칙은 아예 성립하지 않는다. 둘 다 상호 일치를 전제로 한다.
  if (input.normalizedName === "" || input.normalizedName !== candidate.normalizedName) return null

  /**
   * 같은 소스가 이 후보에 다른 레코드 ID를 이미 붙여 뒀다면, **소스 자신이 둘을 별개 기관으로
   * 보고 있다**는 뜻이다. 예컨대 HIRA가 같은 건물에 요양기호를 둘 발급했다면 실제로 두 기관이다.
   * 상호·건물·전화가 같아 보여도(대표번호 공유, 상호 동일) 자동 병합하면 두 기관의 통화이력과
   * 방문일정이 한쪽으로 합쳐지고, 그건 되돌릴 수 없다.
   * 이 경우 추정 매칭의 확신을 자동병합 문턱 아래로 낮춰 반드시 사람이 보게 한다.
   */
  const sourceSaysDistinct = candidate.sourceLinks.some(
    (link) => link.sourceCode === input.sourceCode && link.sourceRecordId !== input.sourceRecordId,
  )

  // ── 4순위: 정규화 상호 + 도로명주소 건물번호 + 전화번호
  const inputBuilding = extractBuildingNumber(input.normalizedAddress)
  const candidateBuilding = extractBuildingNumber(candidate.normalizedAddress)
  const buildingMatches =
    inputBuilding !== null && candidateBuilding !== null && inputBuilding === candidateBuilding

  const phoneMatches =
    input.phoneNormalized !== null &&
    candidate.phoneNormalized !== null &&
    input.phoneNormalized === candidate.phoneNormalized

  if (buildingMatches && phoneMatches) {
    return {
      decision: sourceSaysDistinct ? "REVIEW" : "AUTO_MERGE",
      rule: "NAME_BUILDING_PHONE",
      confidence: sourceSaysDistinct ? 0.7 : 0.95,
      candidateId: candidate.id,
      evidence: {
        name: input.normalizedName,
        building: inputBuilding,
        phone: "matched",
        sourceSaysDistinct,
      },
    }
  }

  // 건물번호만 맞고 전화가 없으면 확신이 떨어진다. 프랜차이즈 지점이 같은 상가에
  // 두 곳 있는 경우가 실제로 있다 — 사람이 봐야 한다.
  if (buildingMatches) {
    return {
      decision: "REVIEW",
      rule: "NAME_BUILDING_PHONE",
      confidence: 0.75,
      candidateId: candidate.id,
      evidence: { name: input.normalizedName, building: inputBuilding, phone: "unknown" },
    }
  }

  // ── 5순위: 정규화 상호 + 좌표 30m 이내 + 유사업종
  const distance = haversineMeters(input, candidate)
  if (distance !== null && distance <= PROXIMITY_METERS) {
    const categoryMatches =
      input.categoryCode !== null && input.categoryCode === candidate.categoryCode

    // 업종까지 같으면 꽤 확실하지만, 좌표는 소스마다 오차가 있어 자동병합 문턱은 넘기지 않는다.
    return {
      decision: "REVIEW",
      rule: "NAME_PROXIMITY_CATEGORY",
      confidence: categoryMatches ? 0.85 : 0.6,
      candidateId: candidate.id,
      evidence: {
        name: input.normalizedName,
        distanceMeters: Math.round(distance),
        categoryMatches,
      },
    }
  }

  return null
}

/**
 * 도로명주소에서 건물번호를 뽑는다. "상동로 100" -> "100", "길주로 42-5" -> "42-5".
 *
 * 도로명 뒤의 첫 숫자 토큰만 본다. 층·호수("3층", "201호")까지 넣으면
 * 같은 건물의 다른 층을 다른 업체로 보게 되는데, §8.4 4번이 말하는 "건물주소"는 건물 단위다.
 */
export function extractBuildingNumber(address: string | null): string | null {
  if (!address) return null

  // 도로명 접미사(로/길) 다음에 오는 숫자[-숫자]를 찾는다.
  const match = address.match(/(?:로|길)\s*(\d+(?:-\d+)?)/)
  if (match) return match[1]

  return null
}

/** 두 좌표 사이 거리(미터). 좌표가 없으면 null. */
export function haversineMeters(
  a: { latitude: number | null; longitude: number | null },
  b: { latitude: number | null; longitude: number | null },
): number | null {
  if (a.latitude === null || a.longitude === null || b.latitude === null || b.longitude === null) {
    return null
  }

  const R = 6_371_000
  const toRad = (deg: number) => (deg * Math.PI) / 180

  const dLat = toRad(b.latitude - a.latitude)
  const dLon = toRad(b.longitude - a.longitude)
  const lat1 = toRad(a.latitude)
  const lat2 = toRad(b.latitude)

  const h =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2)

  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}
