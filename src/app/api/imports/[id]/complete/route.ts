import { NextResponse } from "next/server"

import { importCompleteRequestSchema } from "@/features/importer/schema"
import { requireApiRole } from "@/lib/api/require-role"
import { createClient } from "@/lib/supabase/server"

/** 업로드를 마감하고 오류행 수·요약을 기록한다. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["ADMIN"])
  if (!auth.ok) return auth.response

  const { id: importRunId } = await params
  const body = await request.json().catch(() => null)
  const parsed = importCompleteRequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 })
  }

  const supabase = await createClient()
  const { workspaceId } = auth.context.workspace

  const { data: importRun } = await supabase
    .from("import_runs")
    .select("id, total_rows, inserted_rows, updated_rows")
    .eq("id", importRunId)
    .eq("workspace_id", workspaceId)
    .maybeSingle()

  if (!importRun) {
    return NextResponse.json({ error: "업로드 실행 내역을 찾을 수 없습니다." }, { status: 404 })
  }

  const { count: manualReviewCount } = await supabase
    .from("businesses")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("source_import_id", importRunId)
    .eq("manual_review_required", true)

  const summary = {
    totalRows: importRun.total_rows,
    insertedRows: importRun.inserted_rows,
    updatedRows: importRun.updated_rows,
    errorRows: parsed.data.errorRows,
    manualReviewRows: manualReviewCount ?? 0,
  }

  const { error } = await supabase
    .from("import_runs")
    .update({
      error_rows: parsed.data.errorRows,
      status: "DONE",
      completed_at: new Date().toISOString(),
      summary,
    })
    .eq("id", importRunId)

  if (error) {
    return NextResponse.json({ error: "업로드 마감에 실패했습니다." }, { status: 500 })
  }

  return NextResponse.json({ summary })
}
