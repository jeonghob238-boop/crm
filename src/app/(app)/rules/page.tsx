import { redirect } from "next/navigation"

import { requireCurrentUser } from "@/features/auth/session"
import { fetchAllRulesForManagement } from "@/features/recommendation/fetch-rules"
import { RulesManager, type RuleRowView } from "@/features/recommendation/rules-manager"
import { createClient } from "@/lib/supabase/server"

export default async function RulesPage() {
  const currentUser = await requireCurrentUser()

  // PRODUCT_SPEC.md 4.1: 추천규칙 수정은 ADMIN만 가능하다.
  if (!currentUser.workspace.roles.includes("ADMIN")) {
    redirect("/dashboard")
  }

  const supabase = await createClient()
  const rows = await fetchAllRulesForManagement(supabase, currentUser.workspace.workspaceId)

  const rules: RuleRowView[] = rows.map((row) => ({
    id: row.id,
    ruleType: row.rule_type,
    category: row.category,
    keyword: row.keyword,
    scoreValue: row.score_value,
    isActive: row.is_active,
    isWorkspaceOwned: row.workspace_id !== null,
  }))

  return (
    <div className="grid gap-6 p-4 md:p-6">
      <RulesManager rules={rules} />
    </div>
  )
}
