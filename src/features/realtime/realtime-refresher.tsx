"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

import { createClient } from "@/lib/supabase/client"

/**
 * PRODUCT_SPEC.md 15: PC의 방문일정·업체상태 변경이 모바일에 3초 안에 반영되게 한다.
 * 화면을 다시 그리는 대신 router.refresh()로 서버 컴포넌트 데이터만 조용히 다시 가져온다.
 *
 * subscribe() 호출은 다음 tick으로 미룬다. React 18 StrictMode의 개발모드
 * mount→cleanup→remount 이중실행 시, 첫 mount가 채널을 즉시 join하고 cleanup이 바로
 * leave를 보내면 realtime-js/서버가 동일 필터의 두 번째(진짜) join을 첫 join과 같은
 * 구독으로 취급해버려 subscribe 콜백은 SUBSCRIBED를 보고하면서도 실제로는
 * postgres_changes 이벤트를 받지 못하는 경우가 있었다. join 자체를 setTimeout(0)으로
 * 미루면 StrictMode의 동기적인 cleanup이 실제 서버 요청이 나가기 전에 취소하므로
 * "가짜" 첫 mount는 아예 서버에 도달하지 않는다.
 */
export function RealtimeRefresher({
  workspaceId,
  tables,
}: {
  workspaceId: string
  tables: ("businesses" | "activities" | "appointments")[]
}) {
  const router = useRouter()

  useEffect(() => {
    const supabase = createClient()
    const topic = `workspace-${workspaceId}-${tables.join("-")}`
    const channel = supabase.channel(topic)

    for (const table of tables) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `workspace_id=eq.${workspaceId}` },
        () => {
          router.refresh()
        }
      )
    }

    const joinTimer = setTimeout(() => {
      channel.subscribe()
    }, 0)

    return () => {
      clearTimeout(joinTimer)
      void supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId])

  return null
}
