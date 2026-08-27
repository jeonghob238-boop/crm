/**
 * `search_recommendation_candidates` 도구.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §30.7 1단계, §30.8
 *
 * §30.8이 정한 계약:
 *   - 업체 DB만 조회한다
 *   - workspace 권한을 적용한다
 *   - 기존 추천엔진 결과를 쓴다 (여기서 점수를 새로 매기지 않는다)
 *   - 민감한 내부 메모는 모델에 전달하지 않는다
 *   - 필요한 필드만 반환한다
 *
 * §30.2: AI는 여기서 나온 것만 설명할 수 있다. 없는 업체를 만들 수 없다.
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import { rankCandidates, type RankableCandidate } from "./rank-candidates"
import { DEFAULT_COUNT, DEFAULT_OPENED_WITHIN_DAYS, MAX_COUNT, MIN_COUNT } from "./parse-command"
import type { Database } from "@/types/supabase"

/** §30.7이 정한 "추천점수 상위 30개를 가져온다". */
const CANDIDATE_POOL_SIZE = 30

export type CandidateSearchParams = {
  workspaceId: string
  province: string | null
  city: string | null
  district: string | null
  count: number
  openedWithinDays: number
  minimumGrade: "A" | "B" | "C" | null
  categories: string[]
  requirePhone: boolean | null
  /** 동선 단계에서만 true. 추천 단계에서 켜면 좌표 없는 업체가 전부 빠진다. */
  requireCoordinates?: boolean
  now?: Date
}

/**
 * AI에게 전달해도 되는 필드만 담는다.
 * 내부 메모(`activities.content`)·담당자·다음 행동 같은 값은 의도적으로 제외한다(§30.8).
 */
export type CandidateCard = {
  businessId: string
  name: string
  industry: string
  address: string
  phone: string | null
  grade: string
  score: number
  ageDays: number | null
  startDateBasis: string
  reasons: string[]
  latitude: number | null
  longitude: number | null
}

export type CandidateSearchResult = {
  cards: CandidateCard[]
  alternates: CandidateCard[]
  /** 적격 후보 총수. 5곳만 보여줘도 "42곳 중"을 표시할 수 있어야 한다(§11.1.3). */
  eligibleTotal: number
  /** §30.2 8번: 데이터가 오래됐으면 경고한다. */
  sourceLastSyncedAt: string | null
}

export async function searchRecommendationCandidates(
  supabase: SupabaseClient<Database>,
  params: CandidateSearchParams,
): Promise<CandidateSearchResult> {
  const now = params.now ?? new Date()
  const count = Math.max(MIN_COUNT, Math.min(MAX_COUNT, params.count || DEFAULT_COUNT))
  const withinDays = params.openedWithinDays || DEFAULT_OPENED_WITHIN_DAYS

  const openedSince = new Date(now.getTime() - withinDays * 86_400_000)
    .toISOString()
    .slice(0, 10)

  let query = supabase
    .from("businesses")
    // 한 줄 문자열 리터럴이어야 한다. `+`로 이어 붙이면 supabase-js가 컬럼 타입을 추론하지 못하고
    // 결과가 GenericStringError로 떨어진다.
    .select(
      "id, business_name, industry_name, address_raw, phone_raw, phone_normalized, grade, score, recommendation_grade, recommendation_score, recommendation_reasons, opened_at, business_start_date, start_date_basis, latitude, longitude, last_seen_at, updated_at",
      { count: "exact" },
    )
    .eq("workspace_id", params.workspaceId)
    .is("deleted_at", null)
    // §30.7 1단계: 방문금지·수신거부 제외
    .eq("do_not_call", false)
    // 제외업종은 채팅 요청만으로 되살릴 수 없다(§30.2 5번).
    .neq("grade", "EXCLUDED")

  if (params.province) query = query.eq("province", params.province)
  if (params.city) query = query.eq("city", params.city)
  if (params.district) query = query.eq("district", params.district)

  // 개업일 기준. business_start_date가 있으면 그쪽이 정확하지만 QDB 업체는 opened_at만 있다.
  query = query.or(
    `business_start_date.gte.${openedSince},and(business_start_date.is.null,opened_at.gte.${openedSince})`,
  )

  if (params.minimumGrade === "A") query = query.eq("grade", "A")
  else if (params.minimumGrade === "B") query = query.in("grade", ["A", "B"])

  if (params.categories.length > 0) query = query.in("industry_category", params.categories)

  // §2.3: 전화 없음은 제외 조건이 아니다. 사용자가 명시적으로 요구할 때만 건다.
  if (params.requirePhone === true) {
    query = query.not("phone_normalized", "is", null).eq("is_phone_masked", false)
  }

  if (params.requireCoordinates) {
    query = query.not("latitude", "is", null).not("longitude", "is", null)
  }

  const { data, error, count: eligibleTotal } = await query
    .order("score", { ascending: false })
    .limit(CANDIDATE_POOL_SIZE)

  if (error || !data) {
    return { cards: [], alternates: [], eligibleTotal: 0, sourceLastSyncedAt: null }
  }

  const rankable: RankableCandidate[] = data.map((row) => ({
    businessId: row.id,
    // 기존 추천엔진 결과를 그대로 쓴다. V2 점수가 있으면 그쪽이 정확하다.
    score: row.recommendation_score > 0 ? row.recommendation_score : row.score,
    grade: row.recommendation_score > 0 ? row.recommendation_grade : row.grade,
    ageDays: computeAgeDays(row.business_start_date ?? row.opened_at, now),
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    lastSeenAt: row.last_seen_at ?? row.updated_at,
  }))

  const ranked = rankCandidates(rankable, { count, now })
  const byId = new Map(data.map((row) => [row.id, row]))

  const toCard = (item: RankableCandidate): CandidateCard => {
    const row = byId.get(item.businessId)!
    return {
      businessId: row.id,
      name: row.business_name,
      industry: row.industry_name,
      address: row.address_raw,
      phone: row.phone_raw,
      grade: item.grade,
      score: item.score,
      ageDays: item.ageDays,
      startDateBasis: row.start_date_basis,
      reasons: extractReasons(row.recommendation_reasons),
      latitude: item.latitude,
      longitude: item.longitude,
    }
  }

  const sourceLastSyncedAt = data.reduce<string | null>((latest, row) => {
    const seen = row.last_seen_at
    if (!seen) return latest
    return latest === null || seen > latest ? seen : latest
  }, null)

  return {
    cards: ranked.selected.map(toCard),
    alternates: ranked.alternates.map(toCard),
    eligibleTotal: eligibleTotal ?? ranked.selected.length,
    sourceLastSyncedAt,
  }
}

function computeAgeDays(date: string | null, now: Date): number | null {
  if (!date) return null
  const parsed = Date.parse(`${date}T00:00:00.000Z`)
  if (Number.isNaN(parsed)) return null

  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const days = Math.floor((today - parsed) / 86_400_000)
  return days < 0 ? null : days
}

/** `recommendation_reasons`는 `[{label}]` 형태의 jsonb다. */
function extractReasons(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => (item && typeof item === "object" ? (item as { label?: unknown }).label : null))
    .filter((label): label is string => typeof label === "string")
}
