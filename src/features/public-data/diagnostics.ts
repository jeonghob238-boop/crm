/**
 * 공공데이터 연결진단.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §5.5
 *
 * 반환값에 키, 요청 쿼리 전체, 원본 인증 오류 본문을 넣지 않는다.
 * `configured`는 boolean만이고 `last4` 같은 부분정보도 노출하지 않는다(§5.1).
 */

import { PublicDataError } from "./request"
import { PUBLIC_DATA_CONNECTORS } from "./registry"
import { describeServiceKey } from "./service-key"
import type { PublicDataConnector } from "./types"

export type SourceDiagnostic = {
  source: string
  name: string
  configured: boolean
  reachable: boolean
  statusCode: number | null
  resultCode: string | null
  checkedAt: string
  message: string
}

/**
 * 진단용 최소 조회 지역. 실제 수집이 아니라 "인증과 경로가 살아있는지"만 본다.
 * 서울 중랑구는 병원·약국이 모두 존재해 0건 응답과 오류를 구분하기 좋다.
 */
const PROBE_REGION = { sidoCode: "110000", sigunguCode: "110019" } as const

export async function diagnoseConnector(
  connector: PublicDataConnector,
  options: { signal?: AbortSignal } = {},
): Promise<SourceDiagnostic> {
  const keyState = describeServiceKey()
  const checkedAt = new Date().toISOString()

  const base = {
    source: connector.code,
    name: connector.name,
    configured: keyState.configured,
    checkedAt,
  }

  if (!keyState.configured) {
    return {
      ...base,
      reachable: false,
      statusCode: null,
      resultCode: null,
      message: "인증키가 설정되지 않았습니다.",
    }
  }

  try {
    const result = await connector.fetchPage({
      region: PROBE_REGION,
      pageNo: 1,
      numOfRows: 1,
      signal: options.signal,
    })

    return {
      ...base,
      reachable: true,
      statusCode: 200,
      resultCode: "00",
      message: `정상 연결 (조회 가능 건수 ${result.totalCount.toLocaleString("ko-KR")}건)`,
    }
  } catch (error) {
    if (error instanceof PublicDataError) {
      return {
        ...base,
        reachable: false,
        statusCode: error.statusCode,
        resultCode: error.resultCode,
        // PublicDataError의 message는 이미 키가 제거된 상태다(request.ts 참고).
        message: error.message,
      }
    }

    // 예상 못 한 오류의 원문에는 키가 섞일 수 있으므로 그대로 노출하지 않는다.
    return {
      ...base,
      reachable: false,
      statusCode: null,
      resultCode: null,
      message: "연결 확인 중 알 수 없는 오류가 발생했습니다.",
    }
  }
}

export async function diagnoseAllConnectors(
  options: { signal?: AbortSignal } = {},
): Promise<SourceDiagnostic[]> {
  return Promise.all(PUBLIC_DATA_CONNECTORS.map((connector) => diagnoseConnector(connector, options)))
}
