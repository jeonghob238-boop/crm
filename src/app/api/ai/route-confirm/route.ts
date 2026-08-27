import { NextResponse } from "next/server"
import { z } from "zod"

import { requireApiRole } from "@/lib/api/require-role"
import { createClient } from "@/lib/supabase/server"

/**
 * `confirm_route_plan` (§30.8).
 *
 * §30.8: "사용자가 `이 동선으로 시작`을 눌렀을 때만 저장. AI가 대화만으로 임의 확정하지 않는다."
 * 그래서 이 라우트는 **preview와 분리된 별도 엔드포인트**다. 추천이나 preview가
 * 실수로 동선을 확정하는 일이 구조적으로 불가능하다.
 *
 * preview 결과를 그대로 믿지 않고 stop 순서·시각만 받는다. 업체가 이 워크스페이스 것인지,
 * 수신거부가 아닌지는 여기서 다시 확인한다.
 */
export const dynamic = "force-dynamic"

const stopSchema = z.object({
  businessId: z.string().uuid(),
  sequence: z.number().int().min(1).max(20),
  arrivalTime: z.string().regex(/^\d{2}:\d{2}$/),
  departureTime: z.string().regex(/^\d{2}:\d{2}$/),
  travelMinutesFromPrevious: z.number().int().min(0),
  isFixed: z.boolean(),
})

const requestSchema = z.object({
  routeDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  stops: z.array(stopSchema).min(1).max(20),
  workStart: z.string().regex(/^\d{2}:\d{2}$/).default("09:00"),
  workEnd: z.string().regex(/^\d{2}:\d{2}$/).default("18:00"),
  visitMinutes: z.number().int().min(5).max(120).default(20),
  totalTravelMinutes: z.number().int().min(0),
  usedFallback: z.boolean(),
  matrixProvider: z.string().max(50),
})

export async function POST(request: Request) {
  const auth = await requireApiRole(["ADMIN", "CALLER", "FIELD"])
  if (!auth.ok) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 })
  }

  const supabase = await createClient()
  const { workspaceId } = auth.context.workspace
  const input = parsed.data

  // 업체가 이 워크스페이스 소속이고 방문 가능한지 다시 확인한다.
  const businessIds = input.stops.map((stop) => stop.businessId)
  const { data: businesses } = await supabase
    .from("businesses")
    .select("id, do_not_call")
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .in("id", businessIds)

  const allowed = new Set((businesses ?? []).filter((b) => !b.do_not_call).map((b) => b.id))
  const rejected = businessIds.filter((id) => !allowed.has(id))

  if (rejected.length > 0) {
    return NextResponse.json(
      {
        error: "방문할 수 없는 업체가 포함되어 있습니다.",
        rejectedCount: rejected.length,
      },
      { status: 400 },
    )
  }

  /**
   * 같은 날 기존 활성 동선을 취소한다.
   * 하루에 활성 동선이 둘이면 "오늘 동선"이 무엇인지 모호해진다(unique 인덱스가 이를 강제한다).
   */
  await supabase
    .from("route_plans")
    .update({ status: "CANCELLED" })
    .eq("workspace_id", workspaceId)
    .eq("route_date", input.routeDate)
    .eq("assigned_to", auth.context.userId)
    .eq("status", "ACTIVE")

  const { data: plan, error: planError } = await supabase
    .from("route_plans")
    .insert({
      workspace_id: workspaceId,
      route_date: input.routeDate,
      assigned_to: auth.context.userId,
      created_by: auth.context.userId,
      work_start: input.workStart,
      work_end: input.workEnd,
      default_visit_minutes: input.visitMinutes,
      status: "ACTIVE",
      matrix_provider: input.matrixProvider,
      used_fallback: input.usedFallback,
      total_travel_seconds: input.totalTravelMinutes * 60,
      total_visit_seconds: input.stops.length * input.visitMinutes * 60,
    })
    .select("id")
    .single()

  if (planError || !plan) {
    return NextResponse.json({ error: "동선 저장에 실패했습니다." }, { status: 500 })
  }

  const { error: stopsError } = await supabase.from("route_stops").insert(
    input.stops.map((stop) => ({
      route_plan_id: plan.id,
      workspace_id: workspaceId,
      business_id: stop.businessId,
      sequence: stop.sequence,
      /**
       * 오프셋을 반드시 붙인다.
       *
       * 경로엔진이 다루는 시각은 **KST 벽시계 기준**이다(09:00 근무 시작).
       * 오프셋 없이 `2026-08-27T09:06:00`으로 넣으면 timestamptz 컬럼이 이를 UTC로 해석해
       * 실제로는 KST 18:06으로 저장되고, 화면에 9시간 밀려 나온다(실제로 관측했다).
       */
      planned_arrival_at: `${input.routeDate}T${stop.arrivalTime}:00+09:00`,
      planned_departure_at: `${input.routeDate}T${stop.departureTime}:00+09:00`,
      travel_seconds_from_previous: stop.travelMinutesFromPrevious * 60,
      is_fixed: stop.isFixed,
      status: "PLANNED" as const,
    })),
  )

  if (stopsError) {
    // 방문지 없는 빈 동선이 남지 않게 되돌린다.
    await supabase.from("route_plans").delete().eq("id", plan.id)
    return NextResponse.json({ error: "방문지 저장에 실패했습니다." }, { status: 500 })
  }

  return NextResponse.json({
    state: "ROUTE_CONFIRMED",
    routePlanId: plan.id,
    stopCount: input.stops.length,
    routeDate: input.routeDate,
  })
}
