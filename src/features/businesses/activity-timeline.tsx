import { LEAD_STATUS_LABEL, type ActivityType, type LeadStatus } from "@/types/domain"

const ACTIVITY_LABEL: Record<ActivityType, string> = {
  IMPORT: "업로드",
  CALL_ATTEMPT: "통화 시도",
  CALL_CONNECTED: "통화 연결",
  SMS: "문자",
  KAKAO_MESSAGE: "카카오톡",
  VISIT: "방문",
  QUOTE: "견적",
  STATUS_CHANGE: "상태 변경",
  MEMO: "메모",
  DO_NOT_CALL: "수신거부",
}

export interface ActivityItem {
  id: string
  activityType: ActivityType
  title: string
  content: string | null
  fromStatus: LeadStatus | null
  toStatus: LeadStatus | null
  actorName: string
  occurredAt: string
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })
}

export function ActivityTimeline({ activities }: { activities: ActivityItem[] }) {
  if (activities.length === 0) {
    return <p className="text-sm text-muted-foreground">아직 활동이 없습니다.</p>
  }

  return (
    <ol className="grid gap-3">
      {activities.map((activity) => (
        <li key={activity.id} className="grid gap-1 border-l-2 border-border pl-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {ACTIVITY_LABEL[activity.activityType]} · {activity.actorName}
            </span>
            <span>{formatDateTime(activity.occurredAt)}</span>
          </div>
          <p className="text-sm font-medium">{activity.title}</p>
          {activity.fromStatus && activity.toStatus && (
            <p className="text-xs text-muted-foreground">
              {LEAD_STATUS_LABEL[activity.fromStatus]} → {LEAD_STATUS_LABEL[activity.toStatus]}
            </p>
          )}
          {activity.content && <p className="text-sm whitespace-pre-wrap">{activity.content}</p>}
        </li>
      ))}
    </ol>
  )
}
