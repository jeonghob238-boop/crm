import { describe, expect, it } from "vitest"

import {
  isProtectedCandidate,
  rankCandidates,
  WEIGHTS,
  type RankableCandidate,
} from "@/features/ai-planner/rank-candidates"

const NOW = new Date("2026-08-27T09:00:00.000Z")

function candidate(overrides: Partial<RankableCandidate> & Pick<RankableCandidate, "businessId">): RankableCandidate {
  return {
    score: 70,
    grade: "B",
    ageDays: 40,
    latitude: null,
    longitude: null,
    lastSeenAt: NOW.toISOString(),
    ...overrides,
  }
}

describe("§30.7 가중치", () => {
  it("네 항의 합이 1이다", () => {
    const total = WEIGHTS.score + WEIGHTS.freshness + WEIGHTS.cluster + WEIGHTS.recency
    expect(total).toBeCloseTo(1, 10)
  })

  it("명세가 정한 값 그대로다", () => {
    expect(WEIGHTS.score).toBe(0.7)
    expect(WEIGHTS.freshness).toBe(0.1)
    expect(WEIGHTS.cluster).toBe(0.15)
    expect(WEIGHTS.recency).toBe(0.05)
  })
})

describe("기본 정렬", () => {
  it("추천점수가 높은 쪽이 먼저 온다", () => {
    const result = rankCandidates(
      [candidate({ businessId: "low", score: 60 }), candidate({ businessId: "high", score: 95 })],
      { count: 2, now: NOW },
    )

    expect(result.selected[0].businessId).toBe("high")
  })

  it("점수가 같으면 신규성이 앞선다", () => {
    const result = rankCandidates(
      [
        candidate({ businessId: "old", score: 80, ageDays: 150 }),
        candidate({ businessId: "new", score: 80, ageDays: 5 }),
      ],
      { count: 2, now: NOW },
    )

    expect(result.selected[0].businessId).toBe("new")
  })

  it("요청 개수만큼만 선정한다", () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      candidate({ businessId: `b${i}`, score: 90 - i }),
    )

    expect(rankCandidates(many, { count: 3, now: NOW }).selected).toHaveLength(3)
    expect(rankCandidates(many, { count: 10, now: NOW }).selected).toHaveLength(10)
  })

  it("1~10 어느 개수든 처리한다", () => {
    const many = Array.from({ length: 30 }, (_, i) => candidate({ businessId: `b${i}`, score: 90 - i }))

    for (let n = 1; n <= 10; n++) {
      expect(rankCandidates(many, { count: n, now: NOW }).selected).toHaveLength(n)
    }
  })

  it("후보보다 많이 요청해도 있는 만큼만 준다", () => {
    const result = rankCandidates([candidate({ businessId: "only" })], { count: 5, now: NOW })
    expect(result.selected).toHaveLength(1)
  })

  it("후보가 없으면 빈 결과다", () => {
    expect(rankCandidates([], { count: 5, now: NOW }).selected).toHaveLength(0)
  })
})

describe("§30.7 5번 차순위 보관", () => {
  it("선정되지 않은 후보를 alternates로 남긴다", () => {
    const many = Array.from({ length: 12 }, (_, i) => candidate({ businessId: `b${i}`, score: 90 - i }))

    const result = rankCandidates(many, { count: 5, now: NOW })

    expect(result.selected).toHaveLength(5)
    expect(result.alternates.length).toBeGreaterThan(0)
    // 교체 대상이므로 선정목록과 겹치면 안 된다.
    const selectedIds = new Set(result.selected.map((c) => c.businessId))
    expect(result.alternates.every((c) => !selectedIds.has(c.businessId))).toBe(true)
  })
})

