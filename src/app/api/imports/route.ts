import { NextResponse } from "next/server"

import { requireApiRole } from "@/lib/api/require-role"
import { createClient } from "@/lib/supabase/server"

/** 업로드 이력 목록(PRODUCT_SPEC.md 6.3 12단계 "업로드 실행내역 저장"). */
export async function GET() {
  const auth = await requireApiRole(["ADMIN", "CALLER", "FIELD"])
  if (!auth.ok) return auth.response

  const supabase = await createClient()

  const { data: importRuns, error } = await supabase
    .from("import_runs")
    .select("*")
    .eq("workspace_id", auth.context.workspace.workspaceId)
    .order("created_at", { ascending: false })
    .limit(50)

  if (error) {
    return NextResponse.json({ error: "업로드 이력을 불러오지 못했습니다." }, { status: 500 })
  }

  return NextResponse.json({ importRuns })
}
