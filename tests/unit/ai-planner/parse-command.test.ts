import { describe, expect, it } from "vitest"

import {
  DEFAULT_COUNT,
  MAX_COUNT,
  MIN_COUNT,
  parseKoreanCommand,
} from "@/features/ai-planner/parse-command"

/**
 * §30.5의 명령 예시와 §30.19의 intent 테스트를 그대로 옮겼다.
 * 명세가 요구하는 문장이 실제로 처리되는지가 이 파일의 목적이다.
 */

describe("§30.5 지역·개수", () => {
  it("부천 원미구 5곳 추천", () => {
    const result = parseKoreanCommand("부천 원미구 5곳 추천")

    expect(result.intent).toBe("RECOMMEND_BUSINESSES")
    expect(result.regionText).toBe("부천 원미구")
    expect(result.count).toBe(5)
  })

  it("인천 남동구 8곳 찾아줘", () => {
    const result = parseKoreanCommand("인천 남동구 8곳 찾아줘")

    expect(result.regionText).toBe("인천 남동구")
    expect(result.count).toBe(8)
  })

  it("대구 수성구 신규 업체 10곳", () => {
    const result = parseKoreanCommand("대구 수성구 신규 업체 10곳")

    expect(result.regionText).toBe("대구 수성구")
    expect(result.count).toBe(10)
  })

  it("부산 해운대구 오늘 방문할 곳 추천", () => {
    const result = parseKoreanCommand("부산 해운대구 오늘 방문할 곳 추천")

    expect(result.intent).toBe("RECOMMEND_BUSINESSES")
    expect(result.regionText).toBe("부산 해운대구")
  })

  it("부천 원미구 최적화된 업체 5곳 추천해줘 (§30.1 대표 문장)", () => {
    const result = parseKoreanCommand("부천 원미구 최적화된 업체 5곳 추천해줘")

    expect(result.intent).toBe("RECOMMEND_BUSINESSES")
    expect(result.regionText).toBe("부천 원미구")
    expect(result.count).toBe(5)
  })
})

/** CLAUDE.md 사용자 지시: 명세의 고정 5곳이 아니라 1~10개를 고를 수 있어야 한다. */
describe("추천 개수 1~10", () => {
  it("1곳부터 10곳까지 모두 인식한다", () => {
    for (let n = MIN_COUNT; n <= MAX_COUNT; n++) {
      expect(parseKoreanCommand(`부천 원미구 ${n}곳 추천`).count).toBe(n)
    }
  })

  it("10을 넘으면 10으로 맞추되 원래 값을 남긴다", () => {
    // 조용히 자르면 사용자가 20곳을 받은 줄 안다.
    const result = parseKoreanCommand("부천 원미구 20곳 추천")

    expect(result.count).toBe(MAX_COUNT)
    expect(result.requestedCountBeforeClamp).toBe(20)
  })

  it("0곳은 1로 올리고 원래 값을 남긴다", () => {
    const result = parseKoreanCommand("부천 0곳 추천")

    expect(result.count).toBe(MIN_COUNT)
    expect(result.requestedCountBeforeClamp).toBe(0)
  })

  it("범위 안이면 보정 흔적을 남기지 않는다", () => {
    expect(parseKoreanCommand("부천 3곳 추천").requestedCountBeforeClamp).toBeNull()
  })

  it("개수를 말하지 않으면 null이고 호출부가 기본값을 쓴다", () => {
    const result = parseKoreanCommand("부천 원미구 추천해줘")

    expect(result.count).toBeNull()
    expect(DEFAULT_COUNT).toBe(5)
  })

  it("단위를 곳·군데·개 모두 받는다", () => {
    expect(parseKoreanCommand("부천 3곳").count).toBe(3)
    expect(parseKoreanCommand("부천 3군데").count).toBe(3)
    expect(parseKoreanCommand("부천 3개").count).toBe(3)
  })

  it("한글 수사를 인식한다 (§30.19 '원미구 다섯 군데')", () => {
    expect(parseKoreanCommand("원미구 다섯 군데").count).toBe(5)
    expect(parseKoreanCommand("원미구 세 곳").count).toBe(3)
    expect(parseKoreanCommand("원미구 열 곳").count).toBe(10)
  })
})

