import { notFound } from "next/navigation"

import { GradeBadge } from "@/components/businesses/grade-badge"
import { resolveDisplayScore } from "@/features/recommendation/v2/legacy-bridge"
import { CallButton, CopyAddressButton, MapButton, NaviButton } from "@/components/businesses/quick-actions"
import { StatusBadge } from "@/components/businesses/status-badge"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requireCurrentUser } from "@/features/auth/session"
import { ActivityTimeline, type ActivityItem } from "@/features/businesses/activity-timeline"
import { AppointmentForm } from "@/features/businesses/appointment-form"
import { DncButton } from "@/features/businesses/dnc-button"
import { ManualOverrideForm } from "@/features/businesses/manual-override-form"
import { MemoForm } from "@/features/businesses/memo-form"
import { GeocodeButton } from "@/features/businesses/geocode-button"
import { getBusinessDetail } from "@/features/businesses/query"
import { StatusChangeForm } from "@/features/businesses/status-change-form"
import { RealtimeRefresher } from "@/features/realtime/realtime-refresher"
import { createClient } from "@/lib/supabase/server"
import type { RecommendationReason } from "@/types/domain"

/**
 * 기준일의 출처를 사람이 읽을 수 있게 표시한다.
 *
 * V2 §8.1이 개업일·인허가일·최초수집일을 엄격히 구분하라고 요구하는 이유가 이것이다 —
 * 영업사원이 "개업 34일째"를 보고 방문 순서를 정하는데 그 근거가 인허가일인지
 * 개설일인지 포털 등록일인지에 따라 신뢰도가 다르다.
 *
 * V2 수집 경로는 `start_date_basis`(OPENED_AT/PERMIT_DATE/UNKNOWN)를 쓰고,
 * V1 QDB 경로는 `opened_at_source`를 쓴다. V2 값이 있으면 그쪽이 정확하다.
 */
const START_DATE_BASIS_LABEL: Record<string, string> = {
  OPENED_AT: "개설일 기준",
  PERMIT_DATE: "인허가일 기준",
  UNKNOWN: "출처 불명",
}

const OPENED_AT_SOURCE_LABEL: Record<string, string> = {
  LICENSE_DATE: "인허가일 기준",
  PORTAL_REGISTERED_AT: "포털 등록일 기준",
  UNKNOWN: "출처 불명",
}

function openedAtBasisLabel(business: {
  recommendation_scored_at: string | null
  start_date_basis: string
  opened_at_source: string
}): string {
  return business.recommendation_scored_at
    ? (START_DATE_BASIS_LABEL[business.start_date_basis] ?? "출처 불명")
    : (OPENED_AT_SOURCE_LABEL[business.opened_at_source] ?? "출처 불명")
}

const GEOCODE_STATUS_LABEL: Record<string, string> = {
  PENDING: "변환 대기",
  SUCCESS: "변환 완료",
  FAILED: "변환 실패",
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })
}

