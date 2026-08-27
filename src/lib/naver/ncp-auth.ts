/**
 * NAVER Cloud Platform API 인증 헤더.
 *
 * NCP는 인증 방식이 **두 가지**이고 키 종류에 따라 다르다. 하나만 구현하면
 * 사용자가 가진 키 종류에 따라 401이 난다.
 *
 * 1. Application 방식 (AI·NAVER API 콘솔에서 발급)
 *    - Client ID / Client Secret. 짧은 영숫자 문자열.
 *    - 헤더에 그대로 실어 보낸다.
 *
 * 2. IAM 방식 (`ncp_iam_` 접두사)
 *    - Access Key ID / Secret Key.
 *    - **헤더에 그대로 넣으면 인증되지 않는다.** 요청마다 HMAC-SHA256 서명을 만들어야 한다.
 *
 * 키 접두사로 방식을 자동 판별한다. 사용자가 어느 콘솔에서 발급했는지 몰라도 동작하게 하려는 것이다.
 */

import { createHmac } from "node:crypto"

export type NcpCredentials = {
  accessKeyId: string
  secretKey: string
}

export type NcpAuthMode = "IAM_SIGNATURE_V2" | "APPLICATION_KEY"

/** IAM 키는 `ncp_iam_`으로 시작한다. */
export function detectAuthMode(credentials: NcpCredentials): NcpAuthMode {
  const looksLikeIam =
    credentials.accessKeyId.startsWith("ncp_iam_") || credentials.secretKey.startsWith("ncp_iam_")

  return looksLikeIam ? "IAM_SIGNATURE_V2" : "APPLICATION_KEY"
}

/**
 * signature v2 서명을 만든다.
 *
 * StringToSign = method + " " + path(쿼리 포함) + "\n" + timestamp + "\n" + accessKey
 * signature    = Base64(HmacSHA256(secretKey, StringToSign))
 *
 * `path`는 반드시 **쿼리스트링을 포함한 경로**여야 하고 호스트를 포함하면 안 된다.
 * 여기가 어긋나면 서명이 맞지 않아 원인을 찾기 어려운 401이 난다.
 */
export function buildSignatureV2(params: {
  method: string
  pathWithQuery: string
  timestampMs: number
  credentials: NcpCredentials
}): string {
  const { method, pathWithQuery, timestampMs, credentials } = params

  const stringToSign = `${method} ${pathWithQuery}\n${timestampMs}\n${credentials.accessKeyId}`

  return createHmac("sha256", credentials.secretKey).update(stringToSign).digest("base64")
}

/** 요청에 붙일 인증 헤더를 만든다. 값은 반환값 밖으로 나가지 않는다. */
export function buildNcpHeaders(params: {
  method: string
  url: string
  credentials: NcpCredentials
  now?: Date
}): Record<string, string> {
  const { method, url, credentials } = params
  const mode = detectAuthMode(credentials)

  if (mode === "APPLICATION_KEY") {
    return {
      "x-ncp-apigw-api-key-id": credentials.accessKeyId,
      "x-ncp-apigw-api-key": credentials.secretKey,
      accept: "application/json",
    }
  }

  const parsed = new URL(url)
  const pathWithQuery = `${parsed.pathname}${parsed.search}`
  const timestampMs = (params.now ?? new Date()).getTime()

  return {
    "x-ncp-apigw-timestamp": String(timestampMs),
    "x-ncp-iam-access-key": credentials.accessKeyId,
    "x-ncp-apigw-signature-v2": buildSignatureV2({
      method,
      pathWithQuery,
      timestampMs,
      credentials,
    }),
    accept: "application/json",
  }
}

/** 진단용. 값이나 부분정보를 노출하지 않는다(V2 §5.1). */
export function describeNcpCredentials(env: Record<string, string | undefined> = process.env): {
  configured: boolean
  mode: NcpAuthMode | null
  missing: string[]
} {
  const accessKeyId = env.NAVER_MAP_CLIENT_ID?.trim()
  const secretKey = env.NAVER_MAP_CLIENT_SECRET?.trim()

  const missing: string[] = []
  if (!accessKeyId) missing.push("NAVER_MAP_CLIENT_ID")
  if (!secretKey) missing.push("NAVER_MAP_CLIENT_SECRET")

  if (!accessKeyId || !secretKey) {
    // 한쪽만 있어도 어떤 방식인지는 알려줄 수 있다. 어느 키를 더 받아야 하는지 안내하기 위해서다.
    const partial = accessKeyId ?? secretKey
    const mode = partial?.startsWith("ncp_iam_") ? ("IAM_SIGNATURE_V2" as const) : null
    return { configured: false, mode, missing }
  }

  return { configured: true, mode: detectAuthMode({ accessKeyId, secretKey }), missing: [] }
}

export function readNcpCredentials(
  env: Record<string, string | undefined> = process.env,
): NcpCredentials | null {
  const accessKeyId = env.NAVER_MAP_CLIENT_ID?.trim()
  const secretKey = env.NAVER_MAP_CLIENT_SECRET?.trim()

  if (!accessKeyId || !secretKey) return null
  if (accessKeyId === "local-dev-placeholder") return null

  return { accessKeyId, secretKey }
}
