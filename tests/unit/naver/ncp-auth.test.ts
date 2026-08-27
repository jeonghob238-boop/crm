import { createHmac } from "node:crypto"
import { describe, expect, it } from "vitest"

import {
  buildNcpHeaders,
  buildSignatureV2,
  describeNcpCredentials,
  detectAuthMode,
  readNcpCredentials,
} from "@/lib/naver/ncp-auth"

/** 전부 이 파일에서 만든 가짜 값이다 (V2 §5.1: 테스트에 실제 키를 넣지 않는다). */
const IAM = { accessKeyId: "ncp_iam_BPASKfakeAccessKeyForTests", secretKey: "ncp_iam_BPKMKfakeSecretForTests" }
const APP = { accessKeyId: "fakeClientId123", secretKey: "fakeClientSecret456" }

describe("인증 방식 판별", () => {
  it("ncp_iam_ 접두사는 IAM 서명 방식이다", () => {
    expect(detectAuthMode(IAM)).toBe("IAM_SIGNATURE_V2")
  })

  it("한쪽만 ncp_iam_이어도 IAM으로 본다", () => {
    // 사용자가 Access Key ID만 IAM에서 가져오는 실수를 해도 올바른 방식을 고르게 한다.
    expect(detectAuthMode({ accessKeyId: "ncp_iam_x", secretKey: "plain" })).toBe("IAM_SIGNATURE_V2")
    expect(detectAuthMode({ accessKeyId: "plain", secretKey: "ncp_iam_y" })).toBe("IAM_SIGNATURE_V2")
  })

  it("일반 키는 Application 방식이다", () => {
    expect(detectAuthMode(APP)).toBe("APPLICATION_KEY")
  })
})

describe("signature v2", () => {
  it("명세가 정한 StringToSign으로 서명한다", () => {
    const timestampMs = 1_700_000_000_000
    const pathWithQuery = "/map-geocode/v2/geocode?query=%EB%B6%80%EC%B2%9C"

    const signature = buildSignatureV2({
      method: "GET",
      pathWithQuery,
      timestampMs,
      credentials: IAM,
    })

    // StringToSign = method + " " + path + "\n" + timestamp + "\n" + accessKey
    const expected = createHmac("sha256", IAM.secretKey)
      .update(`GET ${pathWithQuery}\n${timestampMs}\n${IAM.accessKeyId}`)
      .digest("base64")

    expect(signature).toBe(expected)
  })

  it("쿼리스트링이 서명에 포함된다", () => {
    // 쿼리를 빼면 원인을 찾기 어려운 401이 난다.
    const a = buildSignatureV2({ method: "GET", pathWithQuery: "/p?query=a", timestampMs: 1, credentials: IAM })
    const b = buildSignatureV2({ method: "GET", pathWithQuery: "/p?query=b", timestampMs: 1, credentials: IAM })

    expect(a).not.toBe(b)
  })

  it("timestamp가 다르면 서명이 다르다", () => {
    const a = buildSignatureV2({ method: "GET", pathWithQuery: "/p", timestampMs: 1, credentials: IAM })
    const b = buildSignatureV2({ method: "GET", pathWithQuery: "/p", timestampMs: 2, credentials: IAM })

    expect(a).not.toBe(b)
  })
})

describe("헤더 생성", () => {
  const url = "https://maps.apigw.ntruss.com/map-geocode/v2/geocode?query=test"

  it("IAM은 서명 헤더 3종을 만든다", () => {
    const headers = buildNcpHeaders({ method: "GET", url, credentials: IAM, now: new Date(1_700_000_000_000) })

    expect(headers).toHaveProperty("x-ncp-apigw-timestamp")
    expect(headers).toHaveProperty("x-ncp-iam-access-key", IAM.accessKeyId)
    expect(headers).toHaveProperty("x-ncp-apigw-signature-v2")
    // IAM 방식에서는 secret을 헤더에 그대로 싣지 않는다.
    expect(JSON.stringify(headers)).not.toContain(IAM.secretKey)
  })

  it("Application은 키를 그대로 싣는다", () => {
    const headers = buildNcpHeaders({ method: "GET", url, credentials: APP })

    expect(headers).toHaveProperty("x-ncp-apigw-api-key-id", APP.accessKeyId)
    expect(headers).toHaveProperty("x-ncp-apigw-api-key", APP.secretKey)
    expect(headers).not.toHaveProperty("x-ncp-apigw-signature-v2")
  })

  it("서명에 호스트를 포함하지 않는다", () => {
    // path만 서명해야 한다. 호스트가 섞이면 서명이 맞지 않는다.
    const headers = buildNcpHeaders({ method: "GET", url, credentials: IAM, now: new Date(1_700_000_000_000) })

    const expected = buildSignatureV2({
      method: "GET",
      pathWithQuery: "/map-geocode/v2/geocode?query=test",
      timestampMs: 1_700_000_000_000,
      credentials: IAM,
    })

    expect(headers["x-ncp-apigw-signature-v2"]).toBe(expected)
  })
})

describe("진단 (값 노출 없음)", () => {
  it("둘 다 있으면 configured=true", () => {
    const result = describeNcpCredentials({
      NAVER_MAP_CLIENT_ID: IAM.accessKeyId,
      NAVER_MAP_CLIENT_SECRET: IAM.secretKey,
    })

    expect(result.configured).toBe(true)
    expect(result.mode).toBe("IAM_SIGNATURE_V2")
    expect(result.missing).toEqual([])
  })

  it("빠진 변수 이름을 알려준다", () => {
    const result = describeNcpCredentials({ NAVER_MAP_CLIENT_SECRET: IAM.secretKey })

    expect(result.configured).toBe(false)
    expect(result.missing).toEqual(["NAVER_MAP_CLIENT_ID"])
    // 한쪽만 있어도 어느 방식인지는 알려준다.
    expect(result.mode).toBe("IAM_SIGNATURE_V2")
  })

  it("키 값을 노출하지 않는다", () => {
    const result = describeNcpCredentials({
      NAVER_MAP_CLIENT_ID: IAM.accessKeyId,
      NAVER_MAP_CLIENT_SECRET: IAM.secretKey,
    })

    expect(JSON.stringify(result)).not.toContain(IAM.secretKey)
    expect(JSON.stringify(result)).not.toContain(IAM.accessKeyId)
  })
})

describe("readNcpCredentials", () => {
  it("둘 다 있어야 자격증명을 준다", () => {
    expect(readNcpCredentials({ NAVER_MAP_CLIENT_SECRET: "x" })).toBeNull()
    expect(readNcpCredentials({ NAVER_MAP_CLIENT_ID: "x" })).toBeNull()
    expect(readNcpCredentials({})).toBeNull()
  })

  it("placeholder는 미설정으로 본다", () => {
    expect(
      readNcpCredentials({
        NAVER_MAP_CLIENT_ID: "local-dev-placeholder",
        NAVER_MAP_CLIENT_SECRET: "x",
      }),
    ).toBeNull()
  })
})
