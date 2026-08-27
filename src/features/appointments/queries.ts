import type { SupabaseClient } from "@supabase/supabase-js"

import type { Database } from "@/types/supabase"

export type AppointmentWithBusiness = Database["public"]["Tables"]["appointments"]["Row"] & {
  businesses: Pick<
    Database["public"]["Tables"]["businesses"]["Row"],
    | "id"
    | "business_name"
    | "address_raw"
    | "phone_normalized"
    | "phone_raw"
    | "recommendation_reasons"
    | "latitude"
    | "longitude"
  > | null
}

function startOfDay(date: Date): string {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

function endOfDay(date: Date): string {
  const d = new Date(date)
  d.setHours(23, 59, 59, 999)
  return d.toISOString()
}

/** PRODUCT_SPEC.md 10.5/11.2: 오늘·내일·이번 주 방문일정. */
export async function listAppointmentsInRange(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  range: { from: Date; to: Date },
  assignedTo?: string
): Promise<AppointmentWithBusiness[]> {
  let query = supabase
    .from("appointments")
    .select(
      "*, businesses(id, business_name, address_raw, phone_normalized, phone_raw, recommendation_reasons, latitude, longitude)"
    )
    .eq("workspace_id", workspaceId)
    .gte("starts_at", startOfDay(range.from))
    .lte("starts_at", endOfDay(range.to))
    .order("starts_at", { ascending: true })

  if (assignedTo) query = query.eq("assigned_to", assignedTo)

  const { data, error } = await query
  if (error) {
    console.error("[appointments/queries] list failed", error)
    return []
  }
  return data as AppointmentWithBusiness[]
}

export async function listTodayAppointments(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  assignedTo?: string
) {
  const today = new Date()
  return listAppointmentsInRange(supabase, workspaceId, { from: today, to: today }, assignedTo)
}

export async function listTomorrowAppointments(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  assignedTo?: string
) {
  const tomorrow = new Date(Date.now() + 86400000)
  return listAppointmentsInRange(supabase, workspaceId, { from: tomorrow, to: tomorrow }, assignedTo)
}
