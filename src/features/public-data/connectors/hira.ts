/**
 * 건강보험심사평가원(HIRA) 병원·약국 정보서비스 커넥터.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §6.1, §7.4, §22 Phase 2
 *
 * ── 엔드포인트에 관한 경고 ────────────────────────────────────────────
 * `API/OpenAPI활용가이드_...(병원정보서비스)_210616.docx`(v1.2, 2021-06-16)에 적힌
 * `hospInfoService1/getHospBasisList1`은 **폐기되었다**. 호출하면
 * `returnReasonCode=12 NO_OPENAPI_SERVICE_ERROR`를 반환한다.
 * 아래 경로는 2026-08-27에 실제 호출로 검증한 값이다(§22 Phase 2:
 * "이름만 보고 endpoint를 추측하지 않는다").
 *
 * 약국 오퍼레이션명 `getParmacyBasisList`의 `Parmacy` 오타는 원 명세 그대로다. 고치면 안 된다.
 * ──────────────────────────────────────────────────────────────────
 *
 * 이 소스의 성격:
 * - `estbDd`(개설일자)가 실제 개설일이라 §8.2의 `basis=OPENED_AT`, `confidence=HIGH`가 된다.
 * - `XPos`/`YPos`를 직접 제공해 별도 지오코딩이 필요 없다.
 * - **개설일 범위 검색 파라미터가 없다.** 시도·시군구로 조회한 뒤 수집측에서 필터링해야 한다.
 * - 사업자등록번호를 제공하지 않는다 → `businessNumberHash`는 항상 null이다.
 */

import { normalizeAddress } from "@/features/importer/normalize-address"
import { normalizeBusinessName } from "@/features/importer/normalize-name"
import { normalizePhone } from "@/features/importer/normalize-phone"

import { checksumOf } from "../checksum"
import { splitSigungu } from "../regions/split-sigungu"
import { requestPublicDataJson } from "../request"
import type {
  FetchPageParams,
  FetchPageResult,
  NormalizedBusinessRecord,
  PublicDataConnector,
  QuarantinedRow,
} from "../types"

const HIRA_BASE = "http://apis.data.go.kr/B551182"

export const HIRA_HOSPITAL_ENDPOINT = {
  baseUrl: `${HIRA_BASE}/hospInfoServicev2`,
  operation: "getHospBasisList",
} as const

export const HIRA_PHARMACY_ENDPOINT = {
  baseUrl: `${HIRA_BASE}/pharmacyInfoService`,
  operation: "getParmacyBasisList",
} as const

/** 병원·약국 응답의 공통 항목. 병원은 진료과목별 의사 수가 더 붙지만 영업에 쓰지 않는다. */
type HiraItem = {
  ykiho?: unknown
  yadmNm?: unknown
  clCd?: unknown
  clCdNm?: unknown
  sidoCd?: unknown
  sidoCdNm?: unknown
  sgguCd?: unknown
  sgguCdNm?: unknown
  emdongNm?: unknown
  postNo?: unknown
  addr?: unknown
  telno?: unknown
  estbDd?: unknown
  XPos?: unknown
  YPos?: unknown
}

export type HiraConnectorOptions = {
  code: string
  name: string
  baseUrl: string
  operation: string
  /**
   * 병원 API의 `clCd`(종별코드) 같은 소스 고유 고정 필터.
   * 지정하면 모든 요청에 그대로 실린다.
   */
  fixedParams?: Record<string, string>
  fetchJson?: typeof requestPublicDataJson
}

