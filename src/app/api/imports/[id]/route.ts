import { NextResponse } from "next/server"

import { requireApiRole } from "@/lib/api/require-role"
import { createClient } from "@/lib/supabase/server"

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["ADMIN", "CALLER", "FIELD"])
  if (!auth.ok) return auth.response

  const { id } = await params
  const supabase = await createClient()

  const { data: importRun, error } = await supabase
    .from("import_runs")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", auth.context.workspace.workspaceId)
    .maybeSingle()

  if (error || !importRun) {
    return NextResponse.json({ error: "업로드 실행 내역을 찾을 수 없습니다." }, { status: 404 })
  }

  return NextResponse.json({ importRun })
}
