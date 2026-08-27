import { redirect } from "next/navigation"

import { ImportHistory } from "@/features/importer/import-history"
import { ImportWizard } from "@/features/importer/import-wizard"
import { requireCurrentUser } from "@/features/auth/session"
import { createClient } from "@/lib/supabase/server"

export default async function ImportsPage() {
  const currentUser = await requireCurrentUser()

  // PRODUCT_SPEC.md 4.1: QDB 업로드는 ADMIN만 가능하다.
  if (!currentUser.workspace.roles.includes("ADMIN")) {
    redirect("/dashboard")
  }

  const supabase = await createClient()
  const { data: importRuns } = await supabase
    .from("import_runs")
    .select("*")
    .eq("workspace_id", currentUser.workspace.workspaceId)
    .order("created_at", { ascending: false })
    .limit(50)

  return (
    <div className="grid gap-6 p-4 md:p-6">
      <ImportWizard />
      <ImportHistory importRuns={importRuns ?? []} />
    </div>
  )
}
