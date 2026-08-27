import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import { readSheet } from "read-excel-file/node"
import { beforeAll, describe, expect, it } from "vitest"

import { processRows, type RawCell } from "@/features/importer/process-rows"

/**
 * qdb-samples/는 실제 QDB 원본이라 커밋되지 않는다(CLAUDE.md "실사용 참고 샘플").
 * 로컬에 폴더가 있을 때만 실행해 실제 구조 회귀를 잡고, 없으면(신규 clone·CI) 건너뛴다.
 *
 * read-excel-file/node는 xlsx(zip) 압축해제에 worker_threads.Worker를 쓰는데, 이 환경에서는
 * 프로세스당 "최초" Worker 생성이 ~30초 걸린다(이후 호출은 즉시 재사용되어 수십ms). 이는
 * read-excel-file/이 파일 내용과 무관한 최초 스레드 기동 비용이라, 개별 테스트 타임아웃을
 * 늘리는 대신 beforeAll에서 한 번 "예열"해 실제 테스트는 정상 타임아웃으로 통과하게 한다.
 */
const SAMPLES_DIR = path.join(process.cwd(), "qdb-samples")
const hasSamples = existsSync(SAMPLES_DIR)
const XLSX_TIMEOUT_MS = 20000

describe.skipIf(!hasSamples)("processRows (실제 QDB 샘플 파일)", () => {
  beforeAll(async () => {
    await readSheet(path.join(SAMPLES_DIR, "포털DB_병원_1번.xlsx"), 1)
  }, 45000)

  it(
    "마스킹된 비회원 샘플(병원)을 컬럼 손실 없이 처리한다",
    async () => {
      const rows = (await readSheet(path.join(SAMPLES_DIR, "포털DB_병원_1번.xlsx"), 1)) as RawCell[][]
      const result = processRows(rows)

      expect(result.unmatchedRequiredFields).toEqual([])
      expect(result.skippedAnnouncementRow).toBe(true)
      expect(result.rows.length).toBeGreaterThan(0)
      // 이 샘플은 비회원용이라 사실상 모든 행이 마스킹되어 있어야 한다.
      const maskedRatio = result.rows.filter((r) => r.isNameMasked).length / result.rows.length
      expect(maskedRatio).toBeGreaterThan(0.8)
    },
    XLSX_TIMEOUT_MS
  )

  it(
    "전체업종 샘플의 분류(업종)가 정규화 후에도 그대로 보존된다",
    async () => {
      const rows = (await readSheet(
        path.join(SAMPLES_DIR, "포털DB_전체업종_1번.xlsx"),
        1
      )) as RawCell[][]
      const result = processRows(rows)

      expect(result.unmatchedRequiredFields).toEqual([])
      const industries = new Set(result.rows.map((r) => r.industryName))
      expect(industries.size).toBeGreaterThan(1)
    },
    XLSX_TIMEOUT_MS
  )

  it(
    "대용량(구매) 샘플에서 도로명/지번주소가 다른 과거 데이터를 도로명주소 우선으로 처리한다",
    async () => {
      const filePath = path.join(SAMPLES_DIR, "포털DB_병원_1번 (1).xlsx")
      if (!existsSync(filePath)) return

      const rows = (await readSheet(filePath, 1)) as RawCell[][]
      const result = processRows(rows)

      expect(result.rows.length).toBeGreaterThan(1000)
      // 대부분 unmasked 데이터라 마스킹 비율이 낮아야 한다.
      const maskedRatio = result.rows.filter((r) => r.isNameMasked).length / result.rows.length
      expect(maskedRatio).toBeLessThan(0.1)
      // 모든 행이 유효한 YYYY-MM-DD 형식의 openedAt을 가져야 한다.
      for (const row of result.rows) {
        expect(row.openedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      }
    },
    XLSX_TIMEOUT_MS
  )

  /**
   * 위 테스트들은 파일명을 하나씩 지정한다. 사용자가 새 샘플을 폴더에 넣으면
   * 그 파일은 어느 테스트에도 걸리지 않아 파서가 깨져도 조용히 넘어간다.
   * 이 스윕은 폴더 안의 모든 .xlsx를 실제로 돌려 그 구멍을 막는다.
   */
  const allSamples = hasSamples
    ? readdirSync(SAMPLES_DIR).filter((name) => name.endsWith(".xlsx") && !name.startsWith("~$"))
    : []

  /**
   * 타임아웃이 개별 테스트(20초)보다 넉넉한 이유: 실제 처리 비용은 파일당 약 150ms
   * (10,002행 기준 read 116ms + processRows 30ms)로 매우 싸다. 문제는 첫 대용량 파일이
   * 떠안는 콜드 스타트다 — 위 beforeAll 예열은 13KB짜리 마스킹 샘플을 읽어 worker는 깨우지만
   * 600KB대 파일의 OS 파일캐시·백신 스캔 비용까지 예열하지는 못한다. 콜드 머신에서 이 값이
   * 20초를 넘겨 첫 항목만 실패하는 것을 실제로 관측했다(재실행 시 3.4초에 17건 전부 통과).
   * 성능 문제를 감추는 게 아니라 환경 비용을 흡수하는 값이다.
   */
  const SWEEP_TIMEOUT_MS = 60000

  it.each(allSamples)(
    "%s: 필수 컬럼 인식과 행 파싱에 성공한다",
    async (fileName) => {
      const rows = (await readSheet(path.join(SAMPLES_DIR, fileName), 1)) as RawCell[][]
      const result = processRows(rows)

      // 필수 컬럼(업체명·분류·주소)을 모두 자동인식해야 저장이 막히지 않는다.
      expect(result.unmatchedRequiredFields).toEqual([])
      // 안내문구 행을 건너뛰고 실제 데이터에 도달해야 한다.
      expect(result.rows.length).toBeGreaterThan(0)

      for (const row of result.rows) {
        expect(row.businessName.trim()).not.toBe("")
        // openedAt은 없을 수 있지만, 있으면 반드시 정규화된 형식이어야 한다.
        if (row.openedAt !== null) {
          expect(row.openedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        }
      }
    },
    SWEEP_TIMEOUT_MS
  )
})
