/**
 * 추천 후보 선정 2단계 — 추천가치와 군집성 동시 최적화.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §30.7
 *
 * §30.7의 공식을 그대로 옮긴다.
 *
 *   candidate_value =
 *     기존 추천점수 × 0.70
 *     + 신규성 보정 × 0.10
 *     + 다른 후보와의 군집성 × 0.15
 *     + 데이터 최신성 × 0.05
 *
 * "단순히 추천점수 상위 N곳만 자르면 서로 멀리 떨어질 수 있다"가 이 단계의 존재 이유다.
 *
 * ── 좌표에 관한 현실 ─────────────────────────────────────────────
 * §30.7 1단계는 "주소와 좌표가 유효함"을 적격 조건으로 둔다. 그러나 현재 DB의 업체
 * 102,434건 중 좌표가 있는 것은 11건(HIRA 수집분)뿐이고 나머지 QDB 업로드분은 좌표가 없다.
 * 이 조건을 그대로 적용하면 부천 추천 결과가 0건이 된다.
 *
 * 그래서 좌표는 **동선 단계에서만** 필수로 다루고, 추천 단계에서는 없어도 후보로 남긴다.
 * 좌표가 없으면 군집성 항은 모든 후보에게 동일하게 0이 되어 순위를 왜곡하지 않고,
 * 사실상 점수·신규성·최신성으로만 정렬된다. 지오코딩이 붙으면 자동으로 군집성이 살아난다.
 * ────────────────────────────────────────────────────────────
 *
 * 순수함수다.
 */

import { haversineMeters } from "@/features/public-data/identity-match"

export type RankableCandidate = {
  businessId: string
  /** 기존 100점 추천엔진의 결과. LLM이 매기지 않는다(§30.2). */
  score: number
  grade: string
  /** 기준일로부터 경과일. 없으면 null. */
  ageDays: number | null
  latitude: number | null
  longitude: number | null
  /** 마지막으로 소스에서 확인한 시각. 데이터 최신성 항에 쓴다. */
  lastSeenAt: string | null
}

export type RankedCandidate = RankableCandidate & {
  candidateValue: number
  breakdown: {
    scoreTerm: number
    freshnessTerm: number
    clusterTerm: number
    recencyTerm: number
  }
  /** §30.7 마지막 문단의 다양성 규칙으로 보호된 후보인지. */
  protectedByDiversityRule: boolean
}

export const WEIGHTS = {
  score: 0.7,
  freshness: 0.1,
  cluster: 0.15,
  recency: 0.05,
} as const

/**
 * §30.7: "신규 1등 업체가 조금 멀다는 이유만으로 무조건 빠지지 않게
 * `A+ 또는 개업 14일 이내`는 후보 다양성 규칙을 둔다."
 */
export function isProtectedCandidate(candidate: RankableCandidate): boolean {
  if (candidate.grade === "A_PLUS") return true
  return candidate.ageDays !== null && candidate.ageDays <= 14
}

export type RankOptions = {
  /** 최종 선정 개수. 사용자가 1~10에서 고른다. */
  count: number
  now?: Date
}

export type RankResult = {
  selected: RankedCandidate[]
  /** §30.7 5번: 차순위를 저장해 두고 `교체` 요청에 쓴다. */
  alternates: RankedCandidate[]
}

