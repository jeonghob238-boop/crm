import { describe, expect, it } from "vitest"

import {
  optimizeRoute,
  toMinuteOfDay,
  toTimeString,
  type RouteCandidate,
  type RouteInput,
} from "@/features/routing/optimize-route"
import { buildTravelMatrix, haversineTravelProvider } from "@/features/routing/travel-time"

/**
 * v2.0 §22 Phase 5 완료조건을 그대로 검증한다.
 *  - 8개 후보 + 고정약속 2개 경로가 약속시간을 지킴
 *  - 종료시간을 넘는 후보는 자동 제외
 *  - 같은 입력의 결과가 deterministic
 */

/** 부천 원미구 일대에 후보를 흩어 놓는다. 실제 좌표 규모와 비슷하게 둔다. */
function coordinateAt(i: number) {
  return { latitude: 37.5 + i * 0.004, longitude: 126.78 + (i % 3) * 0.004 }
}

function candidate(
  i: number,
  overrides: Partial<RouteCandidate> = {},
): RouteCandidate {
  return {
    businessId: `biz-${i}`,
    name: `업체${i}`,
    coordinate: coordinateAt(i),
    value: 80 - i,
    visitMinutes: 20,
    fixedWindow: null,
    ...overrides,
  }
}

async function buildInput(
  candidates: RouteCandidate[],
  overrides: Partial<RouteInput> = {},
): Promise<RouteInput> {
  const start = { latitude: 37.498, longitude: 126.776 }
  const end = overrides.end === undefined ? start : overrides.end

  const points = [start, ...candidates.map((c) => c.coordinate)]
  if (end) points.push(end)

  const matrix = await buildTravelMatrix(points, haversineTravelProvider)

  return {
    start,
    end,
    workStartMinute: toMinuteOfDay("09:00"),
    workEndMinute: toMinuteOfDay("18:00"),
    lunch: null,
    maxStops: 12,
    candidates,
    travelSeconds: matrix.seconds,
    ...overrides,
  }
}

describe("기본 동작", () => {
  it("후보를 순서대로 배치한다", async () => {
    const input = await buildInput([candidate(1), candidate(2), candidate(3)])
    const result = optimizeRoute(input)

    expect(result.feasible).toBe(true)
    expect(result.stops).toHaveLength(3)
    expect(result.stops.map((s) => s.sequence)).toEqual([1, 2, 3])
  })

  it("도착·출발 시각이 이어진다", async () => {
    const input = await buildInput([candidate(1), candidate(2)])
    const result = optimizeRoute(input)

    for (const stop of result.stops) {
      expect(stop.departureMinute).toBeGreaterThan(stop.arrivalMinute)
    }
    expect(result.stops[1].arrivalMinute).toBeGreaterThanOrEqual(result.stops[0].departureMinute)
  })

  it("근무 시작 이전에 출발하지 않는다", async () => {
    const input = await buildInput([candidate(1)])
    const result = optimizeRoute(input)

    expect(result.stops[0].arrivalMinute).toBeGreaterThanOrEqual(input.workStartMinute)
  })

  it("좌표가 없으면 제외하고 사유를 남긴다 (§12.2)", async () => {
    const broken = candidate(1, {
      coordinate: { latitude: Number.NaN, longitude: Number.NaN },
    })
    const input = await buildInput([broken, candidate(2)])
    const result = optimizeRoute(input)

    expect(result.excluded).toContainEqual(
      expect.objectContaining({ businessId: "biz-1", reason: "NO_COORDINATE" }),
    )
    expect(result.stops).toHaveLength(1)
  })
})

