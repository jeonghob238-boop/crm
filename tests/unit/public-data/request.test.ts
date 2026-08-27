import { describe, expect, it, vi } from "vitest"

import { backoffDelayMs, PublicDataError, requestPublicDataJson } from "@/features/public-data/request"

const KEY = { key: "fakeKeyForTests1234567890", mode: "DECODED" as const }

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

function xmlResponse(body: string, status = 400): Response {
  return new Response(body, { status, headers: { "content-type": "text/xml" } })
}

const OK_BODY = {
  response: { header: { resultCode: "00", resultMsg: "NORMAL SERVICE." }, body: { totalCount: 1 } },
}

function call(fetchImpl: typeof fetch, overrides: Record<string, unknown> = {}) {
  return requestPublicDataJson({
    baseUrl: "http://apis.data.go.kr/B551182/svc",
    operation: "op",
    params: { pageNo: "1" },
    serviceKey: KEY,
    fetchImpl,
    sleep: async () => {},
    ...overrides,
  })
}

describe("requestPublicDataJson", () => {
  it("정상 응답을 그대로 돌려준다", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(OK_BODY)) as unknown as typeof fetch

    await expect(call(fetchImpl)).resolves.toEqual(OK_BODY)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it("resultCode=03(NODATA)은 오류가 아니다", async () => {
    // 신규 개업이 없는 시군구를 매일 조회하면 정상적으로 발생한다.
    const body = { response: { header: { resultCode: "03", resultMsg: "NODATA_ERROR" }, body: {} } }
    const fetchImpl = vi.fn(async () => jsonResponse(body)) as unknown as typeof fetch

    await expect(call(fetchImpl)).resolves.toEqual(body)
  })

  it("폐기된 서비스(코드 12)는 재시도하지 않고 즉시 실패한다", async () => {
    // 활용가이드에 적힌 hospInfoService1 호출 시 실제로 돌아오는 응답이다.
    const fetchImpl = vi.fn(async () =>
      xmlResponse(
        "<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>NO_OPENAPI_SERVICE_ERROR</errMsg>" +
          "<returnAuthMsg>해당 오픈API 서비스가 없거나 폐기됨</returnAuthMsg>" +
          "<returnReasonCode>12</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>",
      ),
    ) as unknown as typeof fetch

    await expect(call(fetchImpl)).rejects.toMatchObject({
      name: "PublicDataError",
      resultCode: "12",
      retryable: false,
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it("등록되지 않은 서비스키(코드 30)도 무한 재시도하지 않는다", async () => {
    const fetchImpl = vi.fn(async () =>
      xmlResponse(
        "<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</errMsg>" +
          "<returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>",
        403,
      ),
    ) as unknown as typeof fetch

    await expect(call(fetchImpl)).rejects.toMatchObject({ resultCode: "30", retryable: false })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it("일일 한도 초과(코드 22)는 재시도하지 않는다", async () => {
    // 개발계정 일 1,000건 한도. 재시도해도 그날은 계속 실패한다.
    const fetchImpl = vi.fn(async () =>
      xmlResponse(
        "<cmmMsgHeader><returnReasonCode>22</returnReasonCode>" +
          "<returnAuthMsg>LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR</returnAuthMsg></cmmMsgHeader>",
      ),
    ) as unknown as typeof fetch

    await expect(call(fetchImpl)).rejects.toMatchObject({ resultCode: "22", retryable: false })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it("5xx는 재시도한 뒤 성공하면 결과를 준다", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response("boom", { status: 503 }))
      .mockResolvedValueOnce(jsonResponse(OK_BODY)) as unknown as typeof fetch

    await expect(call(fetchImpl)).resolves.toEqual(OK_BODY)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it("429는 Retry-After를 따른다", async () => {
    const sleep = vi.fn(async () => {})
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 429, headers: { "retry-after": "2" } }))
      .mockResolvedValueOnce(jsonResponse(OK_BODY)) as unknown as typeof fetch

    await expect(call(fetchImpl, { sleep })).resolves.toEqual(OK_BODY)
    expect(sleep).toHaveBeenCalledWith(2000)
  })

  it("재시도 횟수를 소진하면 마지막 오류를 던진다", async () => {
    const fetchImpl = vi.fn(async () => new Response("boom", { status: 500 })) as unknown as typeof fetch

    await expect(call(fetchImpl, { maxAttempts: 3 })).rejects.toBeInstanceOf(PublicDataError)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it("네트워크 오류도 제한된 횟수만 재시도한다", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed")
    }) as unknown as typeof fetch

    await expect(call(fetchImpl, { maxAttempts: 2 })).rejects.toBeInstanceOf(PublicDataError)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it("네트워크 오류 메시지에 인증키가 남지 않는다 (V2 §5.1)", async () => {
    const fetchImpl = vi.fn(async () => {
      // fetch 구현이 실패 메시지에 URL 전체를 담는 경우를 재현한다.
      throw new TypeError(`fetch failed: http://x/op?serviceKey=${KEY.key}&pageNo=1`)
    }) as unknown as typeof fetch

    await expect(call(fetchImpl, { maxAttempts: 1 })).rejects.toSatisfy(
      (error: Error) => !error.message.includes(KEY.key),
    )
  })

  it("JSON이 아닌 정상(200) 응답은 경로 문제로 보고 즉시 실패한다", async () => {
    const fetchImpl = vi.fn(async () => new Response("<html>not json</html>", { status: 200 })) as unknown as typeof fetch

    await expect(call(fetchImpl)).rejects.toMatchObject({ retryable: false })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})

describe("backoffDelayMs", () => {
  it("시도할수록 늘어난다", () => {
    const fixed = () => 1
    expect(backoffDelayMs(1, fixed)).toBeLessThan(backoffDelayMs(2, fixed))
    expect(backoffDelayMs(2, fixed)).toBeLessThan(backoffDelayMs(3, fixed))
  })

  it("jitter가 적용되어 같은 시도라도 폭이 있다", () => {
    // 여러 커넥터가 동시에 재시도하며 몰리는 것을 막는다(V2 §7.3).
    expect(backoffDelayMs(3, () => 0)).toBeLessThan(backoffDelayMs(3, () => 1))
  })

  it("상한을 넘지 않는다", () => {
    expect(backoffDelayMs(20, () => 1)).toBeLessThanOrEqual(16_000)
  })
})
