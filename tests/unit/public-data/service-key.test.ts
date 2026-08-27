import { describe, expect, it } from "vitest"

import { buildRequestUrl } from "@/features/public-data/request"
import {
  describeServiceKey,
  resolveServiceKey,
  ServiceKeyMissingError,
} from "@/features/public-data/service-key"

/** 전부 이 파일에서 만든 가짜 값이다 (V2 §5.1: 테스트 fixture에 실제 키를 넣지 않는다). */
const FAKE_DECODED = "fakeDecodedKey1234567890"
const FAKE_WITH_SPECIALS = "abc+def/ghi=jkl"
const FAKE_ENCODED = "abc%2Bdef%2Fghi%3Djkl"

describe("resolveServiceKey", () => {
  it("DECODED를 우선한다 (V2 §5.3 기본 방침)", () => {
    const resolved = resolveServiceKey({
      PUBLIC_DATA_SERVICE_KEY_DECODED: FAKE_DECODED,
      PUBLIC_DATA_SERVICE_KEY_ENCODED: FAKE_ENCODED,
    })

    expect(resolved).toEqual({ key: FAKE_DECODED, mode: "DECODED" })
  })

  it("DECODED가 없으면 ENCODED로 넘어간다", () => {
    const resolved = resolveServiceKey({
      PUBLIC_DATA_SERVICE_KEY_ENCODED: FAKE_ENCODED,
    })

    expect(resolved).toEqual({ key: FAKE_ENCODED, mode: "ENCODED" })
  })

  it("공백만 있는 값은 미설정으로 본다", () => {
    expect(() =>
      resolveServiceKey({ PUBLIC_DATA_SERVICE_KEY_DECODED: "   " }),
    ).toThrow(ServiceKeyMissingError)
  })

  it("둘 다 없으면 ServiceKeyMissingError를 던진다", () => {
    expect(() => resolveServiceKey({})).toThrow(ServiceKeyMissingError)
  })
})

describe("describeServiceKey", () => {
  it("키 값이나 부분정보를 노출하지 않는다 (V2 §5.1)", () => {
    const described = describeServiceKey({
      PUBLIC_DATA_SERVICE_KEY_DECODED: FAKE_DECODED,
    })

    expect(described).toEqual({ configured: true, mode: "DECODED" })
    // last4·길이 같은 부분정보도 금지된다.
    expect(JSON.stringify(described)).not.toContain(FAKE_DECODED.slice(-4))
  })

  it("미설정이면 던지지 않고 configured=false를 준다", () => {
    expect(describeServiceKey({})).toEqual({ configured: false, mode: null })
  })
})

describe("buildRequestUrl", () => {
  it("DECODED 키는 정확히 한 번만 인코딩한다", () => {
    const url = buildRequestUrl("http://apis.data.go.kr/B551182/svc", "op", { pageNo: "1" }, {
      key: FAKE_WITH_SPECIALS,
      mode: "DECODED",
    })

    // URLSearchParams가 1회 인코딩한 결과와 같아야 한다.
    expect(new URL(url).searchParams.get("serviceKey")).toBe(FAKE_WITH_SPECIALS)
    expect(url).toContain("pageNo=1")
  })

  it("ENCODED 키는 다시 인코딩하지 않는다 (이중 인코딩 방지, V2 §5.3)", () => {
    const url = buildRequestUrl("http://apis.data.go.kr/B551182/svc", "op", { pageNo: "1" }, {
      key: FAKE_ENCODED,
      mode: "ENCODED",
    })

    // 원문 그대로 실려야 한다. %2B가 %252B가 되면 인증에 실패한다.
    expect(url).toContain(`serviceKey=${FAKE_ENCODED}`)
    expect(url).not.toContain("%252B")
    // 디코딩하면 특수문자 원문으로 돌아온다.
    expect(new URL(url).searchParams.get("serviceKey")).toBe(FAKE_WITH_SPECIALS)
  })

  it("파라미터가 없어도 유효한 URL을 만든다", () => {
    const url = buildRequestUrl("http://x/svc", "op", {}, { key: FAKE_ENCODED, mode: "ENCODED" })
    expect(url).toBe(`http://x/svc/op?serviceKey=${FAKE_ENCODED}`)
  })
})
