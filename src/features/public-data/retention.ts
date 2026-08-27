/**
 * 원본 payload 보존기간 정리.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §7.5
 *
 * "원본 payload 보존기간은 기본 180일로 제한한다."
 *
 * checksum 중복제거 덕분에 내용이 안 바뀌면 행이 늘지 않아 평소 증가폭은 작지만,
 * 소스가 필드를 대량 갱신하면 한 번에 크게 늘 수 있다. 상한을 두는 이유다.
 *
 * 영업 활동 이력(activities)은 별도 보존정책을 따르므로 여기서 건드리지 않는다(§7.5).
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import type { Database } from "@/types/supabase"

export const RAW_EVENT_RETENTION_DAYS = 180

export async function purgeExpiredRawEvents(
  supabase: SupabaseClient<Database>,
  options: { retentionDays?: number; now?: Date } = {},
): Promise<{ deletedCount: number }> {
  const retentionDays = options.retentionDays ?? RAW_EVENT_RETENTION_DAYS
  const now = options.now ?? new Date()
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000).toISOString()

  const { data, error } = await supabase
    .from("raw_business_events")
    .delete()
    .lt("collected_at", cutoff)
    .select("id")

  if (error) throw error

  return { deletedCount: data?.length ?? 0 }
}
