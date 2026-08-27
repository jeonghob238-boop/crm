/**
 * 수집 1회 실행의 전체 수명주기.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §7.1~7.2, §16.4
 *
 * `source_sync_runs` 행을 열고 -> 오케스트레이터를 돌리고 -> 결과를 집계해 닫는다.
 * 실패해도 반드시 닫아 `RUNNING`인 채로 남는 행이 없게 한다 — 그런 행이 쌓이면
 * §6.3의 "마지막 성공 수집시각" 표시가 거짓이 된다.
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import { fetchActiveRules, getCurrentRuleVersion } from "@/features/recommendation/fetch-rules"
import { scoreBusinessV2 } from "@/features/recommendation/v2/score-business"

import {
  collectFromSource,
  type CollectionCheckpoint,
  type CollectionSummary,
  type RecordScorer,
} from "./collect"
import { getConnector } from "./registry"
import { defaultSalesRegions, HIRA_REGIONS } from "./regions/hira-regions"
import { splitSigungu } from "./regions/split-sigungu"
import { toRedactedErrorSummary } from "./redact"
import { createSupabaseCollectionRepository } from "./supabase-repository"
import type { ConnectorRegionQuery } from "./types"
import type { Database } from "@/types/supabase"

type Client = SupabaseClient<Database>

export type RunCollectionOptions = {
  supabase: Client
  workspaceId: string
  sourceCode: string
  /** 생략하면 §9.1 기본 영업지역(인천 전체 + 부천 3개 구)을 쓴다. */
  regions?: readonly ConnectorRegionQuery[]
  /** 기본 90일. §8.3의 기본 검색범위와 맞춘다. */
  maxAgeDays?: number | null
  numOfRows?: number
  now?: Date
  signal?: AbortSignal
}

export type RunCollectionResult = {
  syncRunId: string | null
  sourceCode: string
  summary: CollectionSummary | null
  error: string | null
}

/** §8.3: "기본 검색범위는 최근 90일이며 사용자가 180일까지 넓힐 수 있다." */
export const DEFAULT_MAX_AGE_DAYS = 90

export async function runCollection(options: RunCollectionOptions): Promise<RunCollectionResult> {
  const { supabase, workspaceId, sourceCode } = options
  const now = options.now ?? new Date()

  const connector = getConnector(sourceCode)
  if (!connector) {
    return {
      syncRunId: null,
      sourceCode,
      summary: null,
      error: `커넥터가 없는 소스입니다: ${sourceCode}`,
    }
  }

  const { data: source, error: sourceError } = await supabase
    .from("data_sources")
    .select("id, enabled")
    .eq("code", sourceCode)
    .maybeSingle()

  if (sourceError || !source) {
    return { syncRunId: null, sourceCode, summary: null, error: "등록되지 않은 소스입니다." }
  }

  if (!source.enabled) {
    // 비활성 소스를 조용히 건너뛰지 않고 이유를 돌려준다.
    // LOCALDATA처럼 키가 없어 꺼둔 소스를 "성공"으로 집계하면 커버리지가 거짓이 된다(§6.3).
    return { syncRunId: null, sourceCode, summary: null, error: "비활성 소스입니다." }
  }

  const regions = options.regions ?? defaultSalesRegions()
  const maxAgeDays = options.maxAgeDays === undefined ? DEFAULT_MAX_AGE_DAYS : options.maxAgeDays

  const dateFrom =
    maxAgeDays === null
      ? null
      : new Date(now.getTime() - maxAgeDays * 86_400_000).toISOString().slice(0, 10)

  const { data: run, error: runError } = await supabase
    .from("source_sync_runs")
    .insert({
      workspace_id: workspaceId,
      data_source_id: source.id,
      status: "RUNNING",
      date_from: dateFrom,
      date_to: now.toISOString().slice(0, 10),
    })
    .select("id")
    .single()

  if (runError || !run) {
    return { syncRunId: null, sourceCode, summary: null, error: "수집 실행 기록을 만들지 못했습니다." }
  }

  const repository = createSupabaseCollectionRepository({
    supabase,
    workspaceId,
    dataSourceId: source.id,
    syncRunId: run.id,
  })

  let summary: CollectionSummary | null = null

  try {
    // §9.2: 업종 키워드·점수는 DB의 recommendation_rules에서 읽는다. 코드에 하드코딩하지 않는다.
    const rules = await fetchActiveRules(supabase, workspaceId)

    const ruleVersion = await getCurrentRuleVersion(supabase, workspaceId)

    /**
     * §10.4 검색단계 동선점수용 선택지역.
     *
     * `regions`는 시군구 **코드**인데 점수 계산은 레코드의 `sigungu` **이름**과 비교한다.
     * 그대로 비교하면 한 건도 맞지 않아 모든 업체가 동선점수 15점을 통째로 잃는다.
     *
     * 커넥터가 "부천원미구"를 "부천시"로 분해해 저장하므로, 여기서도 같은 분해를 거쳐야 한다.
     * 분해를 한쪽에만 적용해 점수가 15점씩 깎이는 것을 실제로 관측했다.
     */
    const selectedSigungu = [
      ...new Set(
        regions
          .map((region) =>
            HIRA_REGIONS.find(
              (r) => r.sidoCd === region.sidoCode && r.sgguCd === region.sigunguCode,
            ),
          )
          .filter((r): r is NonNullable<typeof r> => Boolean(r))
          .map((r) => splitSigungu(r.sidoNm, r.sgguNm).city),
      ),
    ]

    const scorer: RecordScorer = (record, newness) => {
      const result = scoreBusinessV2(
        {
          industryName: record.categoryRaw ?? "",
          businessStartDate: newness.date,
          startDateConfidence: newness.confidence,
          operationStatus: record.operationStatus,
          publicPhone: record.publicPhone,
          normalizedAddress: record.normalizedAddress,
          sigungu: record.sigungu,
          latitude: record.latitude,
          longitude: record.longitude,
          coordinateSource:
            record.latitude !== null && record.longitude !== null ? "SOURCE_PROVIDED" : null,
          sourceCode: record.sourceCode,
          hasDuplicateWarning: false,
          doNotVisit: false,
        },
        { rules, selectedSigungu, now },
      )

      return {
        score: result.score,
        grade: result.grade,
        reasons: result.reasons,
        excluded: result.excluded,
        excludedReason: result.excludedReason,
        ruleVersion,
      }
    }

    summary = await collectFromSource({
      connector,
      regions,
      repository,
      maxAgeDays,
      scorer,
      numOfRows: options.numOfRows,
      now,
      signal: options.signal,
      // §6.4: 호출한도를 무시한 병렬요청을 하지 않는다. 페이지 사이에 간격을 둔다.
      pageDelayMs: 200,
    })

    await closeRun(supabase, run.id, summary)
    await updateSourceHealth(supabase, source.id, summary, now)

    return { syncRunId: run.id, sourceCode, summary, error: null }
  } catch (error) {
    // 오케스트레이터가 삼키지 못한 예외(저장소 오류 등). 실행 행을 반드시 닫는다.
    const redacted = toRedactedErrorSummary(error, null)

    await supabase
      .from("source_sync_runs")
      .update({
        status: "FAILED",
        finished_at: now.toISOString(),
        error_summary_redacted: redacted,
      })
      .eq("id", run.id)

    await supabase
      .from("data_sources")
      .update({ last_error_code: "REPOSITORY_ERROR" })
      .eq("id", source.id)

    return { syncRunId: run.id, sourceCode, summary: null, error: redacted }
  }
}