export function createHiraConnector(options: HiraConnectorOptions): PublicDataConnector {
  const fetchJson = options.fetchJson ?? requestPublicDataJson

  return {
    code: options.code,
    name: options.name,
    connectorVersion: 1,
    // §6.3: HIRA는 개설일 범위 조회를 지원하지 않는다.
    supportsDateRangeQuery: false,

    async fetchPage(params: FetchPageParams): Promise<FetchPageResult> {
      const query: Record<string, string> = {
        ...options.fixedParams,
        pageNo: String(params.pageNo),
        numOfRows: String(params.numOfRows),
        sidoCd: params.region.sidoCode,
      }
      if (params.region.sigunguCode) query.sgguCd = params.region.sigunguCode

      const payload = await fetchJson({
        baseUrl: options.baseUrl,
        operation: options.operation,
        params: query,
        signal: params.signal,
      })

      return parseHiraResponse(payload, {
        sourceCode: options.code,
        pageNo: params.pageNo,
        numOfRows: params.numOfRows,
      })
    },
  }
}

export function createHiraHospitalConnector(
  overrides: Partial<HiraConnectorOptions> = {},
): PublicDataConnector {
  return createHiraConnector({
    code: "HIRA_HOSPITAL",
    name: "건강보험심사평가원 병원정보서비스",
    ...HIRA_HOSPITAL_ENDPOINT,
    ...overrides,
  })
}

export function createHiraPharmacyConnector(
  overrides: Partial<HiraConnectorOptions> = {},
): PublicDataConnector {
  return createHiraConnector({
    code: "HIRA_PHARMACY",
    name: "건강보험심사평가원 약국정보서비스",
    ...HIRA_PHARMACY_ENDPOINT,
    ...overrides,
  })
}

/**
 * §7.3: "하나의 잘못된 행 때문에 전체 페이지를 폐기하지 말고 quarantine에 저장한다."
 * 그래서 행 단위로 try/catch 하고, 실패한 행만 따로 담아 돌려준다.
 */
export function parseHiraResponse(
  payload: unknown,
  context: { sourceCode: string; pageNo: number; numOfRows: number },
): FetchPageResult {
  const body = (payload as { response?: { body?: unknown } })?.response?.body as
    | {
        items?: unknown
        totalCount?: unknown
        pageNo?: unknown
        numOfRows?: unknown
      }
    | undefined

  // 조회 결과가 없으면 body 자체가 비거나 items가 빈 문자열로 온다. 오류가 아니다.
  const items = toItemArray(body?.items)
  const collectedAt = new Date().toISOString()

  const records: NormalizedBusinessRecord[] = []
  const quarantined: QuarantinedRow[] = []

  for (const item of items) {
    try {
      records.push(normalizeHiraItem(item, context.sourceCode, collectedAt))
    } catch (error) {
      quarantined.push({
        sourceRecordId: typeof item?.ykiho === "string" ? item.ykiho : null,
        reason: error instanceof Error ? error.message : String(error),
        payload: item,
      })
    }
  }

  return {
    records,
    totalCount: toInt(body?.totalCount) ?? records.length,
    pageNo: toInt(body?.pageNo) ?? context.pageNo,
    numOfRows: toInt(body?.numOfRows) ?? context.numOfRows,
    quarantined,
  }
}

/**
 * `items`는 건수에 따라 모양이 셋 중 하나다.
 *  - 0건: `""`(빈 문자열) 또는 없음
 *  - 1건: `{ item: {...} }` (배열이 아니다)
 *  - n건: `{ item: [...] }`
 */
function toItemArray(items: unknown): HiraItem[] {
  if (!items || typeof items !== "object") return []
  const item = (items as { item?: unknown }).item
  if (!item) return []
  if (Array.isArray(item)) return item as HiraItem[]
  return [item as HiraItem]
}

