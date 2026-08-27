import { NextResponse } from "next/server"

import { geocodeBusiness } from "@/features/geocoding/geocode-business"
import { computeFingerprint } from "@/features/importer/fingerprint"
import { importBatchRequestSchema } from "@/features/importer/schema"
import { fetchActiveRules, getCurrentRuleVersion } from "@/features/recommendation/fetch-rules"
import { scoreBusiness, shouldRecalculateScore } from "@/features/recommendation/score-business"
import { requireApiRole } from "@/lib/api/require-role"
import { createClient } from "@/lib/supabase/server"
import type { Database, Json } from "@/types/supabase"

type BusinessInsert = Database["public"]["Tables"]["businesses"]["Insert"]
type BusinessUpdate = Database["public"]["Tables"]["businesses"]["Update"]

interface ExistingBusiness {
  id: string
  manualOverride: boolean
  geocodeStatus: "PENDING" | "SUCCESS" | "FAILED"
}

/**
 * 500행 단위 배치를 저장한다(PRODUCT_SPEC.md 6.1). fingerprint가 기존 업체와 일치하면
 * 원본정보만 갱신하고, 통화이력·방문일정·담당자·영업상태 등 CRM 필드는 절대 덮어쓰지 않는다
 * (PRODUCT_SPEC.md 7.4, CLAUDE.md 중복판정 보정). 마스킹된 행은 fingerprint 없이 항상 신규 저장하고
 * manual_review_required=true로 표시한다.
 *
 * 저장과 동시에 추천점수(PRODUCT_SPEC.md 8장)도 계산한다. manual_override=true인 기존 업체는
 * 관리자가 이미 판정을 확정한 것이므로 재채점하지 않는다(21.1 시나리오 6·7).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["ADMIN"])
  if (!auth.ok) return auth.response

  const { id: importRunId } = await params
  const body = await request.json().catch(() => null)
  const parsed = importBatchRequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 })
  }

  const supabase = await createClient()
  const { workspaceId } = auth.context.workspace

  const { data: importRun } = await supabase
    .from("import_runs")
    .select("id, file_name, inserted_rows, updated_rows")
    .eq("id", importRunId)
    .eq("workspace_id", workspaceId)
    .maybeSingle()

  if (!importRun) {
    return NextResponse.json({ error: "업로드 실행 내역을 찾을 수 없습니다." }, { status: 404 })
  }

  const [rules, ruleVersion] = await Promise.all([
    fetchActiveRules(supabase, workspaceId),
    getCurrentRuleVersion(supabase, workspaceId),
  ])

  const fingerprinted = parsed.data.rows.map((row) => ({ row, ...computeFingerprint(row) }))
  const lookupFingerprints = fingerprinted
    .map((f) => f.fingerprint)
    .filter((fp): fp is string => fp !== null)

  // PostgREST의 .in()은 GET 쿼리스트링으로 전송되므로, sha256 해시(64자) 500개를 한 번에
  // 넣으면 URI가 너무 길어져 414(URI too long)가 난다. 안전한 크기로 나눠 조회한다.
  const FINGERPRINT_LOOKUP_CHUNK_SIZE = 100
  const existingByFingerprint = new Map<string, ExistingBusiness>()
  for (let i = 0; i < lookupFingerprints.length; i += FINGERPRINT_LOOKUP_CHUNK_SIZE) {
    const chunk = lookupFingerprints.slice(i, i + FINGERPRINT_LOOKUP_CHUNK_SIZE)
    const { data: existing } = await supabase
      .from("businesses")
      .select("id, fingerprint, manual_override, geocode_status")
      .eq("workspace_id", workspaceId)
      .in("fingerprint", chunk)

    for (const business of existing ?? []) {
      if (business.fingerprint) {
        existingByFingerprint.set(business.fingerprint, {
          id: business.id,
          manualOverride: business.manual_override,
          geocodeStatus: business.geocode_status,
        })
      }
    }
  }

  const toInsert: BusinessInsert[] = []
  const toUpdate: { id: string; patch: BusinessUpdate; needsGeocode: boolean }[] = []

  for (const { row, fingerprint, manualReviewRequired, manualReviewReason } of fingerprinted) {
    const existing = fingerprint ? existingByFingerprint.get(fingerprint) : undefined

    const sourceDerivedFields: BusinessUpdate = {
      business_name: row.businessName,
      normalized_name: row.normalizedName,
      is_name_masked: row.isNameMasked,
      industry_name: row.industryName,
      phone_raw: row.phoneRaw,
      phone_normalized: row.phoneNormalized,
      is_phone_masked: row.isPhoneMasked,
      address_raw: row.addressRaw,
      address_normalized: row.addressNormalized,
      is_address_masked: row.isAddressMasked,
      is_road_address: row.isRoadAddress,
      province: row.province,
      city: row.city,
      district: row.district,
      dong: row.dong,
      opened_at: row.openedAt,
      opened_at_source: row.openedAtSource,
      business_no: row.businessNo,
      source_status: row.sourceStatus,
      manual_review_required: manualReviewRequired,
      manual_review_reason: manualReviewReason,
      source_file_name: importRun.file_name,
      source_import_id: importRunId,
    }

    // 신규 업체는 geocode_status가 아직 PENDING이다(좌표변환은 Phase 5). 기존 업체는 이미
    // 성공한 좌표변환 결과를 그대로 반영해 점수를 계산한다.
    const geocodeStatus = existing?.geocodeStatus ?? "PENDING"
    const manualOverride = existing?.manualOverride ?? false

    if (shouldRecalculateScore(manualOverride)) {
      const result = scoreBusiness(
        {
          industryName: row.industryName,
          openedAt: row.openedAt,
          openedAtSource: row.openedAtSource,
          phoneNormalized: row.phoneNormalized,
          isPhoneMasked: row.isPhoneMasked,
          isRoadAddress: row.isRoadAddress,
          city: row.city,
          province: row.province,
          geocodeStatus,
          isNameMasked: row.isNameMasked,
          businessNo: row.businessNo,
          sourceStatus: row.sourceStatus,
        },
        { rules }
      )
      sourceDerivedFields.score = result.score
      sourceDerivedFields.grade = result.grade
      sourceDerivedFields.recommendation_reasons = result.reasons as unknown as Json
      sourceDerivedFields.rule_version = ruleVersion
      sourceDerivedFields.industry_category = result.matchedCategory
    }

    if (existing) {
      toUpdate.push({
        id: existing.id,
        patch: sourceDerivedFields,
        needsGeocode: existing.geocodeStatus !== "SUCCESS",
      })
    } else {
      toInsert.push({ ...sourceDerivedFields, workspace_id: workspaceId, fingerprint } as BusinessInsert)
    }
  }

  const toGeocode: { id: string; addressNormalized: string }[] = []

  let insertedCount = 0
  if (toInsert.length > 0) {
    const { data, error } = await supabase
      .from("businesses")
      .insert(toInsert)
      .select("id, address_normalized")
    if (error) {
      console.error("[imports/batches] insert failed", error)
      return NextResponse.json({ error: "신규 업체 저장에 실패했습니다." }, { status: 500 })
    }
    insertedCount = data?.length ?? 0
    for (const row of data ?? []) {
      toGeocode.push({ id: row.id, addressNormalized: row.address_normalized })
    }
  }

  let updatedCount = 0
  for (const { id, patch, needsGeocode } of toUpdate) {
    const { error } = await supabase.from("businesses").update(patch).eq("id", id)
    if (error) {
      console.error("[imports/batches] update failed", id, error)
    } else {
      updatedCount += 1
      if (needsGeocode && patch.address_normalized) {
        toGeocode.push({ id, addressNormalized: patch.address_normalized })
      }
    }
  }

  await supabase
    .from("import_runs")
    .update({
      inserted_rows: importRun.inserted_rows + insertedCount,
      updated_rows: importRun.updated_rows + updatedCount,
    })
    .eq("id", importRunId)

  // PRODUCT_SPEC.md 12.1: 저장 후 서버에서 좌표변환한다. 외부 API 호출이라 배치 하나에
  // 한꺼번에 몰아치지 않도록 동시성을 제한한다(대량 업로드에서도 이 요청이 타임아웃나지 않게).
  const GEOCODE_CONCURRENCY = 5
  for (let i = 0; i < toGeocode.length; i += GEOCODE_CONCURRENCY) {
    const chunk = toGeocode.slice(i, i + GEOCODE_CONCURRENCY)
    await Promise.all(
      chunk.map((b) =>
        geocodeBusiness({ supabase, businessId: b.id, addressNormalized: b.addressNormalized }).catch(
          (err) => console.error("[imports/batches] geocode failed", b.id, err)
        )
      )
    )
  }

  return NextResponse.json({ insertedCount, updatedCount })
}
