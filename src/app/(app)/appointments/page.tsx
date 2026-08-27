import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { CallButton, CopyAddressButton, MapButton, NaviButton } from "@/components/businesses/quick-actions"
import { requireCurrentUser } from "@/features/auth/session"
import { AppointmentActions } from "@/features/appointments/appointment-actions"
import { listAppointmentsInRange } from "@/features/appointments/queries"
import { RealtimeRefresher } from "@/features/realtime/realtime-refresher"
import { cn } from "@/lib/utils"
import { createClient } from "@/lib/supabase/server"
import type { RecommendationReason } from "@/types/domain"

const RANGE_LABEL: Record<string, string> = { today: "오늘", tomorrow: "내일", week: "이번 주" }

function formatTime(value: string) {
  return new Date(value).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function rangeFor(key: string): { from: Date; to: Date } {
  const today = new Date()
  if (key === "tomorrow") {
    const d = new Date(Date.now() + 86400000)
    return { from: d, to: d }
  }
  if (key === "week") {
    return { from: today, to: new Date(Date.now() + 6 * 86400000) }
  }
  return { from: today, to: today }
}

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>
}) {
  const { range: rangeParam } = await searchParams
  const range = rangeParam && rangeParam in RANGE_LABEL ? rangeParam : "today"

  const currentUser = await requireCurrentUser()
  const supabase = await createClient()
  const appointments = await listAppointmentsInRange(
    supabase,
    currentUser.workspace.workspaceId,
    rangeFor(range)
  )

  return (
    <div className="grid gap-4 p-4 md:p-6">
      <RealtimeRefresher workspaceId={currentUser.workspace.workspaceId} tables={["appointments"]} />
      <nav className="flex gap-2" aria-label="기간 선택">
        {Object.entries(RANGE_LABEL).map(([key, label]) => (
          <Link
            key={key}
            href={`/appointments?range=${key}`}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-medium",
              range === key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      {appointments.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            {RANGE_LABEL[range]} 방문일정이 없습니다.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {appointments.map((appt) => {
            const business = appt.businesses
            const reasons =
              (business?.recommendation_reasons as unknown as RecommendationReason[] | null) ?? []
            return (
              <Card key={appt.id}>
                <CardContent className="grid gap-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">{formatTime(appt.starts_at)}</p>
                      <Link
                        href={`/businesses/${appt.business_id}`}
                        className="text-lg font-semibold hover:underline"
                      >
                        {business?.business_name ?? "삭제된 업체"}
                      </Link>
                    </div>
                    <Badge variant={appt.status === "COMPLETED" ? "secondary" : "outline"}>
                      {appt.status}
                    </Badge>
                  </div>
                  {business && <p className="text-sm text-muted-foreground">{business.address_raw}</p>}
                  {reasons.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {reasons
                        .slice(0, 2)
                        .map((r) => r.label)
                        .join(" · ")}
                    </p>
                  )}
                  {appt.memo && <p className="text-sm">{appt.memo}</p>}
                  {business && (
                    <div className="flex flex-wrap items-center gap-2">
                      <CallButton phone={business.phone_normalized} />
                      <CopyAddressButton address={business.address_raw} />
                      <MapButton address={business.address_raw} />
                      <NaviButton
                        businessName={business.business_name}
                        address={business.address_raw}
                        latitude={business.latitude}
                        longitude={business.longitude}
                      />
                      <AppointmentActions appointmentId={appt.id} status={appt.status} />
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
