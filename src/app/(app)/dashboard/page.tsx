import Link from "next/link"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requireCurrentUser } from "@/features/auth/session"
import {
  DEFAULT_NEW_WINDOW_DAYS,
  newWindowFilter,
  newWindowLabel,
  newWindowSince,
} from "@/features/businesses/new-window"
import { createClient } from "@/lib/supabase/server"

function todayRange() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date()
  end.setHours(23, 59, 59, 999)
  return { start: start.toISOString(), end: end.toISOString() }
}

function tomorrowRange() {
  const start = new Date(Date.now() + 86400000)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setHours(23, 59, 59, 999)
  return { start: start.toISOString(), end: end.toISOString() }
}

const REGION_FILTER = "province.in.(인천),and(province.eq.경기,city.eq.부천시)"

export default async function DashboardPage() {
  const currentUser = await requireCurrentUser()
  const supabase = await createClient()
  const workspaceId = currentUser.workspace.workspaceId
  const today = todayRange()
  const tomorrow = tomorrowRange()

  /**
   * 등록일 기준 신규 구간(§8.3 기본 90일).
   *
   * 이 조건이 없으면 적재된 10만 건이 그대로 집계되어 `오늘 콜 예정 102,432건`처럼
   * 화면의 숫자가 의미를 잃는다. 지역 필터만으로는 부족하다.
   */
  const since = newWindowSince(DEFAULT_NEW_WINDOW_DAYS)
  const newWindow = newWindowFilter(since)

  const businessesBase = () =>
    supabase.from("businesses").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).is("deleted_at", null)

  const [
    { count: recommendedCount },
    { count: gradeACount },
    { count: interestedCount },
    { count: quoteSentCount },
    { count: wonCount },
    { count: todayCallCount },
    { count: todayVisitCount },
    { count: tomorrowVisitCount },
    { data: lastImport },
    { data: recentActivities },
  ] = await Promise.all([
    businessesBase().neq("grade", "EXCLUDED").or(REGION_FILTER).or(newWindow),
    businessesBase().eq("grade", "A").or(REGION_FILTER).or(newWindow),
    businessesBase().eq("lead_status", "INTERESTED"),
    businessesBase().eq("lead_status", "QUOTE_SENT"),
    businessesBase().eq("lead_status", "WON"),
    businessesBase()
      .eq("do_not_call", false)
      .in("lead_status", ["NEW", "CALL_QUEUED", "CALLING", "HOLD"])
      .not("phone_normalized", "is", null)
      .or(REGION_FILTER)
      .or(newWindow),
    supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .gte("starts_at", today.start)
      .lte("starts_at", today.end),
    supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .gte("starts_at", tomorrow.start)
      .lte("starts_at", tomorrow.end),
    supabase
      .from("import_runs")
      .select("file_name, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("activities")
      .select("id, title, content, occurred_at, businesses(business_name), profiles(display_name)")
      .eq("workspace_id", workspaceId)
      .eq("is_deleted", false)
      .order("occurred_at", { ascending: false })
      .limit(8),
  ])

  return (
    <div className="grid gap-6 p-4 md:p-6">
      {/* §11.1.3: 현재 범위를 항상 표시한다. 숫자만 보여주면 무엇을 센 것인지 알 수 없다. */}
      <div className="text-sm text-muted-foreground">
        선택지역: 부천·인천 주무대 · {newWindowLabel(DEFAULT_NEW_WINDOW_DAYS)} ·{" "}
        {lastImport
          ? `최근 업로드: ${lastImport.file_name} (${new Date(lastImport.created_at).toLocaleDateString("ko-KR")})`
          : "아직 업로드한 QDB 파일이 없습니다"}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="추천후보" value={recommendedCount ?? 0} href="/businesses?view=recommended" />
        <Stat label="A등급" value={gradeACount ?? 0} href="/businesses?view=recommended&grade=A" />
        {/* 지역·등급이 아니라 "콜 대기열"이 무엇인지가 이름에 드러나야 한다. */}
        <Stat label="콜 대기열" value={todayCallCount ?? 0} href="/calls" />
        <Stat label="오늘 방문" value={todayVisitCount ?? 0} href="/appointments?range=today" />
        <Stat label="내일 방문" value={tomorrowVisitCount ?? 0} href="/appointments?range=tomorrow" />
        <Stat label="관심업체" value={interestedCount ?? 0} href="/businesses?status=INTERESTED" />
        <Stat label="견적발송" value={quoteSentCount ?? 0} href="/businesses?status=QUOTE_SENT" />
        <Stat label="계약완료" value={wonCount ?? 0} href="/businesses?status=WON" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>최근 활동</CardTitle>
        </CardHeader>
        <CardContent>
          {recentActivities && recentActivities.length > 0 ? (
            <ul className="grid gap-2 text-sm">
              {recentActivities.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2">
                  <span>
                    <span className="text-muted-foreground">{a.profiles?.display_name}</span>
                    {" · "}
                    {a.businesses?.business_name} — {a.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(a.occurred_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">아직 활동이 없습니다.</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function Stat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link href={href} className="rounded-lg border p-4 transition-colors hover:bg-muted">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-2xl font-semibold">{value.toLocaleString()}</div>
    </Link>
  )
}