describe("§30.7 군집성", () => {
  it("가까이 몰린 후보가 멀리 떨어진 후보보다 유리하다", () => {
    // 같은 점수·신규성인데 위치만 다르다.
    const cluster = [
      candidate({ businessId: "c1", latitude: 37.5, longitude: 126.78 }),
      candidate({ businessId: "c2", latitude: 37.501, longitude: 126.781 }),
      candidate({ businessId: "c3", latitude: 37.502, longitude: 126.782 }),
    ]
    const faraway = candidate({ businessId: "far", latitude: 35.1, longitude: 129.0 })

    const result = rankCandidates([...cluster, faraway], { count: 4, now: NOW })
    const far = result.selected.find((c) => c.businessId === "far")!
    const near = result.selected.find((c) => c.businessId === "c2")!

    expect(near.breakdown.clusterTerm).toBeGreaterThan(far.breakdown.clusterTerm)
  })

  it("좌표가 없으면 모든 후보의 군집성이 동일하게 0이다", () => {
    // 현재 QDB 업체 10만 건이 이 상태다. 특정 후보만 불리해지면 안 된다.
    const result = rankCandidates(
      [candidate({ businessId: "a" }), candidate({ businessId: "b" })],
      { count: 2, now: NOW },
    )

    expect(result.selected.every((c) => c.breakdown.clusterTerm === 0)).toBe(true)
  })

  it("좌표 없는 후보도 추천에서 제외되지 않는다", () => {
    // 좌표를 필수로 하면 부천 추천이 0건이 된다.
    const result = rankCandidates([candidate({ businessId: "no-coords", score: 88 })], {
      count: 5,
      now: NOW,
    })

    expect(result.selected).toHaveLength(1)
  })
})

describe("§30.7 다양성 규칙", () => {
  it("A+ 또는 개업 14일 이내를 보호 대상으로 본다", () => {
    expect(isProtectedCandidate(candidate({ businessId: "x", grade: "A_PLUS", ageDays: 200 }))).toBe(true)
    expect(isProtectedCandidate(candidate({ businessId: "x", grade: "C", ageDays: 10 }))).toBe(true)
    expect(isProtectedCandidate(candidate({ businessId: "x", grade: "B", ageDays: 60 }))).toBe(false)
  })

  it("보호 대상이 거리 때문에 통째로 빠지지 않는다", () => {
    // 몰려 있지만 점수가 평범한 후보 다섯 + 멀리 있는 신규 A+ 하나.
    const clustered = Array.from({ length: 5 }, (_, i) =>
      candidate({
        businessId: `near${i}`,
        score: 75,
        grade: "B",
        ageDays: 80,
        latitude: 37.5 + i * 0.001,
        longitude: 126.78,
      }),
    )
    const lonelyNew = candidate({
      businessId: "lonely-new",
      score: 74,
      grade: "A_PLUS",
      ageDays: 3,
      latitude: 37.9,
      longitude: 127.2,
    })

    const result = rankCandidates([...clustered, lonelyNew], { count: 5, now: NOW })

    expect(result.selected.some((c) => c.businessId === "lonely-new")).toBe(true)
  })

  it("보호 대상이 이미 선정돼 있으면 억지로 바꾸지 않는다", () => {
    const items = [
      candidate({ businessId: "protected-top", score: 95, grade: "A_PLUS", ageDays: 2 }),
      candidate({ businessId: "b", score: 80 }),
      candidate({ businessId: "protected-low", score: 40, grade: "A_PLUS", ageDays: 1 }),
    ]

    const result = rankCandidates(items, { count: 2, now: NOW })

    expect(result.selected.map((c) => c.businessId)).toContain("protected-top")
    expect(result.selected).toHaveLength(2)
  })
})

describe("데이터 최신성", () => {
  it("최근 확인된 업체가 오래된 업체보다 유리하다", () => {
    const recent = candidate({ businessId: "recent", lastSeenAt: NOW.toISOString() })
    const stale = candidate({
      businessId: "stale",
      lastSeenAt: new Date(NOW.getTime() - 120 * 86_400_000).toISOString(),
    })

    const result = rankCandidates([recent, stale], { count: 2, now: NOW })
    const r = result.selected.find((c) => c.businessId === "recent")!
    const s = result.selected.find((c) => c.businessId === "stale")!

    expect(r.breakdown.recencyTerm).toBeGreaterThan(s.breakdown.recencyTerm)
  })

  it("확인 시각을 모르면 중립값을 준다", () => {
    const result = rankCandidates([candidate({ businessId: "unknown", lastSeenAt: null })], {
      count: 1,
      now: NOW,
    })

    expect(result.selected[0].breakdown.recencyTerm).toBeCloseTo(0.5 * WEIGHTS.recency, 6)
  })
})

describe("§30.2 AI가 점수를 만들지 않는다", () => {
  it("입력 추천점수를 그대로 반영하고 새로 만들지 않는다", () => {
    // 이 모듈은 정렬만 한다. score는 기존 100점 추천엔진의 결과다.
    const result = rankCandidates([candidate({ businessId: "a", score: 88 })], { count: 1, now: NOW })

    expect(result.selected[0].score).toBe(88)
  })
})
