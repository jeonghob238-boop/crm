/**
 * `CollectionRepository`의 Supabase 구현.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §7.2, §4.3
 *
 * 오케스트레이터(`collect.ts`)는 이 파일을 모른다. DB 선택이 파이프라인 로직으로
 * 새지 않게 하는 경계다.
 *
 * 이 모듈은 **서버에서만** 쓴다. service_role 클라이언트로 호출되며,
 * 수집은 cron·서버 라우트에서만 실행된다(RLS가 authenticated의 쓰기를 막고 있다).
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import { toLegacyGrade } from "@/features/recommendation/v2/legacy-bridge"

import type { CollectionRepository, ScoredFields } from "./collect"
import type { MatchCandidate, MatchResult } from "./identity-match"
import type { NormalizedBusinessRecord } from "./types"
import type { Database } from "@/types/supabase"

type Client = SupabaseClient<Database>

export type SupabaseRepositoryContext = {
  supabase: Client
  workspaceId: string
  dataSourceId: string
  syncRunId: string | null
}

export function createSupabaseCollectionRepository(
  context: SupabaseRepositoryContext,
): CollectionRepository {
  const { supabase, workspaceId, dataSourceId, syncRunId } = context

  return {
    async saveRawEvent(event) {
      /**
       * unique(data_source_id, source_record_id, payload_checksum) 위반을 **정상 흐름**으로 쓴다.
       * 먼저 select로 존재를 확인하고 없으면 insert하는 방식은 두 수집이 겹쳐 돌 때
       * 경합이 생긴다. insert를 시도해 23505(unique_violation)가 나면 이미 본 내용이라는
       * 뜻이므로 그대로 isNew=false로 처리한다.
       */
      const { error } = await supabase.from("raw_business_events").insert({
        workspace_id: workspaceId,
        data_source_id: dataSourceId,
        source_sync_run_id: syncRunId,
        source_record_id: event.sourceRecordId,
        payload_json: event.payload as never,
        payload_checksum: event.payloadChecksum,
        source_updated_at: event.sourceUpdatedAt,
        processing_status: "PROCESSED",
      })

      if (error) {
        if (error.code === "23505") return { isNew: false }
        throw error
      }

      return { isNew: true }
    },

    async findMatchCandidates(record) {
      /**
       * 후보를 좁히는 기준을 여러 개 두고 합집합을 만든다.
       * 전체 업체를 훑지 않으면서도 §8.4의 1~5순위가 놓치는 후보가 없도록 하는 게 목적이다.
       *
       * - 정규화 상호: 4·5순위의 전제
       * - 정규화 전화: 4순위
       * - 인허가번호·사업자번호 hash: 2·3순위
       *
       * 1순위(source_record_id)는 `business_source_records`를 따로 조회한다.
       */
      const candidateIds = new Set<string>()

      const { data: byLink } = await supabase
        .from("business_source_records")
        .select("business_id")
        .eq("workspace_id", workspaceId)
        .eq("data_source_id", dataSourceId)
        .eq("source_record_id", record.sourceRecordId)

      for (const row of byLink ?? []) candidateIds.add(row.business_id)

      const orFilters: string[] = []
      if (record.normalizedBusinessName) {
        orFilters.push(`normalized_name.eq.${escapeOrValue(record.normalizedBusinessName)}`)
      }
      if (record.publicPhone) {
        orFilters.push(`phone_normalized.eq.${escapeOrValue(record.publicPhone)}`)
      }
      if (record.permitNumber) {
        orFilters.push(`permit_number.eq.${escapeOrValue(record.permitNumber)}`)
      }
      if (record.businessNumberHash) {
        orFilters.push(`business_number_hash.eq.${escapeOrValue(record.businessNumberHash)}`)
      }

      if (orFilters.length > 0) {
        const { data: byAttributes } = await supabase
          .from("businesses")
          .select("id")
          .eq("workspace_id", workspaceId)
          .is("deleted_at", null)
          .or(orFilters.join(","))
          .limit(50)

        for (const row of byAttributes ?? []) candidateIds.add(row.id)
      }

      if (candidateIds.size === 0) return []

      const { data: businesses } = await supabase
        .from("businesses")
        .select(
          "id, permit_number, business_number_hash, normalized_name, address_normalized, phone_normalized, latitude, longitude, industry_category",
        )
        .eq("workspace_id", workspaceId)
        .in("id", [...candidateIds])

      if (!businesses || businesses.length === 0) return []

      const { data: links } = await supabase
        .from("business_source_records")
        .select("business_id, source_record_id, data_sources(code)")
        .eq("workspace_id", workspaceId)
        .in("business_id", [...candidateIds])

      const linksByBusiness = new Map<string, { sourceCode: string; sourceRecordId: string }[]>()
      for (const link of links ?? []) {
        const sourceCode = (link.data_sources as { code: string } | null)?.code
        if (!sourceCode) continue
        const list = linksByBusiness.get(link.business_id) ?? []
        list.push({ sourceCode, sourceRecordId: link.source_record_id })
        linksByBusiness.set(link.business_id, list)
      }

      return businesses.map<MatchCandidate>((business) => ({
        id: business.id,
        sourceLinks: linksByBusiness.get(business.id) ?? [],
        permitNumber: business.permit_number,
        // HIRA는 인허가 종류를 따로 주지 않아 업종 분류를 대신 쓴다.
        permitCategory: business.industry_category,
        businessNumberHash: business.business_number_hash,
        normalizedName: business.normalized_name,
        normalizedAddress: business.address_normalized,
        phoneNormalized: business.phone_normalized,
        latitude: business.latitude === null ? null : Number(business.latitude),
        longitude: business.longitude === null ? null : Number(business.longitude),
        categoryCode: business.industry_category,
      }))
    },

    async insertBusiness(record, scored) {
      const { data, error } = await supabase
        .from("businesses")
        .insert({
          workspace_id: workspaceId,
          ...originFields(record, scored),
          // 신규 저장 시점에만 찍는다. 이후 재수집에서 덮어쓰지 않는다(§8.1).
          first_seen_at: record.collectedAt,
          last_seen_at: record.collectedAt,
        })
        .select("id")
        .single()

      if (error) throw error
      return data.id
    },

    async updateBusiness(businessId, record, scored) {
      /**
       * 원본정보만 갱신한다. `lead_status`, `assigned_to`, `do_not_call`,
       * `next_action_at`, `last_contacted_at`, `manual_override`는 건드리지 않는다 —
       * 재업로드로 영업 상태가 사라지면 안 된다(§23 금지사항, V1 PRODUCT_SPEC 7.4).
       * `first_seen_at`도 그대로 둔다. 최초 발견 시각은 한 번만 정해진다.
       */
      const { error } = await supabase
        .from("businesses")
        .update({
          ...originFields(record, scored),
          last_seen_at: record.collectedAt,
        })
        .eq("id", businessId)
        .eq("workspace_id", workspaceId)

      if (error) throw error
    },

    async linkSourceRecord(businessId, record) {
      const { error } = await supabase.from("business_source_records").upsert(
        {
          workspace_id: workspaceId,
          business_id: businessId,
          data_source_id: dataSourceId,
          source_record_id: record.sourceRecordId,
          source_status: record.statusRaw,
          last_seen_at: record.collectedAt,
          source_updated_at: record.sourceUpdatedAt,
          record_fingerprint: record.rawPayloadChecksum,
        },
        { onConflict: "data_source_id,source_record_id" },
      )

      if (error) throw error
    },

    async enqueueDuplicateReview(existingId, newBusinessId, match: MatchResult) {
      /**
       * 같은 쌍이 매일 재수집으로 반복 등록되지 않게 unique 인덱스를 걸어 뒀다.
       * 이미 있으면(23505) 조용히 넘어간다 — 사람이 이미 보고 있는 쌍이다.
       */
      const { error } = await supabase.from("duplicate_review_queue").insert({
        workspace_id: workspaceId,
        business_id_a: existingId,
        business_id_b: newBusinessId,
        match_rule: match.rule ?? "UNKNOWN",
        match_evidence: match.evidence as never,
        confidence: match.confidence,
      })

      if (error && error.code !== "23505") throw error
    },

    async quarantine(row) {
      const { error } = await supabase.from("raw_business_events").insert({
        workspace_id: workspaceId,
        data_source_id: dataSourceId,
        source_sync_run_id: syncRunId,
        source_record_id: row.sourceRecordId ?? `quarantine-${crypto.randomUUID()}`,
        payload_json: row.payload as never,
        // 격리 행도 내용 기준으로 중복을 막아야 매일 재조회에서 같은 행이 쌓이지 않는다.
        payload_checksum: `quarantine:${hashLike(row)}`,
        processing_status: "QUARANTINED",
        quarantine_reason: row.reason,
      })

      if (error && error.code !== "23505") throw error
    },
  }
}

