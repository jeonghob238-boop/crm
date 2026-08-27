/**
 * 공공데이터포털 요청 실행기.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §7.3
 *
 * - 429는 Retry-After를 따르고 지수 백오프 + jitter를 적용한다.
 * - 5xx와 네트워크 오류는 제한된 횟수만 재시도한다.
 * - 4xx 인증·파라미터 오류는 무한 재시도하지 않고 즉시 실패시킨다.
 * - 어떤 경로로 실패하든 오류 메시지에 인증키가 남지 않는다(§5.1).
 */

import { redactSecret } from "./redact"
import { resolveServiceKey, type ResolvedServiceKey } from "./service-key"

/**
 * 공공데이터포털 공통 메시지 코드표(활용가이드 "메세지 코드표") 중
 * 재시도해도 소용없는 것들. 이 코드를 만나면 관리자 경고를 만들고 멈춘다.
 */
const FATAL_RESULT_CODES = new Set([
  "12", // NO_OPENAPI_SERVICE_ERROR - 해당 오픈API 서비스가 없거나 폐기됨
  "20", // SERVICE_ACCESS_DENIED_ERROR
  "22", // LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR - 일일 한도 초과
  "30", // SERVICE_KEY_IS_NOT_REGISTERED_ERROR
  "31", // DEADLINE_HAS_EXPIRED_ERROR
  "32", // UNREGISTERED_IP_ERROR
  "33", // UNSIGNED_CALL_ERROR
])

export class PublicDataError extends Error {
  readonly retryable: boolean
  readonly statusCode: number | null
  readonly resultCode: string | null

  constructor(
    message: string,
    options: { retryable: boolean; statusCode?: number | null; resultCode?: string | null },
  ) {
    super(message)
    this.name = "PublicDataError"
    this.retryable = options.retryable
    this.statusCode = options.statusCode ?? null
    this.resultCode = options.resultCode ?? null
  }
}

export type RequestOptions = {
  baseUrl: string
  operation: string
  params: Record<string, string>
  signal?: AbortSignal
  serviceKey?: ResolvedServiceKey
  maxAttempts?: number
  timeoutMs?: number
  /** 테스트에서 대기 없이 재시도를 검증하기 위한 주입점. */
  sleep?: (ms: number) => Promise<void>
  fetchImpl?: typeof fetch
}

const DEFAULT_MAX_ATTEMPTS = 4
const DEFAULT_TIMEOUT_MS = 30_000

/**
 * 인증키를 붙인 요청 URL을 만든다.
 *
 * DECODED 모드는 `URLSearchParams`가 정확히 한 번 인코딩한다.
 * ENCODED 모드는 이미 인코딩된 값이므로 쿼리스트링에 직접 이어붙여 이중 인코딩을 막는다(§5.3).
 */
export function buildRequestUrl(
  baseUrl: string,
  operation: string,
  params: Record<string, string>,
  serviceKey: ResolvedServiceKey,
): string {
  const search = new URLSearchParams(params)

  if (serviceKey.mode === "DECODED") {
    search.set("serviceKey", serviceKey.key)
    return `${baseUrl}/${operation}?${search.toString()}`
  }

  const rest = search.toString()
  const query = rest ? `serviceKey=${serviceKey.key}&${rest}` : `serviceKey=${serviceKey.key}`
  return `${baseUrl}/${operation}?${query}`
}

/**
 * JSON 응답을 받아온다. 공공데이터포털 표준 응답은 XML이고 `_type=json`으로 JSON을 요청한다.
 *
 * 주의: 인증·서비스 오류일 때는 `_type=json`을 붙여도 XML(`OpenAPI_ServiceResponse`)로 답한다.
 * 그래서 JSON 파싱 실패를 곧바로 오류로 처리하지 않고 XML 오류 본문을 먼저 해석한다.
 */
