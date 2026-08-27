import { CallButton, NaviButton } from "@/components/businesses/quick-actions"
import { Card, CardContent } from "@/components/ui/card"
import { VisitResultButton } from "@/features/visits/visit-result-button"
import type { Database } from "@/types/supabase"

type Business = {
  business_name: string
  address_raw: string
  phone_normalized: string | null
  latitude: number | null
  longitude: number | null
}

export type TodayRouteStop = Database["public"]["Tables"]["route_stops"]["Row"] & {
  businesses: Business | null
}

const STATUS_LABEL: Record<string, string> = {
  PLANNED: "예정",
  EN_ROUTE: "이동중",
  ARRIVED: "도착",
  COMPLETED: "완료",
  SKIPPED: "건너뜀",
}

function formatTime(value: string | null): string {
  if (!value) return "-"
  return new Date(value).toLocaleTimeString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
  })
}

/**
 * 오늘 확정된 동선.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §13.2, §13.4
 *
 * §12.6: 직선거리로 만든 경로를 "최적 동선"이라고 표시하지 않는다.
 * `usedFallback`이면 그 사실을 화면에 그대로 적는다.
 */
export function TodayRoute({
  stops,
  usedFallback,
  generatedAt,
}: {
  stops: TodayRouteStop[]
  usedFallback: boolean
  generatedAt: string
}) {
  if (stops.length === 0) return null

  const remaining = stops.filter((stop) => stop.status === "PLANNED").length

  return (
    <Card>
      <CardContent className="grid gap-3 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">
            오늘 동선 · {stops.length}곳
            {remaining > 0 && <span className="text-muted-foreground"> (남은 {remaining}곳)</span>}
          </h2>
          {/* §12.5: 캐시를 써도 경로 생성시각을 표시한다. */}
          <span className="text-xs text-muted-foreground">{formatTime(generatedAt)} 생성</span>
        </div>

        {usedFallback && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
            실시간 도로 이동시간을 불러오지 못해 거리 기준 임시 동선입니다.
          </p>
        )}

        <ol className="grid gap-2">
          {stops.map((stop) => {
            const business = stop.businesses
            const done = stop.status === "COMPLETED" || stop.status === "SKIPPED"

            return (
              <li
                key={stop.id}
                className={`rounded-xl border p-3 ${done ? "opacity-60" : ""}`}
              >
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground">
                    {stop.sequence}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-medium">
                      {business?.business_name ?? "삭제된 업체"}
                      {stop.is_fixed && (
                        <span className="ml-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-800 dark:text-amber-300">
                          약속
                        </span>
                      )}
                      {done && (
                        <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                          {STATUS_LABEL[stop.status] ?? stop.status}
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {formatTime(stop.planned_arrival_at)}~{formatTime(stop.planned_departure_at)}
                      {stop.travel_seconds_from_previous > 0 &&
                        ` · 이동 ${Math.round(stop.travel_seconds_from_previous / 60)}분`}
                    </p>
                    {business && (
                      <p className="mt-0.5 text-sm text-muted-foreground">{business.address_raw}</p>
                    )}
                  </div>
                </div>

                {business && !done && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <CallButton phone={business.phone_normalized} />
                    <NaviButton
                      businessName={business.business_name}
                      address={business.address_raw}
                      latitude={business.latitude}
                      longitude={business.longitude}
                    />
                    <VisitResultButton
                      businessId={stop.business_id}
                      businessName={business.business_name}
                      routeStopId={stop.id}
                      className="flex-1"
                    />
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}
