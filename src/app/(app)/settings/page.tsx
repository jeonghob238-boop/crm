import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { requireCurrentUser } from "@/features/auth/session"
import { InviteMemberForm } from "@/features/auth/invite-member-form"
import { createClient } from "@/lib/supabase/server"

const ROLE_LABEL: Record<string, string> = {
  ADMIN: "관리자",
  CALLER: "콜담당자",
  FIELD: "현장영업",
}

export default async function SettingsPage() {
  const currentUser = await requireCurrentUser()
  const supabase = await createClient()

  const { data: memberRows } = await supabase
    .from("workspace_members")
    .select("user_id, role, profiles(display_name)")
    .eq("workspace_id", currentUser.workspace.workspaceId)

  const membersByUser = new Map<
    string,
    { displayName: string; roles: string[] }
  >()
  for (const row of memberRows ?? []) {
    const entry = membersByUser.get(row.user_id) ?? {
      displayName: row.profiles?.display_name ?? "이름 없음",
      roles: [],
    }
    entry.roles.push(row.role)
    membersByUser.set(row.user_id, entry)
  }

  const isAdmin = currentUser.workspace.roles.includes("ADMIN")

  return (
    <div className="grid gap-6 p-4 md:p-6">
      <Card>
        <CardHeader>
          <CardTitle>워크스페이스</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{currentUser.workspace.workspaceName}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>멤버</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {Array.from(membersByUser.entries()).map(([userId, member]) => (
            <div key={userId} className="flex items-center justify-between text-sm">
              <span>{member.displayName}</span>
              <div className="flex gap-1">
                {member.roles.map((role) => (
                  <Badge key={role} variant="secondary">
                    {ROLE_LABEL[role] ?? role}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle>멤버 초대</CardTitle>
          </CardHeader>
          <CardContent>
            <InviteMemberForm />
          </CardContent>
        </Card>
      )}
    </div>
  )
}
