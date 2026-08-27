import { describe, expect, it, vi } from "vitest"

import {
  createHiraHospitalConnector,
  createHiraPharmacyConnector,
  HIRA_HOSPITAL_ENDPOINT,
  HIRA_PHARMACY_ENDPOINT,
  normalizeHiraItem,
  parseHiraResponse,
  parseYyyyMmDd,
} from "@/features/public-data/connectors/hira"

/**
 * 아래 item은 활용가이드 `API/OpenAPI활용가이드_...docx`의 응답 예제를 그대로 옮긴 것이다.
 * 실제 응답 구조를 픽스처로 고정해 두면 소스가 필드를 바꿨을 때 테스트가 먼저 깨진다.
 */
const HOSPITAL_ITEM = {
  addr: "서울특별시 중랑구 신내로 156 (신내동)",
  clCd: "11",
  clCdNm: "종합병원",
  drTotCnt: "227",
  emdongNm: "신내동",
  estbDd: "20110309",
  hospUrl: "http://www.seoulmc.or.kr",
  postNo: "02053",
  sgguCd: "110019",
  sgguCdNm: "중랑구",
  sidoCd: "110000",
  sidoCdNm: "서울",
  telno: "02-2276-7000",
  XPos: "127.09854004628151",
  YPos: "37.6132113197367",
  yadmNm: "서울특별시서울의료원",
  ykiho: "JDQ4MTg4MSM1MSMkMSMkMCMkODkkMzgxMzUxIzExIyQyIyQ3IyQwMCQyNjEyMjIjNjEjJDEjJDgjJDgz",
}

const PHARMACY_ITEM = {
  addr: "서울특별시 중랑구 봉화산로 215 (신내동)",
  clCd: "81",
  clCdNm: "약국",
  distance: "0",
  emdongNm: "신내동",
  estbDd: "20001222",
  postNo: "131867",
  sgguCd: "110019",
  sgguCdNm: "중랑구",
  sidoCd: "110000",
  sidoCdNm: "서울",
  telno: "02-3422-3097",
  XPos: "127.0965441345503",
  YPos: "37.60765568913871",
  yadmNm: "온누리건강약국",
  ykiho: "JDQ4MTg4MSM1MSMkMSMkNCMkMDMkMzgxOTYxIzExIyQxIyQ3IyQ4MiQyNjEyMjIjODEjJDEjJDYjJDgz",
}

function responseWith(items: unknown, extra: Record<string, unknown> = {}) {
  return {
    response: {
      header: { resultCode: "00", resultMsg: "NORMAL SERVICE." },
      body: { items, numOfRows: 10, pageNo: 1, totalCount: 1, ...extra },
    },
  }
}

const CTX = { sourceCode: "HIRA_HOSPITAL", pageNo: 1, numOfRows: 10 }

describe("엔드포인트 상수", () => {
  it("폐기된 v1 경로를 쓰지 않는다", () => {
    // 활용가이드(2021-06-16)의 hospInfoService1/getHospBasisList1은
    // NO_OPENAPI_SERVICE_ERROR(12)를 반환한다. 실호출로 검증된 v2 경로여야 한다.
    expect(HIRA_HOSPITAL_ENDPOINT.baseUrl).toContain("hospInfoServicev2")
    expect(HIRA_HOSPITAL_ENDPOINT.operation).toBe("getHospBasisList")
    expect(HIRA_HOSPITAL_ENDPOINT.baseUrl).not.toContain("hospInfoService1")
  })

  it("약국 오퍼레이션명의 Parmacy 오타를 유지한다", () => {
    // 원 명세의 오타다. "Pharmacy"로 고치면 서비스가 없다는 오류가 난다.
    expect(HIRA_PHARMACY_ENDPOINT.operation).toBe("getParmacyBasisList")
  })
})

