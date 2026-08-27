"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { requireCurrentUser } from "@/features/auth/session"
import { createClient } from "@/lib/supabase/server"

export interface ActionResult {
  ok: boolean
  message: string
}

/**
 * 방문약속을 만든다. PRODUCT_SPEC.md 21.3 시나리오: "방문약속 저장 시 일정과 활동로그 동시 생성".
 */
const createSchema = z.object({
  businessId: z.string().uuid(),
  startsAt: z.string().datetime(),
  assignedTo: z.string().uuid(),
  memo: z.string().max(2000).optional(),
  reminderMinutes: z.number().int().min(0).max(1440).default(30),
})

export async function createAppointment(input: z.infer<typeof createSchema>): Promise<ActionResult> {
  const parsed = createSchema.parse(input)
  const currentUser = await requireCurrentUser()
  const supabase = await createClient()

  const { data: business } = await supabase
    .from("businesses")
    .select("id, lead_status, workspace_id")
    .eq("id", parsed.businessId)
    .single()
  if (!business) return { ok: false, message: "업체를 찾을 수 없습니다." }

  const { error: appointmentError } = await supabase.from("appointments").insert({
    workspace_id: business.workspace_id,
    business_id: parsed.businessId,
    assigned_to: parsed.assignedTo,
    starts_at: parsed.startsAt,
    memo: parsed.memo ?? null,
    reminder_minutes: parsed.reminderMinutes,
    created_by: currentUser.userId,
  })
  if (appointmentError) return { ok: false, message: "방문약속 저장에 실패했습니다." }

  await supabase
    .from("businesses")
    .update({ lead_status: "VISIT_SCHEDULED", next_action_at: parsed.startsAt })
    .eq("id", parsed.businessId)

  await supabase.from("activities").insert({
    workspace_id: business.workspace_id,
    business_id: parsed.businessId,
    activity_type: "STATUS_CHANGE",
    actor_id: currentUser.userId,
    title: "방문약속 등록",
    content: parsed.memo ?? null,
    from_status: business.lead_status,
    to_status: "VISIT_SCHEDULED",
    occurred_at: new Date().toISOString(),
  })

  revalidatePath("/appointments")
  revalidatePath("/today")
  revalidatePath(`/businesses/${parsed.businessId}`)
  revalidatePath("/dashboard")
  return { ok: true, message: "방문약속을 저장했습니다." }
}

const APPOINTMENT_STATUSES = ["SCHEDULED", "COMPLETED", "CANCELED", "NO_SHOW"] as const

const updateSchema = z.object({
  appointmentId: z.string().uuid(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  startsAt: z.string().datetime().optional(),
  memo: z.string().max(2000).optional(),
})

export async function updateAppointment(input: z.infer<typeof updateSchema>): Promise<ActionResult> {
  const parsed = updateSchema.parse(input)
  const currentUser = await requireCurrentUser()
  const supabase = await createClient()

  const { data: appointment } = await supabase
    .from("appointments")
    .select("id, business_id, workspace_id")
    .eq("id", parsed.appointmentId)
    .single()
  if (!appointment) return { ok: false, message: "일정을 찾을 수 없습니다." }

  const patch: { status?: (typeof APPOINTMENT_STATUSES)[number]; starts_at?: string; memo?: string } = {}
  if (parsed.status) patch.status = parsed.status
  if (parsed.startsAt) patch.starts_at = parsed.startsAt
  if (parsed.memo !== undefined) patch.memo = parsed.memo

  const { error } = await supabase.from("appointments").update(patch).eq("id", parsed.appointmentId)
  if (error) return { ok: false, message: "일정 수정에 실패했습니다." }

  if (parsed.status === "COMPLETED") {
    await supabase.from("activities").insert({
      workspace_id: appointment.workspace_id,
      business_id: appointment.business_id,
      activity_type: "VISIT",
      actor_id: currentUser.userId,
      title: "방문완료",
      content: parsed.memo ?? null,
      occurred_at: new Date().toISOString(),
    })
  }

  revalidatePath("/appointments")
  revalidatePath("/today")
  revalidatePath(`/businesses/${appointment.business_id}`)
  return { ok: true, message: "일정을 업데이트했습니다." }
}
