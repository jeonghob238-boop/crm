import { describe, expect, it } from "vitest"

import {
  assessNewness,
  chooseBusinessStartDate,
  classifyFreshnessTier,
  daysSince,
  isUpdateNotNewLead,
  isValidPastDate,
} from "@/features/public-data/classify-new"

/** 모든 테스트는 이 고정 시각을 기준으로 한다. 오늘 날짜에 따라 결과가 흔들리면 안 된다. */
const NOW = new Date("2026-08-27T09:00:00.000Z")

/** NOW로부터 n일 전 날짜를 YYYY-MM-DD로 만든다. */
function daysAgo(n: number): string {
  const d = new Date(Date.UTC(2026, 7, 27) - n * 86_400_000)
  return d.toISOString().slice(0, 10)
}

describe("isValidPastDate", () => {
  it("정상 과거 날짜를 받는다", () => {
    expect(isValidPastDate("2026-08-01", NOW)).toBe(true)
  })

  it("오늘도 유효하다", () => {
    expect(isValidPastDate("2026-08-27", NOW)).toBe(true)
  })

  it("미래 날짜를 거부한다 (V2 §8.2)", () => {
    // 인허가 예정일이 섞여 들어오는 경우가 있다.
    expect(isValidPastDate("2026-08-28", NOW)).toBe(false)
    expect(isValidPastDate("2030-01-01", NOW)).toBe(false)
  })

  it("1900년 이전 자리채움 값을 거부한다", () => {
    expect(isValidPastDate("1899-12-31", NOW)).toBe(false)
    expect(isValidPastDate("0001-01-01", NOW)).toBe(false)
  })

  it("존재하지 않는 날짜를 거부한다", () => {
    expect(isValidPastDate("2025-02-30", NOW)).toBe(false)
    expect(isValidPastDate("2025-13-01", NOW)).toBe(false)
  })

  it("형식이 다르면 거부한다", () => {
    expect(isValidPastDate("20260801", NOW)).toBe(false)
    expect(isValidPastDate("2026-8-1", NOW)).toBe(false)
    expect(isValidPastDate("", NOW)).toBe(false)
    expect(isValidPastDate(null, NOW)).toBe(false)
    expect(isValidPastDate(undefined, NOW)).toBe(false)
  })
})

describe("chooseBusinessStartDate (V2 §8.2)", () => {
  it("개업일이 있으면 OPENED_AT / HIGH", () => {
    expect(chooseBusinessStartDate({ openedAt: "2026-08-01", permitDate: "2026-07-01" }, NOW)).toEqual({
      date: "2026-08-01",
      basis: "OPENED_AT",
      confidence: "HIGH",
    })
  })

  it("개업일이 없으면 인허가일로 내려간다 (PERMIT_DATE / MEDIUM)", () => {
    expect(chooseBusinessStartDate({ openedAt: null, permitDate: "2026-08-17" }, NOW)).toEqual({
      date: "2026-08-17",
      basis: "PERMIT_DATE",
      confidence: "MEDIUM",
    })
  })

  it("개업일이 비정상이면 인허가일로 넘어간다", () => {
    // 미래 개업일 때문에 판정을 포기하지 않고 다음 후보를 본다.
    expect(chooseBusinessStartDate({ openedAt: "2030-01-01", permitDate: "2026-08-17" }, NOW)).toEqual({
      date: "2026-08-17",
      basis: "PERMIT_DATE",
      confidence: "MEDIUM",
    })
  })

  it("둘 다 없으면 UNKNOWN / LOW", () => {
    expect(chooseBusinessStartDate({ openedAt: null, permitDate: null }, NOW)).toEqual({
      date: null,
      basis: "UNKNOWN",
      confidence: "LOW",
    })
  })
})

describe("classifyFreshnessTier (V2 §8.3 경계값)", () => {
  it("0~14일은 S", () => {
    expect(classifyFreshnessTier(daysAgo(0), NOW)).toBe("S")
    expect(classifyFreshnessTier(daysAgo(14), NOW)).toBe("S")
  })

  it("15~30일은 A", () => {
    expect(classifyFreshnessTier(daysAgo(15), NOW)).toBe("A")
    expect(classifyFreshnessTier(daysAgo(30), NOW)).toBe("A")
  })

  it("31~90일은 B", () => {
    expect(classifyFreshnessTier(daysAgo(31), NOW)).toBe("B")
    expect(classifyFreshnessTier(daysAgo(90), NOW)).toBe("B")
  })

  it("91~180일은 C", () => {
    expect(classifyFreshnessTier(daysAgo(91), NOW)).toBe("C")
    expect(classifyFreshnessTier(daysAgo(180), NOW)).toBe("C")
  })

  it("181일 이상은 OLD", () => {
    expect(classifyFreshnessTier(daysAgo(181), NOW)).toBe("OLD")
    expect(classifyFreshnessTier("2011-03-09", NOW)).toBe("OLD")
  })

  it("기준일이 없으면 UNKNOWN", () => {
    expect(classifyFreshnessTier(null, NOW)).toBe("UNKNOWN")
  })

  it("미래 날짜는 S가 아니라 UNKNOWN이다", () => {
    // 미래 개업일을 경과일 -1로 계산하면 S급 최상위로 올라와 버린다.
    expect(classifyFreshnessTier("2026-09-30", NOW)).toBe("UNKNOWN")
  })
})

