/**
 * 수집 오케스트레이터.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §7.2, §7.3
 *
 * §7.2의 처리 단계를 순서대로 실행한다.
 *
 *   connector.fetchPage
 *    -> raw payload checksum 저장
 *    -> normalize (커넥터가 이미 표준 모델로 변환)
 *    -> source record upsert
 *    -> business identity matching
 *    -> true-new classification
 *    -> exclusion/scoring
 *    -> sync run summary
 *
 * 저장소 접근은 `CollectionRepository` 인터페이스 뒤에 둔다. 그래야 이 파일이
 * Supabase에 묶이지 않고 단위테스트에서 실제 파이프라인 전체를 돌려볼 수 있다
 * (§4.3 계층 분리).
 *
 * Phase 2 완료조건 중 "재실행시 중복 0건"이 이 모듈의 핵심 계약이다.
 */

import type { RecommendationGradeV2 } from "@/features/recommendation/v2/types"

import { assessNewness } from "./classify-new"
import { matchBusiness, type MatchCandidate, type MatchResult } from "./identity-match"
import { toRedactedErrorSummary } from "./redact"
import { PublicDataError } from "./request"
import type { ConnectorRegionQuery, NormalizedBusinessRecord, PublicDataConnector } from "./types"

export type CollectionCheckpoint = {
  /** 아직 처리하지 않은 지역 목록. 중간 실패 시 여기부터 재개한다. */
  pendingRegions: ConnectorRegionQuery[]
  /** 현재 지역에서 다음에 읽을 페이지. */
  nextPageNo: number
}

export type CollectionSummary = {
  status: "SUCCESS" | "PARTIAL" | "FAILED"
  fetchedCount: number
  newCount: number
  updatedCount: number
  duplicateCount: number
  quarantinedCount: number
  reviewQueuedCount: number
  skippedStaleCount: number
  checkpoint: CollectionCheckpoint
  errorSummaryRedacted: string | null
}

/** 파이프라인이 저장소에 요구하는 것 전부. 구현체가 Supabase를 안다. */
export interface CollectionRepository {
  /**
   * `(dataSourceId, sourceRecordId, payloadChecksum)`이 이미 있으면 false를 준다.
   * §7.1대로 최근 7일치를 매일 재조회해도 내용이 같으면 아무 일도 일어나지 않는다.
   */
  saveRawEvent(event: {
    sourceRecordId: string
    payloadChecksum: string
    payload: unknown
    sourceUpdatedAt: string | null
  }): Promise<{ isNew: boolean }>

  /** 매칭 후보를 좁혀 가져온다. 전체 업체를 메모리에 올리지 않기 위한 경계다. */
  findMatchCandidates(record: NormalizedBusinessRecord): Promise<MatchCandidate[]>

  /** 신규 업체를 만들고 id를 돌려준다. */
  insertBusiness(record: NormalizedBusinessRecord, scored: ScoredFields): Promise<string>

  /**
   * 기존 업체의 원본정보만 갱신한다.
   * CRM 필드(통화이력·방문일정·담당자·영업상태·수신거부)는 절대 덮어쓰지 않는다.
   */
  updateBusiness(businessId: string, record: NormalizedBusinessRecord, scored: ScoredFields): Promise<void>

  /** `business_source_records` upsert. 어느 소스에서 언제 봤는지 남긴다. */
  linkSourceRecord(businessId: string, record: NormalizedBusinessRecord): Promise<void>

  /** 확신이 낮은 매칭을 사람 검토로 넘긴다. */
  enqueueDuplicateReview(businessId: string, newBusinessId: string, match: MatchResult): Promise<void>

  /** 격리된 행을 보존한다. */
  quarantine(row: { sourceRecordId: string | null; reason: string; payload: unknown }): Promise<void>
}

/**
 * §7.2 파이프라인의 exclusion/scoring 단계 결과.
 * `ScoredFields`와 `RecordScorer`가 같은 모양을 공유하므로 한 곳에만 정의한다 —
 * 두 벌로 두면 한쪽만 고쳐져 조용히 어긋난다.
 */
export type RecordScore = {
  score: number
  grade: RecommendationGradeV2
  reasons: readonly { label: string }[]
  excluded: boolean
  excludedReason: string | null
  /** 이 점수를 만든 규칙 버전. 규칙이 바뀌면 재평가 대상을 이 값으로 고른다(§16.14). */
  ruleVersion: number
}

