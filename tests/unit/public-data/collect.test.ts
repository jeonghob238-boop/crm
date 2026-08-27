import { describe, expect, it, vi } from "vitest"

import {
  collectFromSource,
  type CollectionRepository,
  type ScoredFields,
} from "@/features/public-data/collect"
import { PublicDataError } from "@/features/public-data/request"
import type {
  FetchPageResult,
  NormalizedBusinessRecord,
  PublicDataConnector,
} from "@/features/public-data/types"

const NOW = new Date("2026-08-27T09:00:00.000Z")

function daysAgo(n: number): string {
  return new Date(Date.UTC(2026, 7, 27) - n * 86_400_000).toISOString().slice(0, 10)
}

function record(overrides: Partial<NormalizedBusinessRecord> = {}): NormalizedBusinessRecord {
  return {
    sourceCode: "HIRA_HOSPITAL",
    sourceRecordId: "ykiho-1",
    sourceUpdatedAt: null,
    businessName: "곰치과의원",
    normalizedBusinessName: "곰치과의원",
    categoryRaw: "치과의원",
    categoryCode: "51",
    statusRaw: null,
    operationStatus: "OPEN",
    permitNumber: null,
    businessNumberHash: null,
    permitDate: null,
    openedAt: daysAgo(7),
    closedAt: null,
    roadAddress: null,
    lotAddress: "인천 부평구 부평대로 100",
    normalizedAddress: "인천 부평구 부평대로 100",
    sido: "인천",
    sigungu: "부평구",
    district: null,
    eupmyeondong: "부평동",
    publicPhone: "0321234567",
    latitude: 37.49,
    longitude: 126.72,
    rawPayloadChecksum: "checksum-1",
    collectedAt: NOW.toISOString(),
    ...overrides,
  }
}

/**
 * 실제 DB 대신 쓰는 인메모리 저장소.
 * `raw_business_events`의 unique 제약을 그대로 흉내내야 "재실행 중복 0건"을 진짜로 검증할 수 있다.
 */
function createFakeRepository() {
  const seenPayloads = new Set<string>()
  const businesses = new Map<string, { record: NormalizedBusinessRecord; scored: ScoredFields }>()
  const sourceLinks = new Map<string, { sourceCode: string; sourceRecordId: string }[]>()
  const reviews: { existingId: string; newId: string }[] = []
  const quarantined: unknown[] = []
  let nextId = 1

  const repository: CollectionRepository = {
    async saveRawEvent(event) {
      const key = `${event.sourceRecordId}|${event.payloadChecksum}`
      if (seenPayloads.has(key)) return { isNew: false }
      seenPayloads.add(key)
      return { isNew: true }
    },
    async findMatchCandidates(incoming) {
      return [...businesses.entries()].map(([id, stored]) => ({
        id,
        sourceLinks: sourceLinks.get(id) ?? [],
        permitNumber: stored.record.permitNumber,
        permitCategory: stored.record.categoryCode,
        businessNumberHash: stored.record.businessNumberHash,
        normalizedName: stored.record.normalizedBusinessName,
        normalizedAddress: stored.record.normalizedAddress,
        phoneNormalized: stored.record.publicPhone,
        latitude: stored.record.latitude,
        longitude: stored.record.longitude,
        categoryCode: stored.record.categoryCode,
      }))
      void incoming
    },
    async insertBusiness(rec, scored) {
      const id = `biz-${nextId++}`
      businesses.set(id, { record: rec, scored })
      return id
    },
    async updateBusiness(id, rec, scored) {
      businesses.set(id, { record: rec, scored })
    },
    async linkSourceRecord(id, rec) {
      const list = sourceLinks.get(id) ?? []
      const exists = list.some(
        (l) => l.sourceCode === rec.sourceCode && l.sourceRecordId === rec.sourceRecordId,
      )
      if (!exists) list.push({ sourceCode: rec.sourceCode, sourceRecordId: rec.sourceRecordId })
      sourceLinks.set(id, list)
    },
    async enqueueDuplicateReview(existingId, newId) {
      reviews.push({ existingId, newId })
    },
    async quarantine(row) {
      quarantined.push(row)
    },
  }

  return { repository, businesses, reviews, quarantined, sourceLinks }
}

function createConnector(pages: FetchPageResult[]): PublicDataConnector {
  let call = 0
  return {
    code: "HIRA_HOSPITAL",
    name: "테스트 커넥터",
    connectorVersion: 1,
    supportsDateRangeQuery: false,
    fetchPage: vi.fn(async () => pages[Math.min(call++, pages.length - 1)]),
  }
}