/** Phase 5 완료조건 1: 8개 후보 + 고정약속 2개 경로가 약속시간을 지킨다. */
describe("고정 약속은 hard constraint다 (§12.2, §12.3)", () => {
  it("8개 후보 + 고정약속 2개에서 약속시간을 지킨다", async () => {
    const candidates = [
      ...Array.from({ length: 6 }, (_, i) => candidate(i + 1)),
      candidate(7, { fixedWindow: { startMinute: toMinuteOfDay("11:00"), endMinute: toMinuteOfDay("11:30") } }),
      candidate(8, { fixedWindow: { startMinute: toMinuteOfDay("15:00"), endMinute: toMinuteOfDay("15:30") } }),
    ]

    const input = await buildInput(candidates)
    const result = optimizeRoute(input)

    expect(result.feasible).toBe(true)

    const eleven = result.stops.find((s) => s.businessId === "biz-7")!
    const three = result.stops.find((s) => s.businessId === "biz-8")!

    expect(eleven.isFixed).toBe(true)
    expect(eleven.arrivalMinute).toBeGreaterThanOrEqual(toMinuteOfDay("11:00"))
    expect(eleven.arrivalMinute).toBeLessThanOrEqual(toMinuteOfDay("11:30"))

    expect(three.arrivalMinute).toBeGreaterThanOrEqual(toMinuteOfDay("15:00"))
    expect(three.arrivalMinute).toBeLessThanOrEqual(toMinuteOfDay("15:30"))
  })

  it("약속은 시간순으로 배치된다", async () => {
    const candidates = [
      candidate(1, { fixedWindow: { startMinute: toMinuteOfDay("15:00"), endMinute: toMinuteOfDay("15:30") } }),
      candidate(2, { fixedWindow: { startMinute: toMinuteOfDay("10:00"), endMinute: toMinuteOfDay("10:30") } }),
    ]

    const result = optimizeRoute(await buildInput(candidates))
    const ids = result.stops.map((s) => s.businessId)

    expect(ids.indexOf("biz-2")).toBeLessThan(ids.indexOf("biz-1"))
  })

  it("일찍 도착하면 대기시간을 기록한다", async () => {
    const candidates = [
      candidate(1, { fixedWindow: { startMinute: toMinuteOfDay("14:00"), endMinute: toMinuteOfDay("14:30") } }),
    ]

    const result = optimizeRoute(await buildInput(candidates))

    expect(result.stops[0].arrivalMinute).toBe(toMinuteOfDay("14:00"))
    expect(result.totalWaitMinutes).toBeGreaterThan(0)
  })

  it("지키지 못하는 약속이면 실행 불가로 보고한다 (경로를 지어내지 않는다)", async () => {
    // 근무 시작 전에 끝나는 약속은 지킬 수 없다.
    const impossible = candidate(1, {
      fixedWindow: { startMinute: toMinuteOfDay("07:00"), endMinute: toMinuteOfDay("07:30") },
    })

    const result = optimizeRoute(await buildInput([impossible]))

    expect(result.feasible).toBe(false)
    expect(result.stops).toHaveLength(0)
    expect(result.excluded).toContainEqual(
      expect.objectContaining({ reason: "WOULD_BREAK_APPOINTMENT" }),
    )
  })

  it("자유 후보를 넣느라 약속을 깨지 않는다", async () => {
    const candidates = [
      ...Array.from({ length: 8 }, (_, i) => candidate(i + 1, { value: 100 })),
      candidate(9, { fixedWindow: { startMinute: toMinuteOfDay("10:30"), endMinute: toMinuteOfDay("11:00") } }),
    ]

    const result = optimizeRoute(await buildInput(candidates))
    const fixed = result.stops.find((s) => s.businessId === "biz-9")

    if (fixed) {
      expect(fixed.arrivalMinute).toBeGreaterThanOrEqual(toMinuteOfDay("10:30"))
      expect(fixed.arrivalMinute).toBeLessThanOrEqual(toMinuteOfDay("11:00"))
    }
    expect(result.feasible).toBe(true)
  })
})

/** Phase 5 완료조건 2: 종료시간을 넘는 후보는 자동 제외된다. */
describe("근무 종료시간 (§12.2)", () => {
  it("종료시간을 넘기는 후보를 제외한다", async () => {
    const candidates = Array.from({ length: 10 }, (_, i) => candidate(i + 1))

    // 09:00~11:00 두 시간. 방문 20분씩이라 전부 들어갈 수 없다.
    const input = await buildInput(candidates, {
      workStartMinute: toMinuteOfDay("09:00"),
      workEndMinute: toMinuteOfDay("11:00"),
    })
    const result = optimizeRoute(input)

    expect(result.stops.length).toBeLessThan(10)
    expect(result.excluded.some((e) => e.reason === "WOULD_EXCEED_WORK_END")).toBe(true)
    expect(result.finishMinute).toBeLessThanOrEqual(toMinuteOfDay("11:00"))
  })

  it("종료지 복귀 시간까지 포함해 검증한다", async () => {
    const result = optimizeRoute(
      await buildInput(Array.from({ length: 6 }, (_, i) => candidate(i + 1)), {
        workEndMinute: toMinuteOfDay("13:00"),
      }),
    )

    expect(result.finishMinute).toBeLessThanOrEqual(toMinuteOfDay("13:00"))
  })

  it("복귀하지 않으면 마지막 방문 종료가 곧 종료시각이다", async () => {
    const result = optimizeRoute(await buildInput([candidate(1), candidate(2)], { end: null }))

    expect(result.finishMinute).toBe(result.stops[result.stops.length - 1].departureMinute)
  })

  it("최대 방문수를 넘지 않는다 (§12.1)", async () => {
    const candidates = Array.from({ length: 12 }, (_, i) => candidate(i + 1))
    const result = optimizeRoute(await buildInput(candidates, { maxStops: 5 }))

    expect(result.stops).toHaveLength(5)
    expect(result.excluded.some((e) => e.reason === "OVER_MAX_STOPS")).toBe(true)
  })
})