describe("normalizeHiraItem", () => {
  it("병원 항목을 표준 모델로 변환한다", () => {
    const record = normalizeHiraItem(HOSPITAL_ITEM, "HIRA_HOSPITAL", "2026-08-27T00:00:00.000Z")

    expect(record.sourceRecordId).toBe(HOSPITAL_ITEM.ykiho)
    expect(record.businessName).toBe("서울특별시서울의료원")
    expect(record.categoryRaw).toBe("종합병원")
    expect(record.categoryCode).toBe("11")
    expect(record.sido).toBe("서울")
    expect(record.sigungu).toBe("중랑구")
    expect(record.eupmyeondong).toBe("신내동")
    expect(record.publicPhone).toBe("0222767000")
    expect(record.operationStatus).toBe("OPEN")
  })

  it("estbDd를 실제 개설일로 해석한다 (V2 §8.2 basis=OPENED_AT)", () => {
    const record = normalizeHiraItem(HOSPITAL_ITEM, "HIRA_HOSPITAL", "2026-08-27T00:00:00.000Z")

    expect(record.openedAt).toBe("2011-03-09")
    // 인허가일이 아니라 개설일이므로 permitDate는 비워 둔다. 둘을 섞으면 신규 판정이 오염된다.
    expect(record.permitDate).toBeNull()
  })

  it("소스가 준 좌표를 그대로 쓴다 (Kakao 지오코딩 불필요)", () => {
    const record = normalizeHiraItem(HOSPITAL_ITEM, "HIRA_HOSPITAL", "2026-08-27T00:00:00.000Z")

    expect(record.longitude).toBeCloseTo(127.09854, 4)
    expect(record.latitude).toBeCloseTo(37.61321, 4)
  })

  it("사업자번호를 만들어내지 않는다 (V2 §7.5)", () => {
    // HIRA는 사업자번호를 제공하지 않는다. 없는 값을 채우면 중복판정이 틀어진다.
    const record = normalizeHiraItem(HOSPITAL_ITEM, "HIRA_HOSPITAL", "2026-08-27T00:00:00.000Z")

    expect(record.businessNumberHash).toBeNull()
    expect(record.permitNumber).toBeNull()
  })

  it("변경시각을 추측하지 않는다 (V2 §8.1)", () => {
    const record = normalizeHiraItem(HOSPITAL_ITEM, "HIRA_HOSPITAL", "2026-08-27T00:00:00.000Z")
    expect(record.sourceUpdatedAt).toBeNull()
  })

  it("주소를 도로명으로 단정하지 않는다", () => {
    // HIRA의 addr은 도로명·지번이 섞여 오고 어느 쪽인지 알려주지 않는다.
    // 도로명으로 단정하면 주소 품질 점수가 과대평가된다.
    const record = normalizeHiraItem(HOSPITAL_ITEM, "HIRA_HOSPITAL", "2026-08-27T00:00:00.000Z")

    expect(record.roadAddress).toBeNull()
    expect(record.lotAddress).toBe(HOSPITAL_ITEM.addr)
    expect(record.normalizedAddress).toContain("서울특별시 중랑구")
  })

  it("약국 항목도 같은 모델로 변환한다", () => {
    const record = normalizeHiraItem(PHARMACY_ITEM, "HIRA_PHARMACY", "2026-08-27T00:00:00.000Z")

    expect(record.businessName).toBe("온누리건강약국")
    expect(record.categoryRaw).toBe("약국")
    expect(record.openedAt).toBe("2000-12-22")
  })

  it("같은 내용이면 같은 checksum이 나온다", () => {
    // §7.1대로 7일치를 매일 재조회해도 내용이 그대로면 raw_business_events 행이 늘지 않아야 한다.
    const a = normalizeHiraItem(HOSPITAL_ITEM, "HIRA_HOSPITAL", "2026-08-27T00:00:00.000Z")
    const b = normalizeHiraItem({ ...HOSPITAL_ITEM }, "HIRA_HOSPITAL", "2026-08-28T00:00:00.000Z")

    expect(a.rawPayloadChecksum).toBe(b.rawPayloadChecksum)
  })

  it("내용이 바뀌면 checksum도 바뀐다", () => {
    const a = normalizeHiraItem(HOSPITAL_ITEM, "HIRA_HOSPITAL", "2026-08-27T00:00:00.000Z")
    const b = normalizeHiraItem(
      { ...HOSPITAL_ITEM, telno: "02-2276-7001" },
      "HIRA_HOSPITAL",
      "2026-08-27T00:00:00.000Z",
    )

    expect(a.rawPayloadChecksum).not.toBe(b.rawPayloadChecksum)
  })

  it("ykiho가 없으면 거부한다", () => {
    expect(() => normalizeHiraItem({ ...HOSPITAL_ITEM, ykiho: "" }, "HIRA_HOSPITAL", "x")).toThrow(/ykiho/)
  })

  it("기관명이 비면 거부한다", () => {
    expect(() => normalizeHiraItem({ ...HOSPITAL_ITEM, yadmNm: "  " }, "HIRA_HOSPITAL", "x")).toThrow(/yadmNm/)
  })

  it("좌표가 없거나 0이면 null로 둔다", () => {
    const record = normalizeHiraItem(
      { ...HOSPITAL_ITEM, XPos: "", YPos: "0" },
      "HIRA_HOSPITAL",
      "2026-08-27T00:00:00.000Z",
    )

    expect(record.longitude).toBeNull()
    expect(record.latitude).toBeNull()
  })

  it("전화번호가 없어도 레코드를 버리지 않는다 (V2 §2.3 방문 우선)", () => {
    const record = normalizeHiraItem(
      { ...HOSPITAL_ITEM, telno: null },
      "HIRA_HOSPITAL",
      "2026-08-27T00:00:00.000Z",
    )

    expect(record.publicPhone).toBeNull()
    expect(record.businessName).toBe("서울특별시서울의료원")
  })
})