describe("§30.5 신규기간·업종", () => {
  it("최근 14일 이내 병원하고 학원 5곳", () => {
    const result = parseKoreanCommand("최근 14일 이내 병원하고 학원 5곳")

    expect(result.openedWithinDays).toBe(14)
    expect(result.categories).toContain("의료")
    expect(result.categories).toContain("교육")
    expect(result.count).toBe(5)
  })

  it("한 달 안에 생긴 필라테스 위주로", () => {
    const result = parseKoreanCommand("한 달 안에 생긴 필라테스 위주로")

    expect(result.openedWithinDays).toBe(30)
    expect(result.categories).toContain("운동")
  })

  it("전화번호 없어도 괜찮으니 A등급만", () => {
    const result = parseKoreanCommand("전화번호 없어도 괜찮으니 A등급만")

    // §2.3: 전화 없음은 제외 조건이 아니다. "없어도 괜찮다"는 요구하지 않는다는 뜻이다.
    expect(result.requirePhone).toBe(false)
    expect(result.minimumGrade).toBe("A")
  })

  it("주거생활 키워드가 recommendation_rules와 일치한다", () => {
    // 규칙에는 있는데 파서에 없으면 업종 조건이 통째로 빠져 엉뚱한 업종이 조회된다.
    // 실제로 "인천 세탁 5곳"이 병원을 반환하는 것을 관측했다.
    for (const word of ["세탁", "빨래방", "인테리어", "이사", "청소", "방역", "정수기", "보일러", "에어컨"]) {
      expect(parseKoreanCommand(`인천 ${word} 5곳`).categories, word).toContain("주거생활")
    }
  })

  it("전화번호 있는 업체만 요구할 수도 있다", () => {
    expect(parseKoreanCommand("전화번호 있는 업체로 5곳").requirePhone).toBe(true)
  })

  it("기간 표현을 여러 형태로 받는다", () => {
    expect(parseKoreanCommand("최근 30일 병원").openedWithinDays).toBe(30)
    expect(parseKoreanCommand("2주 이내 병원").openedWithinDays).toBe(14)
    expect(parseKoreanCommand("3개월 이내 병원").openedWithinDays).toBe(90)
    expect(parseKoreanCommand("일주일 안에 생긴 병원").openedWithinDays).toBe(7)
  })

  it("§30.19 '인천에서 새로 생긴 병원만'", () => {
    const result = parseKoreanCommand("인천에서 새로 생긴 병원만")

    expect(result.intent).toBe("RECOMMEND_BUSINESSES")
    expect(result.regionText).toBe("인천")
    expect(result.categories).toContain("의료")
  })

  it("§30.19 '최근 한 달 학원 8개'", () => {
    const result = parseKoreanCommand("최근 한 달 학원 8개")

    expect(result.openedWithinDays).toBe(30)
    expect(result.categories).toContain("교육")
    expect(result.count).toBe(8)
  })
})

describe("§30.5 목록 수정", () => {
  it("3번 빼줘", () => {
    const result = parseKoreanCommand("3번 빼줘")

    expect(result.intent).toBe("MODIFY_SELECTION")
    expect(result.selectionEdit).toEqual({ kind: "EXCLUDE_INDEX", indexes: [3] })
  })

  it("1번이랑 4번만 선택", () => {
    const result = parseKoreanCommand("1번이랑 4번만 선택")

    expect(result.selectionEdit).toEqual({ kind: "SELECT_INDEX", indexes: [1, 4] })
  })

  it("모두 담아줘", () => {
    expect(parseKoreanCommand("모두 담아줘").selectionEdit).toEqual({ kind: "SELECT_ALL" })
  })

  it("세무사는 빼고 학원으로 바꿔줘", () => {
    const result = parseKoreanCommand("세무사는 빼고 학원으로 바꿔줘")

    expect(result.intent).toBe("MODIFY_SELECTION")
    expect(result.selectionEdit).toMatchObject({ kind: "REPLACE", withCategory: "교육" })
  })

  it("전화번호 있는 업체로 1곳 교체", () => {
    const result = parseKoreanCommand("전화번호 있는 업체로 1곳 교체")

    expect(result.selectionEdit).toMatchObject({ kind: "REPLACE", count: 1, requirePhone: true })
  })

  it("목록 수정을 추천 요청으로 오인하지 않는다", () => {
    // "3번 빼줘"의 3이 개수로 읽히면 추천 3곳으로 잘못 해석된다.
    expect(parseKoreanCommand("3번 빼줘").intent).not.toBe("RECOMMEND_BUSINESSES")
  })
})