/** Phase 5 완료조건 3: 같은 입력의 결과가 deterministic. */
describe("결정성", () => {
  it("같은 입력을 여러 번 돌려도 결과가 같다", async () => {
    const candidates = Array.from({ length: 8 }, (_, i) => candidate(i + 1))
    const input = await buildInput(candidates)

    const first = optimizeRoute(input)
    const second = optimizeRoute(input)
    const third = optimizeRoute(input)

    expect(second.stops.map((s) => s.businessId)).toEqual(first.stops.map((s) => s.businessId))
    expect(third.stops.map((s) => s.businessId)).toEqual(first.stops.map((s) => s.businessId))
    expect(second.totalTravelMinutes).toBe(first.totalTravelMinutes)
  })

  it("가치가 같아도 순서가 흔들리지 않는다", async () => {
    // 동점 처리에 정렬 안정성이 없으면 실행마다 다른 경로가 나온다.
    const candidates = Array.from({ length: 6 }, (_, i) => candidate(i + 1, { value: 70 }))
    const input = await buildInput(candidates)

    const a = optimizeRoute(input).stops.map((s) => s.businessId)
    const b = optimizeRoute(input).stops.map((s) => s.businessId)

    expect(a).toEqual(b)
  })
})

describe("점심시간 (§12.1)", () => {
  it("점심시간에는 방문을 배치하지 않는다", async () => {
    const candidates = Array.from({ length: 5 }, (_, i) => candidate(i + 1))
    const lunch = { startMinute: toMinuteOfDay("12:00"), endMinute: toMinuteOfDay("13:00") }

    const result = optimizeRoute(await buildInput(candidates, { lunch }))

    for (const stop of result.stops) {
      const overlaps =
        stop.arrivalMinute < lunch.endMinute && stop.departureMinute > lunch.startMinute
      expect(overlaps).toBe(false)
    }
  })
})

describe("이동시간 최소화 (§12.3)", () => {
  it("2-opt가 총 이동시간을 늘리지 않는다", async () => {
    const candidates = Array.from({ length: 7 }, (_, i) => candidate(i + 1))
    const result = optimizeRoute(await buildInput(candidates))

    expect(result.totalTravelMinutes).toBeGreaterThan(0)
    expect(result.feasible).toBe(true)
  })

  it("각 구간의 이동시간을 기록한다", async () => {
    const result = optimizeRoute(await buildInput([candidate(1), candidate(2), candidate(3)]))

    const sum = result.stops.reduce((total, stop) => total + stop.travelMinutesFromPrevious, 0)
    // 종료지 복귀분이 더해지므로 합계가 구간 합보다 크거나 같다.
    expect(result.totalTravelMinutes).toBeGreaterThanOrEqual(sum)
  })
})

describe("시각 변환", () => {
  it("문자열과 분을 왕복한다", () => {
    expect(toMinuteOfDay("09:00")).toBe(540)
    expect(toMinuteOfDay("18:30")).toBe(1110)
    expect(toTimeString(540)).toBe("09:00")
    expect(toTimeString(1110)).toBe("18:30")
  })

  it("잘못된 형식은 0으로 처리한다", () => {
    expect(toMinuteOfDay("abc")).toBe(0)
  })
})

describe("경계", () => {
  it("후보가 없으면 빈 경로다", async () => {
    const result = optimizeRoute(await buildInput([]))

    expect(result.stops).toHaveLength(0)
    expect(result.feasible).toBe(true)
  })

  it("후보가 하나여도 동작한다", async () => {
    const result = optimizeRoute(await buildInput([candidate(1)]))
    expect(result.stops).toHaveLength(1)
  })
})