/**
 * 소스에서 온 원본정보 필드만 모은다.
 * CRM 필드를 여기에 절대 넣지 않는다 — insert와 update가 같은 함수를 쓰기 때문에,
 * 여기 한 줄 추가하면 재수집이 영업 상태를 덮어쓰게 된다.
 */
function originFields(record: NormalizedBusinessRecord, scored: ScoredFields) {
  const hasCoordinates = record.latitude !== null && record.longitude !== null

  return {
    business_name: record.businessName,
    normalized_name: record.normalizedBusinessName,
    industry_name: record.categoryRaw ?? "미분류",
    industry_category: record.categoryCode,

    phone_raw: record.publicPhone,
    phone_normalized: record.publicPhone,

    address_raw: record.roadAddress ?? record.lotAddress ?? "",
    address_normalized: record.normalizedAddress ?? "",
    province: record.sido,
    city: record.sigungu,
    district: record.district,
    dong: record.eupmyeondong,

    latitude: record.latitude,
    longitude: record.longitude,
    // 소스가 준 좌표는 지오코딩이 필요 없다. 큐에 넣지 않도록 SUCCESS로 표시한다.
    geocode_status: hasCoordinates ? ("SUCCESS" as const) : ("PENDING" as const),
    geocode_confidence: hasCoordinates ? ("HIGH" as const) : null,
    coordinate_source: hasCoordinates ? "SOURCE_PROVIDED" : null,
    geocoded_at: hasCoordinates ? record.collectedAt : null,

    opened_at: record.openedAt,
    permit_date: record.permitDate,
    closed_at: record.closedAt,
    business_start_date: scored.businessStartDate,
    start_date_basis: scored.startDateBasis,
    start_date_confidence: scored.startDateConfidence,
    freshness_tier: scored.freshnessTier,
    // V1 컬럼과의 호환. HIRA의 estbDd는 실제 개설일이라 인허가일 계열로 본다.
    opened_at_source: scored.startDateBasis === "UNKNOWN" ? ("UNKNOWN" as const) : ("LICENSE_DATE" as const),

    // V1 컬럼도 함께 채운다. 기존 목록·필터·정렬이 전부 이 컬럼을 보기 때문에
    // 여기를 비우면 수집된 업체가 화면에서 조용히 사라진다(legacy-bridge.ts 참고).
    score: scored.score,
    grade: toLegacyGrade(scored.grade),
    recommendation_reasons: scored.reasons as never,

    recommendation_score: scored.score,
    recommendation_grade: scored.grade,
    recommendation_reasons_json: scored.reasons as never,
    recommendation_rule_version: scored.ruleVersion,
    recommendation_scored_at: record.collectedAt,
    excluded: scored.excluded,
    excluded_reason: scored.excludedReason,

    operation_status: record.operationStatus,
    permit_number: record.permitNumber,
    business_number_hash: record.businessNumberHash,
    source_updated_at: record.sourceUpdatedAt,
    source_status: record.statusRaw,
    source_file_name: record.sourceCode,
  }
}

/** PostgREST `or()` 필터에서 값에 쉼표·괄호가 들어가면 구문이 깨진다. */
function escapeOrValue(value: string): string {
  return `"${value.replace(/"/g, '\\"')}"`
}

/** 격리 행의 내용 기반 키. 암호학적 강도가 필요 없어 짧게 만든다. */
function hashLike(row: { sourceRecordId: string | null; reason: string }): string {
  const text = `${row.sourceRecordId ?? ""}|${row.reason}`
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0
  }
  return Math.abs(hash).toString(36)
}
