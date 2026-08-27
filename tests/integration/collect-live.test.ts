import { createClient } from "@supabase/supabase-js"
import { describe, expect, it } from "vitest"

import { runCollection } from "@/features/public-data/run-collection"
import type { Database } from "@/types/supabase"

/**
 * 실제 공공 API + 실제 로컬 DB로 수집을 돌린다.
 * Phase 2 완료조건("샘플 지역 1곳의 실제 응답 수집", "재실행시 중복 0건")의 최종 검증이다.
 *
 * 로컬 Supabase와 인증키가 있을 때만 돈다.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const hasKey = Boolean(process.env.PUBLIC_DATA_SERVICE_KEY_DECODED)
const canRun = Boolean(url && key && hasKey)

describe.skipIf(!canRun)("실제 수집 (부천 원미구)", () => {
  const supabase = createClient<Database>(url!, key!)

  it(
    "실제 API에서 수집하고, 재실행해도 중복이 생기지 않는다",
    async () => {
      const { data: ws } = await supabase.from("workspaces").select("id").limit(1).single()
      const workspaceId = ws!.id

      const first = await runCollection({
        supabase,
        workspaceId,
        sourceCode: "HIRA_HOSPITAL",
        regions: [{ sidoCode: "310000", sigunguCode: "310303" }],
        maxAgeDays: 180,
      })

      expect(first.error).toBeNull()
      expect(first.summary).not.toBeNull()
      expect(first.summary!.status).toBe("SUCCESS")
      // 실제 API에 닿았다는 증거. 부천 원미구에는 700곳 넘는 의료기관이 있다.
      expect(first.summary!.fetchedCount).toBeGreaterThan(0)

      // 수집이 실제로 업체를 남겼는지 본다.
      // "실행 전보다 늘었는가"로 검증하면 이미 수집된 DB에서 재실행할 때 실패한다 —
      // 테스트가 DB 상태에 의존하면 안 되므로, 상태와 무관한 불변식으로 확인한다.
      const afterFirst = await countBusinesses(supabase, workspaceId)
      expect(afterFirst).toBeGreaterThan(0)

      // ── 같은 수집을 즉시 다시 돌린다.
      const second = await runCollection({
        supabase,
        workspaceId,
        sourceCode: "HIRA_HOSPITAL",
        regions: [{ sidoCode: "310000", sigunguCode: "310303" }],
        maxAgeDays: 180,
      })

      expect(second.summary!.status).toBe("SUCCESS")
      // 내용이 그대로라 전부 중복으로 걸러져야 한다. 이것이 Phase 2 완료조건이다.
      expect(second.summary!.newCount).toBe(0)
      expect(second.summary!.updatedCount).toBe(0)
      expect(second.summary!.duplicateCount).toBeGreaterThan(0)

      const afterSecond = await countBusinesses(supabase, workspaceId)
      expect(afterSecond).toBe(afterFirst)
    },
    180000,
  )
})

async function countBusinesses(
  supabase: ReturnType<typeof createClient<Database>>,
  workspaceId: string,
): Promise<number> {
  const { count } = await supabase
    .from("businesses")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
  return count ?? 0
}
