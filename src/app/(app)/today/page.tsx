import Link from "next/link"

import { CallButton, CopyAddressButton, MapButton, NaviButton } from "@/components/businesses/quick-actions"
import { Card, CardContent } from "@/components/ui/card"
import { requireCurrentUser } from "@/features/auth/session"
import { listTodayAppointments } from "@/features/appointments/queries"
import {
  DEFAULT_NEW_WINDOW_DAYS,
  newWindowFilter,
  newWindowLabel,
  newWindowSince,
} from "@/features/businesses/new-window"
import { SyncStatusBadge } from "@/features/offline/sync-status-badge"
import { RealtimeRefresher } from "@/features/realtime/realtime-refresher"
import { TodayRoute, type TodayRouteStop } from "@/features/routing/today-route"
import { VisitResultButton } from "@/features/visits/visit-result-button"
import { createClient } from "@/lib/supabase/server"

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export default async function TodayPage() {
  const currentUser = await requireCurrentUser()
  const supabase = await createClient()

  /**
   * 등록일 기준 신규 구간(§8.3 기본 90일).
   * 이 조건이 없으면 적재된 10만 건이 그대로 세어져 `오늘 콜예정 102,432건`이 나온다.
   */
  const since = newWindowSince(DEFAULT_NEW_WINDOW_DAYS)

  const [appointments, { count: callQueueCount }] = await Promise.all([
    listTodayAppointments(supabase, currentUser.workspace.workspaceId, currentUser.userId),
    supabase
      .from("businesses")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", currentUser.workspace.workspaceId)
      .eq("do_not_call", false)
      .in("lead_status", ["NEW", "CALL_QUEUED", "CALLING", "HOLD"])
      .not("phone_normalized", "is", null)
      .is("deleted_at", null)
      .or("province.in.(인천),and(province.eq.경기,city.eq.부천시)")
      .or(newWindowFilter(since)),
  ])

  /**
   * 오늘 확정된 동선. §30.8의 confirm_route_plan으로 저장된 것이다.
   * 방문일정(appointments)과는 별개다 — 약속은 시간이 잡힌 것이고,
   * 동선은 그 약속을 포함해 하루 순서를 계산한 결과다.
   */
  const today = new Date().toISOString().slice(0, 10)
  const { data: routePlan } = await supabase
    .from("route_plans")
    .select("id, used_fallback, generated_at")
    .eq("workspace_id", currentUser.workspace.workspaceId)
    .eq("route_date", today)
    .eq("assigned_to", currentUser.userId)
    .eq("status", "ACTIVE")
    .maybeSingle()

  let routeStops: TodayRouteStop[] = []
  if (routePlan) {
    const { data } = await supabase
      .from("route_stops")
      .select(
        "*, businesses(business_name, address_raw, phone_normalized, latitude, longitude)",
      )
      .eq("route_plan_id", routePlan.id)
      .order("sequence")

    routeStops = (data ?? []) as TodayRouteStop[]
  }

  const next = appointments[0]

  return (
    <div className="grid gap-4 p-4">
      <RealtimeRefresher
        workspaceId={currentUser.workspace.workspaceId}
        tables={["appointments", "businesses"]}
      />
      <div className="flex justify-end">
        <SyncStatusBadge />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">오늘 방문</div>
            <div className="text-2xl font-semibold">{appointments.length}건</div>
          </CardContent>
        </Card>
        <Link href="/calls">
          <Card>
            <CardContent className="p-4">
              {/* "오늘"이 아니라 대기열이다. 이름이 실제로 세는 대상과 맞아야 한다. */}
              <div className="text-xs text-muted-foreground">
                콜 대기열 · {newWindowLabel(DEFAULT_NEW_WINDOW_DAYS)}
              </div>
              <div className="text-2xl font-semibold">
                {(callQueueCount ?? 0).toLocaleString("ko-KR")}건
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {routePlan && (
        <TodayRoute
          stops={routeStops}
          usedFallback={routePlan.used_fallback}
          generatedAt={routePlan.generated_at}
        />
      )}

      {next ? (
        <Card>
          <CardContent className="grid gap-2 p-4">
            <p className="text-xs text-muted-foreground">다음 방문 · {formatTime(next.starts_at)}</p>
            <Link
              href={`/businesses/${next.business_id}`}
              className="text-lg font-semibold hover:underline"
            >
              {next.businesses?.business_name ?? "삭제된 업체"}
            </Link>
            {next.businesses && (
              <>
                <p className="text-sm text-muted-foreground">{next.businesses.address_raw}</p>
                <div className="flex flex-wrap gap-2">
                  <CallButton phone={next.businesses.phone_normalized} />
                  <CopyAddressButton address={next.businesses.address_raw} />
                  <MapButton address={next.businesses.address_raw} />
                  <NaviButton
                    businessName={next.businesses.business_name}
                    address={next.businesses.address_raw}
                    latitude={next.businesses.latitude}
                    longitude={next.businesses.longitude}
                  />
                  <VisitResultButton
                    businessId={next.business_id}
                    businessName={next.businesses.business_name}
                  />
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-6 text-center text-sm text-muted-foreground">
            {routePlan
              ? "동선 외 별도 방문약속은 없습니다."
              : "오늘 예정된 방문이 없습니다. AI 추천에서 동선을 만들어 보세요."}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
