/**
 * 공공데이터 수집 표준 모델.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §7.4, §22 Phase 2
 */

export type OperationStatus = "OPEN" | "SUSPENDED" | "CLOSED" | "UNKNOWN"

/**
 * §7.4 NormalizedBusinessRecord.
 * 소스가 XML이든 JSON이든 커넥터를 통과하면 전부 이 모양이 된다.
 * 파이프라인의 나머지 단계(신규 판정·업종매핑·점수)는 이 타입만 안다.
 */
export type NormalizedBusinessRecord = {
  sourceCode: string
  sourceRecordId: string
  sourceUpdatedAt: string | null

  businessName: string
  normalizedBusinessName: string
  categoryRaw: string | null
  categoryCode: string | null
  statusRaw: string | null
  operationStatus: OperationStatus

  permitNumber: string | null
  businessNumberHash: string | null
  permitDate: string | null
  openedAt: string | null
  closedAt: string | null

  roadAddress: string | null
  lotAddress: string | null
  normalizedAddress: string | null
  sido: string | null
  /** 시군구1. `businesses.city`에 들어간다. */
  sigungu: string | null
  /** 시군구2(구를 둔 시의 구). `businesses.district`에 들어간다. 없으면 null. */
  district: string | null
  eupmyeondong: string | null

  publicPhone: string | null

  /**
   * §16.6: 소스가 좌표를 직접 주는 경우(HIRA의 XPos/YPos)를 구분한다.
   * null이면 지오코딩 큐로 보낸다.
   */
  latitude: number | null
  longitude: number | null

  rawPayloadChecksum: string
  collectedAt: string
}

/** 커넥터가 조회 대상을 지정하는 방식. 소스마다 지원 범위가 다르다. */
export type ConnectorRegionQuery = {
  /** 소스별 시도 코드. HIRA는 자체 코드(예: 서울 110000)를 쓴다. */
  sidoCode: string
  /** 소스별 시군구 코드. 생략하면 시도 전체를 조회한다. */
  sigunguCode?: string
}

export type FetchPageParams = {
  region: ConnectorRegionQuery
  /** 1부터 시작한다 (공공데이터포털 공통). */
  pageNo: number
  numOfRows: number
  signal?: AbortSignal
}

export type FetchPageResult = {
  records: NormalizedBusinessRecord[]
  /** 소스가 보고한 전체 건수. 페이지 루프 종료조건으로 쓴다. */
  totalCount: number
  pageNo: number
  numOfRows: number
  /**
   * §7.3: 스키마 검증에 실패해 격리된 행. 이것 때문에 페이지 전체를 버리지 않는다.
   * payload는 그대로 두되 키가 섞일 여지가 없는 소스 응답 조각만 담는다.
   */
  quarantined: QuarantinedRow[]
}

export type QuarantinedRow = {
  sourceRecordId: string | null
  reason: string
  payload: unknown
}

/**
 * §22 Phase 2의 `PublicDataConnector`.
 * 새 소스(LOCALDATA, 시도교육청)는 이 인터페이스만 구현하면 파이프라인에 붙는다.
 */
export type PublicDataConnector = {
  /** `data_sources.code`와 일치해야 한다. */
  readonly code: string
  readonly name: string
  readonly connectorVersion: number

  /**
   * 이 소스가 개설일 범위를 API 파라미터로 지원하는지.
   * HIRA는 지원하지 않아 수집측에서 `estbDd`를 필터링해야 한다(§6.3 API 제약).
   */
  readonly supportsDateRangeQuery: boolean

  fetchPage(params: FetchPageParams): Promise<FetchPageResult>
}
