import { NextResponse } from "next/server"
import { z } from "zod"

import {
  optimizeRoute,
  toMinuteOfDay,
  toTimeString,
  type RouteCandidate,
} from "@/features/routing/optimize-route"
import { createNaverTravelProvider } from "@/features/routing/naver-travel-provider"
import { buildTravelMatrix } from "@/features/routing/travel-time"
import { requireApiRole } from "@/lib/api/require-role"
import { createClient, createServiceRoleClient } from "@/lib/supabase/server"

/**
 * `build_route_preview` (§30.8).
 *
 * §30.8이 정한 계약을 그대로 지킨다.
 *   - **선택된 business ID만 받는다.** 업체 사실을 요청 본문에서 받지 않는다 —
 *     받으면 클라이언트가 위조한 업체로 경로를 만들 수 있다. 전부 DB에서 다시 읽는다.
 *   - 고정 약속은 서버에서 재조회한다. 클라이언트가 약속 시간을 바꿔 보낼 수 없어야 한다.
 *   - 이동시간 provider를 호출한다.
 *   - 실행가능한 경로와 **제외된 후보·이유**를 함께 반환한다.
 *
 * 저장하지 않는다. §30.8: `confirm_route_plan`은 사용자가 명시적으로 누를 때만 실행된다.
 */
export const dynamic = "force-dynamic"

const requestSchema = z.object({
  businessIds: z.array(z.string().uuid()).min(1).max(12),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startAddress: z.object({ latitude: z.number(), longitude: z.number() }).nullable(),
  workStart: z.string().regex(/^\d{2}:\d{2}$/).default("09:00"),
  workEnd: z.string().regex(/^\d{2}:\d{2}$/).default("18:00"),
  visitMinutes: z.number().int().min(5).max(120).default(20),
  returnToStart: z.boolean().default(true),
  useLunchBreak: z.boolean().default(true),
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

  // 업체 사실은 전부 DB에서 다시 읽는다(§30.8).
  const { data: businesses } = await supabase
    .from("businesses")
    .select("id, business_name, latitude, longitude, recommendation_score, score, do_not_call")
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .in("id", input.businessIds)

  if (!businesses || businesses.length === 0) {
    return NextResponse.json({ error: "업체를 찾을 수 없습니다." }, { status: 404 })
  }

  // 고정 약속을 서버에서 재조회한다. 클라이언트가 보낸 시간은 쓰지 않는다.
  const dayStart = `${input.date}T00:00:00.000Z`
  const dayEnd = `${input.date}T23:59:59.999Z`

  const { data: appointments } = await supabase
    .from("appointments")
    .select("business_id, starts_at, ends_at")
    .eq("workspace_id", workspaceId)
    .eq("status", "SCHEDULED")
    .gte("starts_at", dayStart)
    .lte("starts_at", dayEnd)

  const windowByBusiness = new Map<string, { startMinute: number; endMinute: number }>()
  for (const appointment of appointments ?? []) {
    const start = new Date(appointment.starts_at)
    const end = appointment.ends_at ? new Date(appointment.ends_at) : null
    const startMinute = start.getHours() * 60 + start.getMinutes()

    windowByBusiness.set(appointment.business_id, {
      startMinute,
      // 종료시각이 없으면 30분 허용창을 준다. 약속은 보통 정시 언저리에 시작한다.
      endMinute: end ? end.getHours() * 60 + end.getMinutes() : startMinute + 30,
    })
  }

  const candidates: RouteCandidate[] = businesses
    .filter((row) => !row.do_not_call)
    .map((row) => ({
      businessId: row.id,
      name: row.business_name,
      coordinate: {
        latitude: row.latitude === null ? Number.NaN : Number(row.latitude),
        longitude: row.longitude === null ? Number.NaN : Number(row.longitude),
      },
      value: row.recommendation_score > 0 ? row.recommendation_score : row.score,
      visitMinutes: input.visitMinutes,
      fixedWindow: windowByBusiness.get(row.id) ?? null,
    }))

  // 출발지가 없으면 좌표가 있는 첫 후보를 기준점으로 삼는다.
  const fallbackStart = candidates.find((c) => Number.isFinite(c.coordinate.latitude))?.coordinate
  const start = input.startAddress ?? fallbackStart ?? null

  if (!start) {
    return NextResponse.json({
      state: "FAILED",
      blocks: [
        {
          type: "warning",
          code: "NO_COORDINATES",
          text: "선택한 업체에 좌표가 없어 동선을 만들 수 없습니다. 주소 좌표변환이 필요합니다.",
        },
      ],
    })
  }

  const end = input.returnToStart ? start : null
  const points = [start, ...candidates.map((c) => c.coordinate), ...(end ? [end] : [])]

  /**
   * 실도로 이동시간을 우선 쓰고, 키가 없거나 실패한 구간만 직선거리로 채운다.
   * 캐시는 service_role로 다룬다 — travel_time_cache는 authenticated에 정책이 없다.
   */
  const provider = createNaverTravelProvider({ supabase: createServiceRoleClient() })
  const matrix = await buildTravelMatrix(points, provider)

  const result = optimizeRoute({
    start,
    end,
    workStartMinute: toMinuteOfDay(input.workStart),
    workEndMinute: toMinuteOfDay(input.workEnd),
    lunch: input.useLunchBreak
      ? { startMinute: toMinuteOfDay("12:00"), endMinute: toMinuteOfDay("13:00") }
      : null,
    maxStops: input.businessIds.length,
    candidates,
    travelSeconds: matrix.seconds,
  })

  const warnings: { type: "warning"; code: string; text: string }[] = []

  // §12.6: fallback 경로를 "최적 동선"이라고 표시하면 안 된다. 사실을 함께 보낸다.
  if (matrix.isFallback) {
    warnings.push({
      type: "warning",
      code: "TRAVEL_TIME_FALLBACK",
      text: "실시간 도로 이동시간을 불러오지 못해 거리 기준 임시 동선입니다.",
    })
  }

  if (!result.feasible) {
    warnings.push({
      type: "warning",
      code: "INFEASIBLE",
      text: "고정 약속이나 종료시간을 지킬 수 없어 실행 가능한 동선을 만들지 못했습니다.",
    })
  }

  return NextResponse.json({
    state: result.feasible ? "SHOWING_ROUTE_PREVIEW" : "FAILED",
    isFallback: matrix.isFallback,
    generatedAt: new Date().toISOString(),
    summary: {
      stopCount: result.stops.length,
      totalTravelMinutes: result.totalTravelMinutes,
      totalWaitMinutes: result.totalWaitMinutes,
      finishTime: toTimeString(result.finishMinute),
    },
    blocks: [
      ...warnings,
      {
        type: "route_preview",
        stops: result.stops.map((stop) => ({
          ...stop,
          arrivalTime: toTimeString(stop.arrivalMinute),
          departureTime: toTimeString(stop.departureMinute),
        })),
        excluded: result.excluded,
      },
    ],
  })
}