function page(records: NormalizedBusinessRecord[], totalCount?: number): FetchPageResult {
  return {
    records,
    totalCount: totalCount ?? records.length,
    pageNo: 1,
    numOfRows: 1000,
    quarantined: [],
  }
}

const REGIONS = [{ sidoCode: "220000", sigunguCode: "220003" }]

describe("기본 수집", () => {
  it("신규 업체를 저장한다", async () => {
    const { repository, businesses } = createFakeRepository()
    const connector = createConnector([page([record()])])

    const summary = await collectFromSource({ connector, regions: REGIONS, repository, now: NOW })

    expect(summary.status).toBe("SUCCESS")
    expect(summary.newCount).toBe(1)
    expect(businesses.size).toBe(1)
  })

  it("신규 판정 결과를 함께 저장한다", async () => {
    const { repository, businesses } = createFakeRepository()
    const connector = createConnector([page([record({ openedAt: daysAgo(7) })])])

    await collectFromSource({ connector, regions: REGIONS, repository, now: NOW })

    const stored = [...businesses.values()][0]
    expect(stored.scored.businessStartDate).toBe(daysAgo(7))
    expect(stored.scored.startDateBasis).toBe("OPENED_AT")
    expect(stored.scored.startDateConfidence).toBe("HIGH")
    expect(stored.scored.freshnessTier).toBe("S")
  })
})

/** Phase 2 완료조건: "재실행시 중복 0건". 이 파일에서 가장 중요한 블록이다. */
describe("재실행 시 중복 0건 (Phase 2 완료조건)", () => {
  it("같은 데이터를 두 번 수집해도 업체가 늘지 않는다", async () => {
    const { repository, businesses } = createFakeRepository()

    const first = await collectFromSource({
      connector: createConnector([page([record()])]),
      regions: REGIONS,
      repository,
      now: NOW,
    })
    const second = await collectFromSource({
      connector: createConnector([page([record()])]),
      regions: REGIONS,
      repository,
      now: NOW,
    })

    expect(first.newCount).toBe(1)
    expect(second.newCount).toBe(0)
    expect(second.duplicateCount).toBe(1)
    expect(businesses.size).toBe(1)
  })

  it("7일치를 매일 재조회하는 상황에서도 업체가 늘지 않는다", async () => {
    // §7.1: 반영 지연·뒤늦은 수정·일시적 실패를 흡수하려 매일 D-7~오늘을 다시 훑는다.
    const { repository, businesses } = createFakeRepository()
    // 두 레코드를 실제로 다른 업체로 만든다. 상호·주소·전화가 같으면
    // §8.4 4순위가 같은 업체로 병합하는 게 정상 동작이라 테스트 의도가 흐려진다.
    const records = [
      record({ sourceRecordId: "a", rawPayloadChecksum: "ca" }),
      record({
        sourceRecordId: "b",
        rawPayloadChecksum: "cb",
        businessName: "바다약국",
        normalizedBusinessName: "바다약국",
        normalizedAddress: "인천 부평구 부평대로 200",
        publicPhone: "0327654321",
        latitude: 37.5,
        longitude: 126.73,
      }),
    ]

    for (let day = 0; day < 7; day++) {
      await collectFromSource({
        connector: createConnector([page(records)]),
        regions: REGIONS,
        repository,
        now: NOW,
      })
    }

    expect(businesses.size).toBe(2)
  })

  it("내용이 실제로 바뀌면 갱신한다", async () => {
    const { repository, businesses } = createFakeRepository()

    await collectFromSource({
      connector: createConnector([page([record()])]),
      regions: REGIONS,
      repository,
      now: NOW,
    })

    // 전화번호가 바뀌어 checksum이 달라진 같은 레코드
    const changed = record({ publicPhone: "0329999999", rawPayloadChecksum: "checksum-2" })
    const summary = await collectFromSource({
      connector: createConnector([page([changed])]),
      regions: REGIONS,
      repository,
      now: NOW,
    })

    expect(summary.updatedCount).toBe(1)
    expect(summary.newCount).toBe(0)
    expect(businesses.size).toBe(1)
    expect([...businesses.values()][0].record.publicPhone).toBe("0329999999")
  })

  it("전화번호만 바뀐 오래된 업체가 신규로 올라오지 않는다 (V2 §8.5)", async () => {
    const { repository } = createFakeRepository()
    const old = record({ openedAt: "2025-03-01" })

    const summary = await collectFromSource({
      connector: createConnector([page([old])]),
      regions: REGIONS,
      repository,
      now: NOW,
      maxAgeDays: 180,
    })

    // 개업 기준일이 오래되어 저장 대상이 아니다.
    expect(summary.newCount).toBe(0)
    expect(summary.skippedStaleCount).toBe(1)
  })
})