export function rankCandidates(
  candidates: readonly RankableCandidate[],
  options: RankOptions,
): RankResult {
  const now = options.now ?? new Date()
  if (candidates.length === 0) return { selected: [], alternates: [] }

  const scored = candidates.map((candidate) => {
    const scoreTerm = clamp01(candidate.score / 100) * WEIGHTS.score
    const freshnessTerm = freshnessValue(candidate.ageDays) * WEIGHTS.freshness
    const clusterTerm = clusterValue(candidate, candidates) * WEIGHTS.cluster
    const recencyTerm = recencyValue(candidate.lastSeenAt, now) * WEIGHTS.recency

    return {
      ...candidate,
      candidateValue: (scoreTerm + freshnessTerm + clusterTerm + recencyTerm) * 100,
      breakdown: { scoreTerm, freshnessTerm, clusterTerm, recencyTerm },
      protectedByDiversityRule: isProtectedCandidate(candidate),
    }
  })

  scored.sort((a, b) => b.candidateValue - a.candidateValue)

  const count = Math.max(0, Math.min(options.count, scored.length))
  const selected = scored.slice(0, count)
  const rest = scored.slice(count)

  // 다양성 규칙: 보호 대상이 잘렸는데 선정목록에 보호 대상이 없다면 가장 낮은 것과 바꾼다.
  // 신규성 최상위 업체가 거리 때문에 통째로 사라지는 것을 막는다.
  const droppedProtected = rest.filter((c) => c.protectedByDiversityRule)
  if (count > 0 && droppedProtected.length > 0 && !selected.some((c) => c.protectedByDiversityRule)) {
    const promoted = droppedProtected[0]
    const demoted = selected[selected.length - 1]

    selected[selected.length - 1] = promoted
    const promotedIndex = rest.indexOf(promoted)
    rest.splice(promotedIndex, 1, demoted)
    selected.sort((a, b) => b.candidateValue - a.candidateValue)
  }

  return { selected, alternates: rest.slice(0, 10) }
}

/** 경과일을 0~1로. §8.3의 신규 구간과 같은 경계를 쓴다. */
function freshnessValue(ageDays: number | null): number {
  if (ageDays === null || ageDays < 0) return 0
  if (ageDays <= 14) return 1
  if (ageDays <= 30) return 0.85
  if (ageDays <= 60) return 0.65
  if (ageDays <= 90) return 0.5
  if (ageDays <= 180) return 0.25
  return 0
}

/**
 * 다른 후보들과 얼마나 몰려 있는지를 0~1로.
 *
 * 좌표가 없으면 0을 준다. 모든 후보가 같은 값을 받으므로 순위에 영향을 주지 않는다 —
 * 특정 후보만 불리해지지 않는다는 뜻이라, 지오코딩 전에도 결과가 왜곡되지 않는다.
 */
function clusterValue(
  candidate: RankableCandidate,
  all: readonly RankableCandidate[],
): number {
  if (candidate.latitude === null || candidate.longitude === null) return 0

  // 2km 이내면 하루 동선에 무리 없이 묶인다. 그 이상은 가치가 급격히 떨어진다.
  const CLUSTER_RADIUS_METERS = 2000

  /**
   * 이웃**마다** 0~1 값을 먼저 내고 그 다음 평균을 낸다. 순서가 중요하다.
   *
   * 거리를 먼저 평균 내면 아주 먼 후보 하나가 평균을 통째로 망가뜨려,
   * 실제로는 바짝 붙어 있는 후보까지 군집성 0을 받는다.
   * (부산에 있는 후보 하나 때문에 부천에 몰린 세 곳이 전부 0이 되는 것을 테스트로 잡았다.)
   * 이웃별로 환산하면 먼 이웃은 0을 기여할 뿐 다른 이웃의 기여를 깎지 않는다.
   */
  const values: number[] = []
  for (const other of all) {
    if (other.businessId === candidate.businessId) continue
    const meters = haversineMeters(candidate, other)
    if (meters === null) continue
    values.push(clamp01(1 - meters / (CLUSTER_RADIUS_METERS * 2)))
  }

  if (values.length === 0) return 0

  // 가까운 이웃 몇 곳만 본다. 하루 동선은 어차피 5~12곳이라 전부 볼 필요가 없다.
  values.sort((a, b) => b - a)
  const neighbours = values.slice(0, Math.min(4, values.length))

  return neighbours.reduce((sum, value) => sum + value, 0) / neighbours.length
}

/** 마지막 확인 시각이 오래됐으면 낮은 값. §30.2 8번의 "오래된 데이터" 경고와 같은 관심사다. */
function recencyValue(lastSeenAt: string | null, now: Date): number {
  if (!lastSeenAt) return 0.5

  const seen = Date.parse(lastSeenAt)
  if (Number.isNaN(seen)) return 0.5

  const days = (now.getTime() - seen) / 86_400_000
  if (days <= 1) return 1
  if (days <= 7) return 0.8
  if (days <= 30) return 0.5
  return 0.2
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}