export async function requestPublicDataJson(options: RequestOptions): Promise<unknown> {
  const serviceKey = options.serviceKey ?? resolveServiceKey()
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const sleep = options.sleep ?? defaultSleep
  const fetchImpl = options.fetchImpl ?? fetch

  const url = buildRequestUrl(options.baseUrl, options.operation, { ...options.params, _type: "json" }, serviceKey)

  let lastError: PublicDataError | null = null

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let response: Response
    try {
      response = await fetchImpl(url, {
        signal: options.signal ?? AbortSignal.timeout(timeoutMs),
        headers: { accept: "application/json, text/xml;q=0.9" },
      })
    } catch (cause) {
      // 네트워크 오류·타임아웃. 호출자가 중단시킨 경우는 재시도하지 않는다.
      if (options.signal?.aborted) throw toRedactedError(cause, serviceKey.key, false)
      lastError = toRedactedError(cause, serviceKey.key, true)
      if (attempt === maxAttempts) break
      await sleep(backoffDelayMs(attempt))
      continue
    }

    if (response.status === 429) {
      lastError = new PublicDataError("공공데이터 API 호출 한도에 걸렸습니다(429).", {
        retryable: true,
        statusCode: 429,
      })
      if (attempt === maxAttempts) break
      await sleep(retryAfterMs(response) ?? backoffDelayMs(attempt))
      continue
    }

    const bodyText = await response.text()

    // 4xx/5xx여도 본문에 원인 코드가 들어 있어 먼저 해석한다.
    const serviceFault = parseXmlServiceFault(bodyText)
    if (serviceFault) {
      const fatal = FATAL_RESULT_CODES.has(serviceFault.code)
      lastError = new PublicDataError(
        `공공데이터 API 오류 [${serviceFault.code}] ${serviceFault.message}`,
        { retryable: !fatal, statusCode: response.status, resultCode: serviceFault.code },
      )
      if (fatal || attempt === maxAttempts) break
      await sleep(backoffDelayMs(attempt))
      continue
    }

    if (response.status >= 500) {
      lastError = new PublicDataError(`공공데이터 API 서버 오류(${response.status}).`, {
        retryable: true,
        statusCode: response.status,
      })
      if (attempt === maxAttempts) break
      await sleep(backoffDelayMs(attempt))
      continue
    }

    if (!response.ok) {
      // 인증·파라미터 오류. 재시도해도 같은 결과라 즉시 중단한다.
      throw new PublicDataError(`공공데이터 API 요청이 거부되었습니다(${response.status}).`, {
        retryable: false,
        statusCode: response.status,
      })
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(bodyText)
    } catch {
      throw new PublicDataError(
        "공공데이터 API 응답을 JSON으로 해석하지 못했습니다. 서비스 경로나 파라미터를 확인하세요.",
        { retryable: false, statusCode: response.status },
      )
    }

    const headerFault = parseJsonHeaderFault(parsed)
    if (headerFault) {
      const fatal = FATAL_RESULT_CODES.has(headerFault.code)
      const error = new PublicDataError(
        `공공데이터 API 오류 [${headerFault.code}] ${headerFault.message}`,
        { retryable: !fatal, statusCode: response.status, resultCode: headerFault.code },
      )
      if (fatal) throw error
      lastError = error
      if (attempt === maxAttempts) break
      await sleep(backoffDelayMs(attempt))
      continue
    }

    return parsed
  }

  throw lastError ?? new PublicDataError("공공데이터 API 호출에 실패했습니다.", { retryable: false })
}

/**
 * 정상 응답의 `resultCode`는 "00"이다.
 * "03"(NODATA_ERROR)은 조회 결과가 없다는 뜻이라 오류로 취급하지 않는다 —
 * 신규 개업이 없는 시군구를 매일 조회하면 정상적으로 발생한다.
 */
function parseJsonHeaderFault(parsed: unknown): { code: string; message: string } | null {
  const header = (parsed as { response?: { header?: { resultCode?: unknown; resultMsg?: unknown } } })?.response
    ?.header
  if (!header) return null

  const code = String(header.resultCode ?? "").trim()
  if (code === "" || code === "00" || code === "0") return null
  if (code === "03") return null

  return { code, message: String(header.resultMsg ?? "알 수 없는 오류") }
}

/**
 * 게이트웨이 단계 오류는 JSON을 요청해도 아래 XML로 돌아온다.
 *
 * <OpenAPI_ServiceResponse><cmmMsgHeader>
 *   <errMsg>NO_OPENAPI_SERVICE_ERROR</errMsg>
 *   <returnAuthMsg>해당 오픈API 서비스가 없거나 폐기됨</returnAuthMsg>
 *   <returnReasonCode>12</returnReasonCode>
 * </cmmMsgHeader></OpenAPI_ServiceResponse>
 */
function parseXmlServiceFault(bodyText: string): { code: string; message: string } | null {
  if (!bodyText.includes("cmmMsgHeader") && !bodyText.includes("returnReasonCode")) return null

  const code = matchTag(bodyText, "returnReasonCode")
  const authMsg = matchTag(bodyText, "returnAuthMsg")
  const errMsg = matchTag(bodyText, "errMsg")
  if (!code) return null

  return { code, message: authMsg ?? errMsg ?? "알 수 없는 오류" }
}

function matchTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}>\\s*([^<]*)\\s*</${tag}>`))
  return match ? match[1].trim() : null
}

function retryAfterMs(response: Response): number | null {
  const header = response.headers.get("retry-after")
  if (!header) return null

  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 60_000)

  const date = Date.parse(header)
  if (Number.isNaN(date)) return null
  return Math.max(0, Math.min(date - Date.now(), 60_000))
}

/** 지수 백오프 + jitter. 여러 커넥터가 동시에 재시도하며 몰리는 것을 막는다(§7.3). */
export function backoffDelayMs(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(1000 * 2 ** (attempt - 1), 16_000)
  return Math.round(base * (0.5 + random() * 0.5))
}

function toRedactedError(cause: unknown, secret: string, retryable: boolean): PublicDataError {
  const raw = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause)
  return new PublicDataError(redactSecret(raw, secret), { retryable })
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