describe("오래된 업체 필터링 (V2 §6.3 날짜 파라미터 부재 보완)", () => {
  it("maxAgeDays를 주면 OLD 업체를 건너뛴다", async () => {
    const { repository } = createFakeRepository()
    const records = [record({ sourceRecordId: "new", rawPayloadChecksum: "c1", openedAt: daysAgo(5) }),
                     record({ sourceRecordId: "old", rawPayloadChecksum: "c2", openedAt: daysAgo(900) })]

    const summary = await collectFromSource({
      connector: createConnector([page(records)]),
      regions: REGIONS,
      repository,
      now: NOW,
      maxAgeDays: 180,
    })

    expect(summary.newCount).toBe(1)
    expect(summary.skippedStaleCount).toBe(1)
  })

  it("maxAgeDays가 null이면 전부 저장한다 (최초 전수 수집)", async () => {
    const { repository } = createFakeRepository()
    const records = [record({ sourceRecordId: "old", rawPayloadChecksum: "c2", openedAt: daysAgo(900) })]

    const summary = await collectFromSource({
      connector: createConnector([page(records)]),
      regions: REGIONS,
      repository,
      now: NOW,
      maxAgeDays: null,
    })

    expect(summary.newCount).toBe(1)
  })

  it("기준일을 모르는 업체는 오래됐다고 버리지 않는다 (V2 §8.2 발견 신규)", async () => {
    const { repository } = createFakeRepository()
    const unknown = record({ openedAt: null, permitDate: null })

    const summary = await collectFromSource({
      connector: createConnector([page([unknown])]),
      regions: REGIONS,
      repository,
      now: NOW,
      maxAgeDays: 180,
    })

    expect(summary.newCount).toBe(1)
    expect(summary.skippedStaleCount).toBe(0)
  })
})

describe("페이지네이션과 checkpoint (V2 §7.3)", () => {
  it("totalCount만큼 페이지를 넘긴다", async () => {
    const { repository, businesses } = createFakeRepository()
    const p1 = { ...page([record({ sourceRecordId: "a", rawPayloadChecksum: "ca" })], 2), numOfRows: 1 }
    const p2 = {
      ...page(
        [
          record({
            sourceRecordId: "b",
            rawPayloadChecksum: "cb",
            businessName: "바다약국",
            normalizedBusinessName: "바다약국",
            normalizedAddress: "인천 부평구 부평대로 200",
            publicPhone: "0327654321",
            latitude: 37.5,
            longitude: 126.73,
          }),
        ],
        2,
      ),
      numOfRows: 1,
    }

    const summary = await collectFromSource({
      connector: createConnector([p1, p2]),
      regions: REGIONS,
      repository,
      numOfRows: 1,
      now: NOW,
    })

    expect(businesses.size).toBe(2)
    expect(summary.status).toBe("SUCCESS")
  })

  it("완료되면 남은 지역이 없다", async () => {
    const { repository } = createFakeRepository()

    const summary = await collectFromSource({
      connector: createConnector([page([record()])]),
      regions: REGIONS,
      repository,
      now: NOW,
    })

    expect(summary.checkpoint.pendingRegions).toHaveLength(0)
  })

  it("치명적 오류에서 checkpoint를 남기고 멈춘다", async () => {
    const { repository } = createFakeRepository()
    const connector: PublicDataConnector = {
      code: "HIRA_HOSPITAL",
      name: "실패 커넥터",
      connectorVersion: 1,
      supportsDateRangeQuery: false,
      fetchPage: vi.fn(async () => {
        throw new PublicDataError("등록되지 않은 서비스키", { retryable: false, resultCode: "30" })
      }),
    }

    const summary = await collectFromSource({
      connector,
      regions: [
        { sidoCode: "220000", sigunguCode: "220003" },
        { sidoCode: "220000", sigunguCode: "220006" },
      ],
      repository,
      now: NOW,
    })

    expect(summary.status).toBe("FAILED")
    // 두 지역 모두 미처리로 남아 다음 실행이 처음부터 다시 돌지 않는다.
    expect(summary.checkpoint.pendingRegions).toHaveLength(2)
  })

  it("checkpoint에서 재개하면 이미 끝난 지역을 다시 조회하지 않는다", async () => {
    const { repository } = createFakeRepository()
    const connector = createConnector([page([record()])])

    await collectFromSource({
      connector,
      regions: [
        { sidoCode: "220000", sigunguCode: "220003" },
        { sidoCode: "220000", sigunguCode: "220006" },
      ],
      repository,
      now: NOW,
      checkpoint: { pendingRegions: [{ sidoCode: "220000", sigunguCode: "220006" }], nextPageNo: 1 },
    })

    // 재개 지점의 지역 하나만 조회했어야 한다.
    expect(connector.fetchPage).toHaveBeenCalledTimes(1)
    expect(connector.fetchPage).toHaveBeenCalledWith(
      expect.objectContaining({ region: { sidoCode: "220000", sigunguCode: "220006" } }),
    )
  })

  it("재시도 가능한 오류는 해당 지역만 건너뛰고 계속한다", async () => {
    const { repository, businesses } = createFakeRepository()
    let call = 0
    const connector: PublicDataConnector = {
      code: "HIRA_HOSPITAL",
      name: "간헐 실패 커넥터",
      connectorVersion: 1,
      supportsDateRangeQuery: false,
      fetchPage: vi.fn(async () => {
        call += 1
        if (call === 1) throw new PublicDataError("일시 오류", { retryable: true })
        return page([record()])
      }),
    }

    const summary = await collectFromSource({
      connector,
      regions: [
        { sidoCode: "220000", sigunguCode: "220003" },
        { sidoCode: "220000", sigunguCode: "220006" },
      ],
      repository,
      now: NOW,
    })

    expect(businesses.size).toBe(1)
    expect(summary.checkpoint.pendingRegions).toHaveLength(0)
  })

  it("오류 요약에 인증키가 남지 않는다 (V2 §5.1)", async () => {
    const { repository } = createFakeRepository()
    const fakeKey = "fakeKeyValue1234567890abcdef"
    const connector: PublicDataConnector = {
      code: "HIRA_HOSPITAL",
      name: "실패 커넥터",
      connectorVersion: 1,
      supportsDateRangeQuery: false,
      fetchPage: vi.fn(async () => {
        throw new Error(`요청 실패: http://x/y?serviceKey=${fakeKey}&pageNo=1`)
      }),
    }

    const summary = await collectFromSource({ connector, regions: REGIONS, repository, now: NOW })

    expect(summary.errorSummaryRedacted).not.toBeNull()
    expect(summary.errorSummaryRedacted).not.toContain(fakeKey)
  })
})

