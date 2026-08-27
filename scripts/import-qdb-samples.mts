/**
 * qdb-samples/ 의 xlsx 파일을 로컬 DB에 일괄 적재한다.
 *
 * 업로드 마법사(`/imports`)와 **같은 파이프라인 함수**를 쓴다 —
 * processRows -> computeFingerprint -> scoreBusiness. 로직을 새로 쓰지 않는 이유는
 * 두 경로가 갈라지면 화면으로 올린 결과와 스크립트로 올린 결과가 달라지기 때문이다.
 *
 * 화면 대신 스크립트를 쓰는 이유는 순전히 분량이다(14개 파일 10만 행).
 *
 * 좌표변환은 하지 않는다. Kakao 키가 아직 발급 전이고, 10만 건을 지오코딩하면
 * 무료 한도를 즉시 초과한다. `geocode_status`는 PENDING으로 남아 나중에 일괄 처리할 수 있다.
 *
 * 실행: npx tsx scripts/import-qdb-samples.mts
 */

import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { createClient } from "@supabase/supabase-js"
import { readSheet } from "read-excel-file/node"

import { computeFingerprint } from "../src/features/importer/fingerprint"
import { processRows, type RawCell } from "../src/features/importer/process-rows"
import { fetchActiveRules, getCurrentRuleVersion } from "../src/features/recommendation/fetch-rules"
import { scoreBusiness } from "../src/features/recommendation/score-business"
import type { Database } from "../src/types/supabase"

type BusinessInsert = Database["public"]["Tables"]["businesses"]["Insert"]
type BusinessUpdate = Database["public"]["Tables"]["businesses"]["Update"]

const SAMPLES_DIR = path.resolve(process.cwd(), "qdb-samples")
/** PostgREST가 한 번에 안전하게 받는 크기. PRODUCT_SPEC.md 6.1의 500행 배치와 같은 값. */
const BATCH_SIZE = 500

function loadEnv(): Record<string, string> {
  const file = path.resolve(process.cwd(), ".env.local")
  const env: Record<string, string> = {}
  if (!existsSync(file)) return env

  for (const line of readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim()
    if (trimmed === "" || trimmed.startsWith("#")) continue
    const eq = trimmed.indexOf("=")
    if (eq === -1) continue
    env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim()
  }
  return env
}