describe("§30.5 동선", () => {
  it("이 5곳으로 동선 짜줘", () => {
    const result = parseKoreanCommand("이 5곳으로 동선 짜줘")

    expect(result.intent).toBe("BUILD_ROUTE")
  })

  it("현재 위치에서 시작해줘", () => {
    const result = parseKoreanCommand("현재 위치에서 시작해줘")

    expect(result.intent).toBe("SET_ROUTE_DEFAULTS")
    expect(result.route?.startFromCurrentLocation).toBe(true)
  })

  it("오후 5시까지 끝나는 코스로", () => {
    const result = parseKoreanCommand("오후 5시까지 끝나는 코스로")

    expect(result.route?.endByTime).toBe("17:00")
  })

  it("오전을 명시하면 오전으로 읽는다", () => {
    expect(parseKoreanCommand("오전 11시까지 끝나는 동선 짜줘").route?.endByTime).toBe("11:00")
  })

  it("3번은 마지막에 가고 싶어", () => {
    const result = parseKoreanCommand("3번은 마지막에 가고 싶어 동선 짜줘")

    expect(result.route?.lastStopIndex).toBe(3)
  })
})

describe("경계", () => {
  it("빈 입력은 UNKNOWN이다", () => {
    expect(parseKoreanCommand("").intent).toBe("UNKNOWN")
    expect(parseKoreanCommand("   ").intent).toBe("UNKNOWN")
  })

  it("의미 없는 잡담은 UNKNOWN이다", () => {
    expect(parseKoreanCommand("안녕하세요").intent).toBe("UNKNOWN")
  })

  it("§30.19 모호한 지역을 임의로 보정하지 않는다", () => {
    // "중동"은 부천 중동·인천 중동 등 여러 곳이다. parser는 판단하지 않고 그대로 넘긴다.
    const result = parseKoreanCommand("중동 5곳")

    expect(result.regionText).toBe("중동")
    expect(result.intent).toBe("RECOMMEND_BUSINESSES")
  })

  it("존재하지 않는 지역도 지어내지 않고 그대로 넘긴다", () => {
    // 실재 여부 판단은 region 서비스의 몫이다(§30.4).
    const result = parseKoreanCommand("없는구 5곳")
    expect(result.regionText).toBe("없는구")
  })

  it("개수 표현의 숫자가 지역명에 섞이지 않는다", () => {
    expect(parseKoreanCommand("부천 원미구 5곳 추천").regionText).not.toContain("5")
  })

  it("기간 표현이 지역명에 섞이지 않는다", () => {
    expect(parseKoreanCommand("최근 14일 이내 부천 원미구 5곳").regionText).toBe("부천 원미구")
  })

  it("조사를 떼어낸다", () => {
    expect(parseKoreanCommand("인천에서 병원 3곳").regionText).toBe("인천")
  })

  it("업체 사실을 만들어내지 않는다", () => {
    // parser의 출력에는 업체명·주소·전화·점수가 존재할 자리가 없다(§30.2).
    const result = parseKoreanCommand("부천 원미구 5곳 추천")
    const keys = Object.keys(result)

    expect(keys).not.toContain("businesses")
    expect(keys).not.toContain("scores")
    expect(JSON.stringify(result)).not.toMatch(/치과|학원|점수/)
  })
})