export default async function BusinessDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const currentUser = await requireCurrentUser()
  const supabase = await createClient()

  const business = await getBusinessDetail(supabase, currentUser.workspace.workspaceId, id)
  if (!business) notFound()

  // V2 수집 경로로 채점된 업체는 A+까지 구분되는 V2 점수를 쓴다(legacy-bridge.ts 참고).
  const displayScore = resolveDisplayScore(business)

  const [{ data: activityRows }, { data: appointmentRows }, { data: memberRows }] = await Promise.all([
    supabase
      .from("activities")
      .select("id, activity_type, title, content, from_status, to_status, occurred_at, profiles(display_name)")
      .eq("business_id", id)
      .eq("is_deleted", false)
      .order("occurred_at", { ascending: false })
      .limit(50),
    supabase
      .from("appointments")
      .select("id, starts_at, status, memo, profiles!appointments_assigned_to_fkey(display_name)")
      .eq("business_id", id)
      .order("starts_at", { ascending: false })
      .limit(20),
    supabase
      .from("workspace_members")
      .select("user_id, profiles(display_name)")
      .eq("workspace_id", currentUser.workspace.workspaceId),
  ])

  const activities: ActivityItem[] = (activityRows ?? []).map((row) => ({
    id: row.id,
    activityType: row.activity_type,
    title: row.title,
    content: row.content,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    actorName: row.profiles?.display_name ?? "알 수 없음",
    occurredAt: row.occurred_at,
  }))

  const membersById = new Map<string, string>()
  for (const row of memberRows ?? []) {
    membersById.set(row.user_id, row.profiles?.display_name ?? "이름 없음")
  }
  const members = Array.from(membersById.entries()).map(([id, displayName]) => ({ id, displayName }))

  const reasons = (business.recommendation_reasons as unknown as RecommendationReason[] | null) ?? []
  const isAdmin = currentUser.workspace.roles.includes("ADMIN")

  return (
    <div className="grid gap-4 p-4 md:p-6">
      <RealtimeRefresher
        workspaceId={currentUser.workspace.workspaceId}
        tables={["businesses", "activities"]}
      />
      <Card>
        <CardContent className="grid gap-3 pt-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold">{business.business_name}</h1>
                <GradeBadge grade={displayScore.grade} />
                <span className="text-sm text-muted-foreground">{displayScore.score}점</span>
              </div>
              <p className="text-sm text-muted-foreground">{business.industry_name}</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={business.lead_status} />
              {business.do_not_call && <Badge variant="destructive">수신거부</Badge>}
              {business.manual_review_required && <Badge variant="outline">마스킹 수동검토 필요</Badge>}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <CallButton phone={business.phone_normalized} />
            <CopyAddressButton address={business.address_raw} />
            <MapButton address={business.address_raw} />
            <NaviButton
              businessName={business.business_name}
              address={business.address_raw}
              latitude={business.latitude}
              longitude={business.longitude}
            />
            {!business.do_not_call && (
              <DncButton businessId={business.id} businessName={business.business_name} />
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>기본정보</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1 text-sm">
            <InfoRow label="주소" value={business.address_raw} />
            <InfoRow
              label="지역"
              value={[business.province, business.city, business.district].filter(Boolean).join(" ") || "-"}
            />
            <InfoRow label="전화" value={business.phone_raw ?? "-"} />
            <InfoRow
              label="개업일"
              value={
                business.opened_at
                  ? `${business.opened_at} (${openedAtBasisLabel(business)})`
                  : "-"
              }
            />
            <InfoRow label="사업자번호" value={business.business_no ?? "-"} />
            <InfoRow label="담당자" value={membersById.get(business.assigned_to ?? "") ?? "미배정"} />
            <InfoRow label="좌표변환" value={GEOCODE_STATUS_LABEL[business.geocode_status]} />
            {isAdmin && (
              <div className="pt-1">
                <GeocodeButton businessId={business.id} />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>추천근거</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {reasons.length > 0 ? (
              <ul className="grid gap-1 text-sm">
                {reasons.map((reason, i) => (
                  <li key={i}>· {reason.label}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">추천 근거가 없습니다(제외 대상이거나 미채점).</p>
            )}
            {isAdmin && (
              <ManualOverrideForm
                businessId={business.id}
                isOverridden={business.manual_override}
                overrideReason={business.override_reason}
              />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>상태 변경</CardTitle>
        </CardHeader>
        <CardContent>
          <StatusChangeForm
            businessId={business.id}
            currentStatus={business.lead_status}
            version={business.version}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>방문약속</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {appointmentRows && appointmentRows.length > 0 && (
            <ul className="grid gap-2 text-sm">
              {appointmentRows.map((appt) => (
                <li key={appt.id} className="flex items-center justify-between rounded-lg border p-2">
                  <span>
                    {formatDateTime(appt.starts_at)} · {appt.profiles?.display_name ?? "미배정"}
                  </span>
                  <Badge variant="outline">{appt.status}</Badge>
                </li>
              ))}
            </ul>
          )}
          <AppointmentForm
            businessId={business.id}
            members={members}
            defaultAssigneeId={currentUser.userId}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>활동이력</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <MemoForm businessId={business.id} />
          <ActivityTimeline activities={activities} />
        </CardContent>
      </Card>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  )
}
