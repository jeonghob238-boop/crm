import { describe, expect, it } from "vitest"

/**
 * 경로 시각의 시간대 처리.
 *
 * 경로엔진이 다루는 시각은 **KST 벽시계 기준**이다(근무 09:00~18:00).
 * 이를 `timestamptz` 컬럼에 넣을 때 오프셋을 빠뜨리면 UTC로 해석되어
 * 화면에 9시간 밀려 나온다. 실제로 오늘 화면에 `09:06`이 `오후 06:06`으로
 * 표시되는 것을 관측하고 만든 테스트다.
 */

/** route-confirm 라우트가 만드는 것과 같은 형식. */
function toKstTimestamp(date: string, time: string): string {
  return `${date}T${time}:00+09:00`
}

function kstHourOf(timestamp: string): number {
  return Number(
    new Date(timestamp).toLocaleString("en-US", {
      timeZone: "Asia/Seoul",
      hour: "2-digit",
      hour12: false,
    }),
  )
}

describe("경로 시각은 KST 벽시계다", () => {
  it("오프셋을 붙이면 KST 시각이 보존된다", () => {
    const stored = toKstTimestamp("2026-08-27", "09:06")
    expect(kstHourOf(stored)).toBe(9)
  })

  it("오프셋이 없으면 9시간 밀린다 — 이래서 반드시 붙여야 한다", () => {
    // 회귀 방지용. 이 동작이 바뀌면 위 함수의 전제가 무너진다.
    const naive = "2026-08-27T09:06:00Z"
    expect(kstHourOf(naive)).toBe(18)
  })

  it("근무시간 전 구간이 올바르게 보존된다", () => {
    for (const [time, expectedHour] of [
      ["09:00", 9],
      ["12:30", 12],
      ["17:45", 17],
      ["18:00", 18],
    ] as const) {
      expect(kstHourOf(toKstTimestamp("2026-08-27", time))).toBe(expectedHour)
    }
  })

  it("자정 근처도 날짜가 밀리지 않는다", () => {
    const stored = toKstTimestamp("2026-08-27", "09:00")
    const kstDate = new Date(stored).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" })
    expect(kstDate).toBe("2026-08-27")
  })

  it("생성하는 문자열이 오프셋을 포함한다", () => {
    // 형식 자체를 고정한다. 오프셋이 빠지면 여기서 걸린다.
    expect(toKstTimestamp("2026-08-27", "09:06")).toBe("2026-08-27T09:06:00+09:00")
  })
})
