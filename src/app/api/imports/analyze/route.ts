import { NextResponse } from "next/server"

import { requireApiRole } from "@/lib/api/require-role"
import { createClient } from "@/lib/supabase/server"
import { importAnalyzeRequestSchema } from "@/features/importer/schema"

/**
 * 새 업로드를 시작하며 import_runs 행을 만든다. 실제 파싱·컬럼매핑은 브라우저에서
 * 이미 끝났으므로(PRODUCT_SPEC.md 4.2), 여기서는 이력 등록과 "같은 파일 재업로드" 감지만 한다.
 */
export async function POST(request: Request) {
  const auth = await requireApiRole(["ADMIN"])
  if (!auth.ok) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = importAnalyzeRequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 })
  }

  const supabase = await createClient()
  const { workspaceId } = auth.context.workspace

  const { data: previousRun } = await supabase
    .from("import_runs")
    .select("id, created_at, inserted_rows, updated_rows")
    .eq("workspace_id", workspaceId)
    .eq("file_hash", parsed.data.fileHash)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  const { data: importRun, error } = await supabase
    .from("import_runs")
    .insert({
      workspace_id: workspaceId,
      uploaded_by: auth.context.userId,
      file_name: parsed.data.fileName,
      file_hash: parsed.data.fileHash,
      total_rows: parsed.data.totalRows,
      status: "IMPORTING",
    })
    .select("id")
    .single()

  if (error || !importRun) {
    return NextResponse.json({ error: "업로드 시작에 실패했습니다." }, { status: 500 })
  }

  return NextResponse.json({
    importRunId: importRun.id,
    previousRun: previousRun ?? null,
  })
}