async function closeRun(supabase: Client, runId: string, summary: CollectionSummary): Promise<void> {
  await supabase
    .from("source_sync_runs")
    .update({
      status: summary.status,
      finished_at: new Date().toISOString(),
      checkpoint_json: summary.checkpoint as never,
      fetched_count: summary.fetchedCount,
      new_count: summary.newCount,
      updated_count: summary.updatedCount,
      duplicate_count: summary.duplicateCount,
      quarantined_count: summary.quarantinedCount,
      error_summary_redacted: summary.errorSummaryRedacted,
    })
    .eq("id", runId)
}

/**
 * §16.3의 `last_success_at` / `last_error_code`를 갱신한다.
 * §6.3이 요구하는 "마지막 성공 수집시각" 표시의 근거가 된다.
 */
async function updateSourceHealth(
  supabase: Client,
  dataSourceId: string,
  summary: CollectionSummary,
  now: Date,
): Promise<void> {
  if (summary.status === "SUCCESS") {
    await supabase
      .from("data_sources")
      .update({
        last_success_at: now.toISOString(),
        last_error_code: null,
        coverage_status: "NORMAL",
      })
      .eq("id", dataSourceId)
    return
  }

  await supabase
    .from("data_sources")
    .update({
      // 부분 성공이어도 마지막 성공 시각을 갱신하지 않는다.
      // 갱신하면 "정상 수집 중"으로 보여 누락을 놓친다.
      last_error_code: summary.status,
      coverage_status: summary.status === "PARTIAL" ? "PARTIAL" : "ERROR",
    })
    .eq("id", dataSourceId)
}

/** 중단된 실행을 이어받기 위한 checkpoint 조회. */
export async function findResumableCheckpoint(
  supabase: Client,
  workspaceId: string,
  dataSourceId: string,
): Promise<CollectionCheckpoint | null> {
  const { data } = await supabase
    .from("source_sync_runs")
    .select("checkpoint_json, status")
    .eq("workspace_id", workspaceId)
    .eq("data_source_id", dataSourceId)
    .in("status", ["PARTIAL", "FAILED"])
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!data?.checkpoint_json) return null

  const checkpoint = data.checkpoint_json as unknown as CollectionCheckpoint
  if (!Array.isArray(checkpoint.pendingRegions) || checkpoint.pendingRegions.length === 0) {
    return null
  }

  return checkpoint
}