export function normalizeHiraItem(
  item: HiraItem,
  sourceCode: string,
  collectedAt: string,
): NormalizedBusinessRecord {
  const sourceRecordId = toTrimmedString(item.ykiho)
  if (!sourceRecordId) throw new Error("ykiho(암호화 요양기호)가 없어 레코드를 식별할 수 없습니다.")

  const businessName = toTrimmedString(item.yadmNm)
  if (!businessName) throw new Error("yadmNm(기관명)이 비어 있습니다.")

  const address = toTrimmedString(item.addr)
  const name = normalizeBusinessName(businessName)
  const phone = normalizePhone(toTrimmedString(item.telno))

  // HIRA의 `addr`은 도로명·지번이 섞여 오지만 어느 쪽인지 알려주지 않는다.
  // 도로명 자리에 넣으면 normalizeAddress가 isRoadAddress=true로 단정해버리므로
  // 지번 자리에 넣어 "도로명 여부 미상"으로 남긴다. 주소 품질 점수가 과대평가되지 않는다.
  const normalizedAddress = address ? normalizeAddress({ addressRoad: null, addressLot: address }) : null

  const openedAt = parseYyyyMmDd(toTrimmedString(item.estbDd))

  const sido = toTrimmedString(item.sidoCdNm)
  const rawSigungu = toTrimmedString(item.sgguCdNm)
  const split = sido && rawSigungu ? splitSigungu(sido, rawSigungu) : null

  return {
    sourceCode,
    sourceRecordId,
    // HIRA는 레코드 단위 변경시각을 제공하지 않는다. 추측해서 채우지 않는다(§8.1).
    sourceUpdatedAt: null,

    businessName: name.raw,
    normalizedBusinessName: name.normalized,
    categoryRaw: toTrimmedString(item.clCdNm),
    categoryCode: toTrimmedString(item.clCd),
    // 이 API는 폐업 기관을 애초에 반환하지 않으므로 조회된 것은 영업 중으로 본다.
    statusRaw: null,
    operationStatus: "OPEN",

    // 요양기호는 인허가번호가 아니지만 이 소스 안에서 기관을 고유하게 식별한다(§8.4 1순위).
    permitNumber: null,
    // §7.5: HIRA는 사업자번호를 제공하지 않는다. 없는 값을 만들어내지 않는다.
    businessNumberHash: null,
    permitDate: null,
    openedAt,
    closedAt: null,

    roadAddress: null,
    lotAddress: address,
    normalizedAddress: normalizedAddress?.normalized ?? null,
    // 시도명은 HIRA가 "서울"처럼 축약형으로 준다. 기존 주소 정규화의 표준화 규칙과 자리가 맞는다.
    sido: sido ?? normalizedAddress?.province ?? null,
    // HIRA는 "부천원미구"처럼 시군구를 한 덩어리로 준다. 표준 행정구역으로 분해하지 않으면
    // §9.1의 지역 필터(city='부천시')에 한 건도 걸리지 않는다.
    sigungu: split?.city ?? normalizedAddress?.city ?? null,
    district: split?.district ?? normalizedAddress?.district ?? null,
    eupmyeondong: toTrimmedString(item.emdongNm) ?? normalizedAddress?.dong ?? null,

    publicPhone: phone.normalized,

    latitude: toCoordinate(item.YPos),
    longitude: toCoordinate(item.XPos),

    rawPayloadChecksum: checksumOf(item),
    collectedAt,
  }
}

/** `20110309` -> `2011-03-09`. 형식이 어긋나거나 비현실적인 값은 null로 만든다. */
export function parseYyyyMmDd(value: string | null): string | null {
  if (!value) return null
  const digits = value.replace(/[^0-9]/g, "")
  if (digits.length !== 8) return null

  const year = Number(digits.slice(0, 4))
  const month = Number(digits.slice(4, 6))
  const day = Number(digits.slice(6, 8))

  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null

  const date = new Date(Date.UTC(year, month - 1, day))
  // 존재하지 않는 날짜(예: 20250230)를 거른다.
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null
  }

  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`
}

/**
 * 약국 응답의 `distance`처럼 지수표기(`1.02467E03`)로 오는 숫자가 있어 Number()로 넉넉히 받되,
 * 좌표 범위를 벗어나면 버린다. 한국 밖 좌표는 지오코딩 오류이므로 채택하지 않는다.
 */
function toCoordinate(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed === 0) return null
  if (Math.abs(parsed) > 180) return null
  return parsed
}

function toTrimmedString(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text === "" ? null : text
}

function toInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null
}
