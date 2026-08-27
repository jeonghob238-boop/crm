import { NextResponse } from "next/server"
import { z } from "zod"

import { updateAppointment } from "@/features/appointments/actions"
import { requireApiRole } from "@/lib/api/require-role"
import { createClient } from "@/lib/supabase/server"

const mutationSchema = z.object({
  mutationId: z.string().uuid(),
  entityType: z.literal("appointment"),
  entityId: z.string().uuid(),
  action: z.literal("updateAppointment"),
  payload: z.object({
    appointmentId: z.string().uuid(),
    status: z.enum(["SCHEDULED", "COMPLETED", "CANCELED", "NO_SHOW"]).optional(),
    memo: z.string().max(2000).optional(),
  }),
})

const requestSchema = z.object({ mutations: z.array(mutationSchema).max(200) })

/**
 * PRODUCT_SPEC.md 15.3: 오프라인 중 IndexedDB에 쌓인 변경을 재연결 시 일괄 반영한다.
 * sync_mutations.id로 중복 확인해 같은 mutation이 두 번 적용되지 않게 한다
 * (21.4 시나리오 3: "오프라인 메모가 재연결 후 한 번만 저장").
 */
export async function POST(request: Request) {
  const auth = await requireApiRole(["ADMIN", "CALLER", "FIELD"])
  if (!auth.ok) return auth.response
  const currentUser = auth.context

  const body = await request.json().catch(() => null)
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 })
  }

  const supabase = await createClient()
  const workspaceId = currentUser.workspace.workspaceId

  const results: { mutationId: string; applied: boolean }[] = []

  for (const mutation of parsed.data.mutations) {
    const { data: alreadyApplied } = await supabase
      .from("sync_mutations")
      .select("id")
      .eq("id", mutation.mutationId)
      .maybeSingle()

    if (alreadyApplied) {
      results.push({ mutationId: mutation.mutationId, applied: true })
      continue
    }

    const result = await updateAppointment(mutation.payload)
    if (!result.ok) {
      results.push({ mutationId: mutation.mutationId, applied: false })
      continue
    }

    const { error: recordError } = await supabase.from("sync_mutations").insert({
      id: mutation.mutationId,
      workspace_id: workspaceId,
      user_id: currentUser.userId,
      entity_type: mutation.entityType,
      entity_id: mutation.entityId,
      applied_at: new Date().toISOString(),
    })
    results.push({ mutationId: mutation.mutationId, applied: !recordError })
  }

  return NextResponse.json({ results })
}