/** 저장 시점에 함께 넣는 판정·점수 결과. */
export type ScoredFields = RecordScore & {
  businessStartDate: string | null
  startDateBasis: "OPENED_AT" | "PERMIT_DATE" | "UNKNOWN"
  startDateConfidence: "HIGH" | "MEDIUM" | "LOW"
  freshnessTier: "S" | "A" | "B" | "C" | "OLD" | "UNKNOWN"
}

/**
 * 레코드 하나를 점수화한다. 규칙은 DB에서 읽어 넘겨야 하므로 호출자가 주입한다
 * (§9.2: 업종 키워드·점수는 코드에 하드코딩하지 않는다).
 */
export type RecordScorer = (
  record: NormalizedBusinessRecord,
  newness: { date: string | null; confidence: "HIGH" | "MEDIUM" | "LOW" },
) => RecordScore

export type CollectOptions = {
  connector: PublicDataConnector
  regions: readonly ConnectorRegionQuery[]
  repository: CollectionRepository
  numOfRows?: number
  /**
   * 이 일수보다 오래된 업체는 저장하지 않는다.
   * HIRA는 개설일 범위 조회를 지원하지 않아(§6.3) 전체를 받아 여기서 거른다.
   * null이면 전부 저장한다(최초 전수 수집).
   */
  maxAgeDays?: number | null
  /** 이전 실행이 남긴 checkpoint. 있으면 여기서부터 재개한다(§7.3). */
  checkpoint?: CollectionCheckpoint | null
  now?: Date
  signal?: AbortSignal
  /** 페이지 사이 간격. 소스 부하를 줄인다(§6.4 "호출한도를 무시한 병렬요청" 금지). */
  pageDelayMs?: number
  sleep?: (ms: number) => Promise<void>
  /**
   * §7.2의 exclusion/scoring 단계. 생략하면 점수를 0/D로 둔다.
   * 생략 가능하게 둔 이유는 단위테스트에서 수집 흐름만 따로 검증하기 위해서다.
   */
  scorer?: RecordScorer
}

const DEFAULT_NUM_OF_ROWS = 1000

export async function collectFromSource(options: CollectOptions): Promise<CollectionSummary> {
  const now = options.now ?? new Date()
  const numOfRows = options.numOfRows ?? DEFAULT_NUM_OF_ROWS
  const maxAgeDays = options.maxAgeDays === undefined ? null : options.maxAgeDays
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)))
  const pageDelayMs = options.pageDelayMs ?? 0

  // checkpoint가 있으면 남은 지역부터, 없으면 처음부터.
  const pendingRegions = options.checkpoint
    ? [...options.checkpoint.pendingRegions]
    : [...options.regions]
  let nextPageNo = options.checkpoint?.nextPageNo ?? 1

  const summary: CollectionSummary = {
    status: "SUCCESS",
    fetchedCount: 0,
    newCount: 0,
    updatedCount: 0,
    duplicateCount: 0,
    quarantinedCount: 0,
    reviewQueuedCount: 0,
    skippedStaleCount: 0,
    checkpoint: { pendingRegions, nextPageNo },
    errorSummaryRedacted: null,
  }

  while (pendingRegions.length > 0) {
    const region = pendingRegions[0]

    try {
      const page = await options.connector.fetchPage({
        region,
        pageNo: nextPageNo,
        numOfRows,
        signal: options.signal,
      })

      summary.fetchedCount += page.records.length

      // §7.3: 잘못된 행은 격리하되 페이지 전체를 버리지 않는다.
      for (const row of page.quarantined) {
        await options.repository.quarantine(row)
        summary.quarantinedCount += 1
      }

      for (const record of page.records) {
        await processRecord(record, options.repository, summary, {
          now,
          maxAgeDays,
          scorer: options.scorer,
        })
      }

      const consumed = nextPageNo * numOfRows
      const hasMorePages = consumed < page.totalCount && page.records.length > 0

      if (hasMorePages) {
        nextPageNo += 1
      } else {
        // 이 지역 완료. 다음 지역으로 넘어가며 페이지를 1로 되돌린다.
        pendingRegions.shift()
        nextPageNo = 1
      }

      summary.checkpoint = { pendingRegions: [...pendingRegions], nextPageNo }

      if (pageDelayMs > 0 && pendingRegions.length > 0) await sleep(pageDelayMs)
    } catch (error) {
      // §7.3: 4xx 인증·파라미터 오류는 무한 재시도하지 않는다(request.ts가 이미 판정해 던진다).
      // 여기서는 checkpoint를 남기고 멈춰, 다음 실행이 처음부터 다시 돌지 않게 한다.
      summary.status = summary.fetchedCount > 0 ? "PARTIAL" : "FAILED"
      summary.errorSummaryRedacted = toRedactedErrorSummary(
        error,
        // 키 값을 여기서 알 필요가 없다. redact가 파라미터 이름 기준으로도 지운다.
        null,
      )
      summary.checkpoint = { pendingRegions: [...pendingRegions], nextPageNo }

      // 치명적이지 않은 오류라면 이 지역만 건너뛰고 계속할 수도 있지만,
      // 인증·한도 오류는 다음 지역에서도 같은 결과라 즉시 멈추는 편이 호출한도를 아낀다.
      if (error instanceof PublicDataError && error.retryable) {
        pendingRegions.shift()
        nextPageNo = 1
        summary.checkpoint = { pendingRegions: [...pendingRegions], nextPageNo }
        continue
      }

      return summary
    }
  }

  return summary
}