describe("daysSince", () => {
  it("같은 날은 0이다", () => {
    expect(daysSince("2026-08-27", NOW)).toBe(0)
  })

  it("시각이 달라도 날짜 단위로 센다", () => {
    // NOW가 09:00이든 23:00이든 경과일이 달라지면 안 된다.
    expect(daysSince("2026-08-20", new Date("2026-08-27T00:00:01.000Z"))).toBe(7)
    expect(daysSince("2026-08-20", new Date("2026-08-27T23:59:59.000Z"))).toBe(7)
  })
})

/** §8.5가 명시적으로 요구하는 판정 사례들. */
describe("V2 §8.5 신규 판정 테스트 예시", () => {
  it("2025년에 개업한 업체가 오늘 전화번호만 바뀜: 신규 아님", () => {
    const result = assessNewness({ openedAt: "2025-03-01" }, NOW)

    expect(result.freshnessTier).toBe("OLD")
    expect(result.isNewlyOpened).toBe(false)
  })

  it("어제 인허가되고 오늘 처음 수집됨: S급 신규", () => {
    const result = assessNewness({ openedAt: null, permitDate: daysAgo(1) }, NOW)

    expect(result.freshnessTier).toBe("S")
    expect(result.isNewlyOpened).toBe(true)
  })

  it("오늘 처음 수집됐지만 인허가일이 2022년: 기존 업체, 신규 아님", () => {
    // '오늘 처음 봄'이 신규를 만들지 않는다는 §8의 핵심 원칙.
    const result = assessNewness({ openedAt: null, permitDate: "2022-05-10" }, NOW)

    expect(result.freshnessTier).toBe("OLD")
    expect(result.isNewlyOpened).toBe(false)
  })

  it("개업일 없음, 인허가일 10일 전: S급, 신뢰도 MEDIUM", () => {
    const result = assessNewness({ openedAt: null, permitDate: daysAgo(10) }, NOW)

    expect(result.freshnessTier).toBe("S")
    expect(result.basis).toBe("PERMIT_DATE")
    expect(result.confidence).toBe("MEDIUM")
  })

  it("날짜 둘 다 없음: UNKNOWN 목록으로 분리한다", () => {
    const result = assessNewness({ openedAt: null, permitDate: null }, NOW)

    expect(result.freshnessTier).toBe("UNKNOWN")
    expect(result.isNewlyOpened).toBe(false)
    // '발견 신규'이지 '개업 신규'가 아니다.
    expect(result.isDiscoveryOnly).toBe(true)
  })
})

describe("isUpdateNotNewLead (V2 §8.2 갱신 이벤트)", () => {
  it("기준일이 그대로면 갱신이지 신규가 아니다", () => {
    // 소스가 전화번호만 고친 날 2025년 개업 업체가 오늘의 신규로 올라오면 안 된다.
    expect(isUpdateNotNewLead({ businessStartDate: "2025-03-01" }, { openedAt: "2025-03-01" }, NOW)).toBe(
      true,
    )
  })

  it("기준일이 실제로 바뀌면 갱신으로 덮지 않는다", () => {
    // 폐업 후 재개업처럼 lifecycle이 바뀐 경우는 따로 판단해야 한다(§8.2 마지막 항목).
    expect(isUpdateNotNewLead({ businessStartDate: "2025-03-01" }, { openedAt: "2026-08-20" }, NOW)).toBe(
      false,
    )
  })

  it("기존 기준일이 없으면 갱신으로 단정하지 않는다", () => {
    expect(isUpdateNotNewLead({ businessStartDate: null }, { openedAt: "2026-08-20" }, NOW)).toBe(false)
  })
})

describe("발견 신규와 개업 신규의 분리", () => {
  it("기준일이 있으면 발견 신규가 아니다", () => {
    expect(assessNewness({ openedAt: daysAgo(3) }, NOW).isDiscoveryOnly).toBe(false)
  })

  it("OLD 업체는 신규목록에 들어가지 않는다", () => {
    const result = assessNewness({ openedAt: daysAgo(400) }, NOW)
    expect(result.isNewlyOpened).toBe(false)
    expect(result.isDiscoveryOnly).toBe(false)
  })
})
