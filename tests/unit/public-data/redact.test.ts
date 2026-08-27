import { describe, expect, it } from "vitest"

import { redactSecret, redactUrl, toRedactedErrorSummary } from "@/features/public-data/redact"

/**
 * V2 §5.1: 키가 로그·오류응답·DB에 남지 않아야 한다.
 * 아래 테스트에 쓰는 값은 전부 이 파일에서 만든 가짜다(§5.1: 테스트 fixture에 실제 키 금지).
 */
const FAKE_KEY = "aaaaBBBBccccDDDDeeeeFFFFgggg1111HHHH2222iiii3333JJJJ4444kkkk5555"

describe("redactUrl", () => {
  it("serviceKey 쿼리 값을 지운다", () => {
    const output = redactUrl(`http://apis.data.go.kr/B551182/x/y?serviceKey=${FAKE_KEY}&pageNo=1`)

    expect(output).not.toContain(FAKE_KEY)
    expect(output).toContain("[REDACTED]")
    expect(output).toContain("pageNo=1")
  })

  it("ServiceKey 대문자 표기도 지운다", () => {
    // 공공데이터포털 문서는 ServiceKey, 실제 응답은 serviceKey를 섞어 쓴다.
    const output = redactUrl(`http://apis.data.go.kr/x/y?ServiceKey=${FAKE_KEY}`)
    expect(output).not.toContain(FAKE_KEY)
  })

  it("URL로 파싱되지 않아도 키를 남기지 않는다", () => {
    const output = redactUrl(`요청 실패: /y?serviceKey=${FAKE_KEY}&pageNo=1`)
    expect(output).not.toContain(FAKE_KEY)
    expect(output).toContain("pageNo=1")
  })

  it("키가 없는 URL은 그대로 둔다", () => {
    const url = "http://apis.data.go.kr/B551182/x/y?pageNo=1&numOfRows=10"
    expect(redactUrl(url)).toContain("pageNo=1")
  })
})

describe("redactSecret", () => {
  it("파라미터 이름 없이 본문에 에코된 키 값도 지운다", () => {
    // 인증 오류 응답이 요청한 키를 그대로 되돌려주는 경우가 있다.
    const body = `<returnAuthMsg>SERVICE KEY IS NOT REGISTERED ERROR (${FAKE_KEY})</returnAuthMsg>`

    const output = redactSecret(body, FAKE_KEY)

    expect(output).not.toContain(FAKE_KEY)
    expect(output).toContain("SERVICE KEY IS NOT REGISTERED ERROR")
  })

  it("URL 인코딩된 형태의 키도 지운다", () => {
    const keyWithSpecials = "abcd+efgh/ijkl=mnop"
    const body = `실패: serviceKey 값 ${encodeURIComponent(keyWithSpecials)} 로 호출함`

    const output = redactSecret(body, keyWithSpecials)

    expect(output).not.toContain(encodeURIComponent(keyWithSpecials))
  })

  it("짧은 문자열은 실수로 지우지 않는다", () => {
    // 8자 미만을 키로 취급하면 본문의 평범한 단어까지 뭉개진다.
    const output = redactSecret("정상 연결되었습니다", "abc")
    expect(output).toBe("정상 연결되었습니다")
  })

  it("secret이 없어도 URL 파라미터는 여전히 지운다", () => {
    const output = redactSecret(`호출: http://x/y?serviceKey=${FAKE_KEY}`, null)
    expect(output).not.toContain(FAKE_KEY)
  })
})

describe("toRedactedErrorSummary", () => {
  it("Error 이름과 메시지를 남기되 키는 지운다", () => {
    const error = new Error(`fetch failed for http://x/y?serviceKey=${FAKE_KEY}`)

    const summary = toRedactedErrorSummary(error, FAKE_KEY)

    expect(summary).not.toContain(FAKE_KEY)
    expect(summary).toContain("Error")
    expect(summary).toContain("fetch failed")
  })

  it("길이를 제한해 원본 payload가 통째로 보존되지 않게 한다", () => {
    const summary = toRedactedErrorSummary(new Error("가".repeat(2000)), FAKE_KEY, 100)

    expect(summary.length).toBeLessThanOrEqual(100)
    expect(summary.endsWith("…")).toBe(true)
  })

  it("여러 줄 오류를 한 줄로 접는다", () => {
    const summary = toRedactedErrorSummary(new Error("첫 줄\n  둘째 줄\n\t셋째 줄"), null)
    expect(summary).not.toContain("\n")
  })
})