async function processRecord(
  record: NormalizedBusinessRecord,
  repository: CollectionRepository,
  summary: CollectionSummary,
  context: { now: Date; maxAgeDays: number | null; scorer?: RecordScorer },
): Promise<void> {
  // ── 원본 보존이 먼저다. 이후 단계가 실패해도 원본은 남아 재처리할 수 있다.
  const { isNew: isNewPayload } = await repository.saveRawEvent({
    sourceRecordId: record.sourceRecordId,
    payloadChecksum: record.rawPayloadChecksum,
    payload: record,
    sourceUpdatedAt: record.sourceUpdatedAt,
  })

  // 내용이 한 글자도 안 바뀐 레코드다. 7일치 재조회에서 대부분이 여기 해당한다.
  // 업체 갱신까지 갈 필요가 없다 — 이게 "재실행시 중복 0건"의 1차 방어선이다.
  if (!isNewPayload) {
    summary.duplicateCount += 1
    return
  }

  // ── 신규 판정. first_seen_at은 절대 기준일로 쓰지 않는다(§8.2).
  const newness = assessNewness(
    { openedAt: record.openedAt, permitDate: record.permitDate },
    context.now,
  )

  const scoring = context.scorer?.(record, {
    date: newness.date,
    confidence: newness.confidence,
  })

  const scored: ScoredFields = {
    businessStartDate: newness.date,
    startDateBasis: newness.basis,
    startDateConfidence: newness.confidence,
    freshnessTier: newness.freshnessTier,
    score: scoring?.score ?? 0,
    grade: scoring?.grade ?? "D",
    reasons: scoring?.reasons ?? [],
    excluded: scoring?.excluded ?? false,
    excludedReason: scoring?.excludedReason ?? null,
    ruleVersion: scoring?.ruleVersion ?? 1,
  }

  // ── 오래된 업체는 저장하지 않는다. HIRA는 날짜 필터가 없어 여기서 거른다(§6.3).
  // 기준일을 모르는 업체(UNKNOWN)는 버리지 않는다 — '발견 신규'로 따로 다뤄야 한다(§8.2).
  if (context.maxAgeDays !== null && newness.freshnessTier === "OLD") {
    summary.skippedStaleCount += 1
    return
  }

  // ── 동일 업체 판정(§8.4)
  const candidates = await repository.findMatchCandidates(record)
  const match = matchBusiness(
    {
      sourceCode: record.sourceCode,
      sourceRecordId: record.sourceRecordId,
      permitNumber: record.permitNumber,
      permitCategory: record.categoryCode,
      businessNumberHash: record.businessNumberHash,
      normalizedName: record.normalizedBusinessName,
      normalizedAddress: record.normalizedAddress,
      phoneNormalized: record.publicPhone,
      latitude: record.latitude,
      longitude: record.longitude,
      categoryCode: record.categoryCode,
    },
    candidates,
  )

  if (match.decision === "AUTO_MERGE" && match.candidateId) {
    await repository.updateBusiness(match.candidateId, record, scored)
    await repository.linkSourceRecord(match.candidateId, record)
    summary.updatedCount += 1
    return
  }

  // REVIEW와 NO_MATCH 모두 새 업체로 저장한다.
  // REVIEW를 저장하지 않고 보류하면 그 업체는 검토가 끝날 때까지 영업 대상에서 사라진다 —
  // 신규 개업을 빨리 찾는 게 목적인 제품에서 그 지연이 더 손해다.
  // 대신 검토 큐에 올려 사람이 나중에 병합할 수 있게 한다.
  const newBusinessId = await repository.insertBusiness(record, scored)
  await repository.linkSourceRecord(newBusinessId, record)
  summary.newCount += 1

  if (match.decision === "REVIEW" && match.candidateId) {
    await repository.enqueueDuplicateReview(match.candidateId, newBusinessId, match)
    summary.reviewQueuedCount += 1
  }
}