describe("동일 업체 판정 연동 (V2 §8.4)", () => {
  it("같은 source_record_id는 갱신이지 신규가 아니다", async () => {
    const { repository, businesses } = createFakeRepository()

    await collectFromSource({
      connector: createConnector([page([record()])]),
      regions: REGIONS,
      repository,
      now: NOW,
    })

    // 상호가 바뀌었지만 같은 요양기호다.
    const renamed = record({ businessName: "새이름치과", normalizedBusinessName: "새이름치과", rawPayloadChecksum: "c-new" })
    const summary = await collectFromSource({
      connector: createConnector([page([renamed])]),
      regions: REGIONS,
      repository,
      now: NOW,
    })

    expect(summary.updatedCount).toBe(1)
    expect(businesses.size).toBe(1)
  })

  it("확신이 낮은 매칭은 저장하고 검토 큐에 올린다", async () => {
    const { repository, businesses, reviews } = createFakeRepository()

    await collectFromSource({
      connector: createConnector([page([record({ publicPhone: null })])]),
      regions: REGIONS,
      repository,
      now: NOW,
    })

    // 상호·건물번호는 같지만 전화가 없어 확신이 부족한 다른 소스 레코드
    const ambiguous = record({
      sourceRecordId: "ykiho-2",
      rawPayloadChecksum: "c-2",
      publicPhone: null,
    })
    const summary = await collectFromSource({
      connector: createConnector([page([ambiguous])]),
      regions: REGIONS,
      repository,
      now: NOW,
    })

    // 검토 대기 때문에 영업 대상에서 사라지면 안 되므로 저장은 한다.
    expect(summary.newCount).toBe(1)
    expect(summary.reviewQueuedCount).toBe(1)
    expect(businesses.size).toBe(2)
    expect(reviews).toHaveLength(1)
  })
})

describe("격리 (V2 §7.3)", () => {
  it("잘못된 행을 보존하고 나머지는 정상 처리한다", async () => {
    const { repository, businesses, quarantined } = createFakeRepository()
    const withBad: FetchPageResult = {
      ...page([record()]),
      quarantined: [{ sourceRecordId: null, reason: "ykiho 없음", payload: { bad: true } }],
    }

    const summary = await collectFromSource({
      connector: createConnector([withBad]),
      regions: REGIONS,
      repository,
      now: NOW,
    })

    expect(summary.quarantinedCount).toBe(1)
    expect(quarantined).toHaveLength(1)
    expect(businesses.size).toBe(1)
  })
})
