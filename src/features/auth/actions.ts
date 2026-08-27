"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { createClient, createServiceRoleClient } from "@/lib/supabase/server"
import { requireCurrentUser } from "@/features/auth/session"

const inviteSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(1),
  role: z.enum(["ADMIN", "CALLER", "FIELD"]),
})

export interface InviteMemberResult {
  ok: boolean
  message: string
}

/**
 * 워크스페이스에 새 팀원을 초대한다. ADMIN만 호출 가능하다(PRODUCT_SPEC.md 4.1).
 * service role로 auth.users를 생성한 뒤, 요청자 세션 클라이언트로 workspace_members를
 * 삽입해 RLS(ADMIN만 멤버 추가 가능)가 실제로 검증되도록 한다.
 */
export async function inviteMember(formData: FormData): Promise<InviteMemberResult> {
  const currentUser = await requireCurrentUser()

  if (!currentUser.workspace.roles.includes("ADMIN")) {
    return { ok: false, message: "관리자만 팀원을 초대할 수 있습니다." }
  }

  const parsed = inviteSchema.safeParse({
    email: formData.get("email"),
    displayName: formData.get("displayName"),
    role: formData.get("role"),
  })

  if (!parsed.success) {
    return { ok: false, message: "입력값을 확인해 주세요." }
  }

  const serviceClient = createServiceRoleClient()
  const { data: invited, error: inviteError } = await serviceClient.auth.admin.inviteUserByEmail(
    parsed.data.email,
    { data: { display_name: parsed.data.displayName } }
  )

  if (inviteError || !invited.user) {
    return {
      ok: false,
      message: inviteError?.message.includes("already been registered")
        ? "이미 가입된 이메일입니다."
        : "초대 메일 발송에 실패했습니다.",
    }
  }

  const supabase = await createClient()
  const { error: memberError } = await supabase.from("workspace_members").insert({
    workspace_id: currentUser.workspace.workspaceId,
    user_id: invited.user.id,
    role: parsed.data.role,
  })

  if (memberError) {
    return { ok: false, message: "멤버십 등록에 실패했습니다." }
  }

  revalidatePath("/settings")
  return { ok: true, message: `${parsed.data.email}로 초대 메일을 보냈습니다.` }
}