describe("parseHiraResponse", () => {
  it("1건이면 items.item이 배열이 아니어도 처리한다", () => {
    const result = parseHiraResponse(responseWith({ item: HOSPITAL_ITEM }), CTX)

    expect(result.records).toHaveLength(1)
    expect(result.totalCount).toBe(1)
  })

  it("n건이면 배열로 처리한다", () => {
    const result = parseHiraResponse(
      responseWith({ item: [HOSPITAL_ITEM, PHARMACY_ITEM] }, { totalCount: 2 }),
      CTX,
    )

    expect(result.records).toHaveLength(2)
    expect(result.totalCount).toBe(2)
  })

  it("0건이면 빈 결과를 준다", () => {
    // 신규 개업이 없는 시군구를 조회하면 items가 빈 문자열로 온다.
    const result = parseHiraResponse(responseWith("", { totalCount: 0 }), CTX)

    expect(result.records).toHaveLength(0)
    expect(result.quarantined).toHaveLength(0)
    expect(result.totalCount).toBe(0)
  })

  it("잘못된 행 하나 때문에 페이지 전체를 버리지 않는다 (V2 §7.3)", () => {
    const broken = { ...HOSPITAL_ITEM, ykiho: "" }
    const result = parseHiraResponse(
      responseWith({ item: [HOSPITAL_ITEM, broken, PHARMACY_ITEM] }, { totalCount: 3 }),
      CTX,
    )

    expect(result.records).toHaveLength(2)
    expect(result.quarantined).toHaveLength(1)
    expect(result.quarantined[0].reason).toMatch(/ykiho/)
  })

  it("body가 없어도 던지지 않는다", () => {
    const result = parseHiraResponse({ response: { header: { resultCode: "03" } } }, CTX)
    expect(result.records).toHaveLength(0)
  })
})

describe("parseYyyyMmDd", () => {
  it("YYYYMMDD를 ISO 날짜로 바꾼다", () => {
    expect(parseYyyyMmDd("20110309")).toBe("2011-03-09")
  })

  it("구분자가 섞여 있어도 처리한다", () => {
    expect(parseYyyyMmDd("2011.03.09")).toBe("2011-03-09")
  })

  it("존재하지 않는 날짜를 거른다", () => {
    expect(parseYyyyMmDd("20250230")).toBeNull()
  })

  it("길이가 맞지 않으면 null이다", () => {
    expect(parseYyyyMmDd("201103")).toBeNull()
    expect(parseYyyyMmDd("")).toBeNull()
    expect(parseYyyyMmDd(null)).toBeNull()
  })

  it("1900년 이전은 오류값으로 본다", () => {
    expect(parseYyyyMmDd("18991231")).toBeNull()
  })
})

describe("커넥터", () => {
  it("지역 코드를 요청 파라미터로 넘긴다", async () => {
    const fetchJson = vi.fn(async () => responseWith({ item: HOSPITAL_ITEM }))
    const connector = createHiraHospitalConnector({ fetchJson })

    await connector.fetchPage({
      region: { sidoCode: "110000", sigunguCode: "110019" },
      pageNo: 2,
      numOfRows: 100,
    })

    expect(fetchJson).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: HIRA_HOSPITAL_ENDPOINT.baseUrl,
        operation: HIRA_HOSPITAL_ENDPOINT.operation,
        params: expect.objectContaining({
          sidoCd: "110000",
          sgguCd: "110019",
          pageNo: "2",
          numOfRows: "100",
        }),
      }),
    )
  })

  it("시군구를 생략하면 시도 전체를 조회한다", async () => {
    const fetchJson = vi.fn(async () => responseWith({ item: HOSPITAL_ITEM }))
    const connector = createHiraHospitalConnector({ fetchJson })

    await connector.fetchPage({ region: { sidoCode: "110000" }, pageNo: 1, numOfRows: 10 })

    expect(fetchJson).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.not.objectContaining({ sgguCd: expect.anything() }),
      }),
    )
  })

  it("개설일 범위 조회를 지원하지 않는다고 선언한다", () => {
    // 수집 파이프라인이 이 플래그를 보고 수집측 필터링으로 전환한다(V2 §6.3).
    expect(createHiraHospitalConnector().supportsDateRangeQuery).toBe(false)
    expect(createHiraPharmacyConnector().supportsDateRangeQuery).toBe(false)
  })

  it("소스 코드가 data_sources.code와 일치한다", () => {
    expect(createHiraHospitalConnector().code).toBe("HIRA_HOSPITAL")
    expect(createHiraPharmacyConnector().code).toBe("HIRA_PHARMACY")
  })
})