async function main(): Promise<void> {
  const env = loadEnv()
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY가 필요합니다.")

  const supabase = createClient<Database>(url, key)

  const { data: workspace } = await supabase.from("workspaces").select("id").limit(1).single()
  if (!workspace) throw new Error("워크스페이스가 없습니다.")
  const workspaceId = workspace.id

  const { data: profile } = await supabase.from("profiles").select("id").limit(1).single()
  if (!profile) throw new Error("프로필이 없습니다. 먼저 로그인 계정을 만들어야 합니다.")

  const [rules, ruleVersion] = await Promise.all([
    fetchActiveRules(supabase, workspaceId),
    getCurrentRuleVersion(supabase, workspaceId),
  ])

  const files = readdirSync(SAMPLES_DIR)
    .filter((name) => name.endsWith(".xlsx") && !name.startsWith("~$"))
    .sort()

  console.log(`대상 파일 ${files.length}개\n`)

  let grandInserted = 0
  let grandUpdated = 0
  let grandSkipped = 0

  for (const fileName of files) {
    const started = Date.now()

    const raw = (await readSheet(path.join(SAMPLES_DIR, fileName), 1)) as RawCell[][]
    const parsed = processRows(raw)

    if (parsed.unmatchedRequiredFields.length > 0) {
      console.log(`${fileName}: 필수 컬럼 누락 ${parsed.unmatchedRequiredFields.join(",")} — 건너뜀`)
      continue
    }

    // 업로드 이력을 남긴다. 화면에서 올린 것과 동일하게 추적되도록.
    const fileHash = createHash("sha256")
      .update(readFileSync(path.join(SAMPLES_DIR, fileName)))
      .digest("hex")

    const { data: run } = await supabase
      .from("import_runs")
      .insert({
        workspace_id: workspaceId,
        uploaded_by: profile.id,
        file_name: fileName,
        file_hash: fileHash,
        total_rows: parsed.rows.length,
        status: "IMPORTING",
      })
      .select("id")
      .single()

    if (!run) {
      console.log(`${fileName}: import_runs 생성 실패 — 건너뜀`)
      continue
    }

    let inserted = 0
    let updated = 0
    let skipped = 0

    for (let offset = 0; offset < parsed.rows.length; offset += BATCH_SIZE) {
      const slice = parsed.rows.slice(offset, offset + BATCH_SIZE)
      const fingerprinted = slice.map((row) => ({ row, ...computeFingerprint(row) }))

      // 기존 업체 조회. .in()은 GET 쿼리라 URI 길이 제한이 있어 잘게 나눈다.
      const lookups = fingerprinted
        .map((f) => f.fingerprint)
        .filter((fp): fp is string => fp !== null)

      const existing = new Map<string, { id: string; manualOverride: boolean }>()
      for (let i = 0; i < lookups.length; i += 100) {
        const { data } = await supabase
          .from("businesses")
          .select("id, fingerprint, manual_override")
          .eq("workspace_id", workspaceId)
          .in("fingerprint", lookups.slice(i, i + 100))

        for (const b of data ?? []) {
          if (b.fingerprint) existing.set(b.fingerprint, { id: b.id, manualOverride: b.manual_override })
        }
      }

      const toInsert: BusinessInsert[] = []
      const toUpdate: { id: string; patch: BusinessUpdate }[] = []
      // 같은 배치 안의 중복(파일 내부 중복)을 걸러 insert 시 unique 위반을 막는다.
      const seenInBatch = new Set<string>()

      for (const { row, fingerprint, manualReviewRequired, manualReviewReason } of fingerprinted) {
        const prior = fingerprint ? existing.get(fingerprint) : undefined

        const fields: BusinessUpdate = {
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
          source_file_name: fileName,
          source_import_id: run.id,
        }

        // 수동 판정이 확정된 업체는 재채점하지 않는다(PRODUCT_SPEC.md 21.1 시나리오 6·7).
        if (!prior?.manualOverride) {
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
              geocodeStatus: "PENDING",
              isNameMasked: row.isNameMasked,
              businessNo: row.businessNo,
              sourceStatus: row.sourceStatus,
            },
            { rules },
          )
          fields.score = result.score
          fields.grade = result.grade
          fields.recommendation_reasons = result.reasons as unknown as Database["public"]["Tables"]["businesses"]["Row"]["recommendation_reasons"]
          fields.rule_version = ruleVersion
          fields.industry_category = result.matchedCategory
        }

        if (prior) {
          toUpdate.push({ id: prior.id, patch: fields })
        } else if (fingerprint && seenInBatch.has(fingerprint)) {
          skipped += 1
        } else {
          if (fingerprint) seenInBatch.add(fingerprint)
          toInsert.push({ ...fields, workspace_id: workspaceId, fingerprint } as BusinessInsert)
        }
      }

      if (toInsert.length > 0) {
        const { data, error } = await supabase.from("businesses").insert(toInsert).select("id")
        if (error) {
          console.log(`  ${fileName} [${offset}] insert 실패: ${error.message}`)
        } else {
          inserted += data?.length ?? 0
        }
      }

      for (const item of toUpdate) {
        const { error } = await supabase.from("businesses").update(item.patch).eq("id", item.id)
        if (!error) updated += 1
      }

      process.stdout.write(
        `\r  ${fileName}: ${Math.min(offset + BATCH_SIZE, parsed.rows.length)}/${parsed.rows.length}`,
      )
    }

    await supabase
      .from("import_runs")
      .update({
        status: "DONE",
        inserted_rows: inserted,
        updated_rows: updated,
        completed_at: new Date().toISOString(),
      })
      .eq("id", run.id)

    grandInserted += inserted
    grandUpdated += updated
    grandSkipped += skipped

    const seconds = ((Date.now() - started) / 1000).toFixed(1)
    console.log(
      `\r  ${fileName}: 신규 ${inserted} / 갱신 ${updated} / 파일내중복 ${skipped}  (${seconds}s)`,
    )
  }

  console.log(`\n합계 — 신규 ${grandInserted}, 갱신 ${grandUpdated}, 파일내중복 ${grandSkipped}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
