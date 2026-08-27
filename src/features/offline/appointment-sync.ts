import type { ActionResult } from "@/features/appointments/actions"
import { updateAppointment } from "@/features/appointments/actions"
import { enqueueMutation } from "@/lib/offline/mutation-queue"
import type { QueuedMutation } from "@/lib/offline/db"

export const OFFLINE_QUEUE_CHANGED_EVENT = "elbe-offline-queue-changed"

function notifyQueueChanged() {
  window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_CHANGED_EVENT))
}

/**
 * PRODUCT_SPEC.md 2.2·15.3: 네트워크가 끊기면 방문완료·메모 등 변경사항을 IndexedDB
 * 대기열에 보관하고 재연결 시 서버로 전송한다. `navigator.onLine`으로 먼저 판단해서 큐로
 * 보낼지 결정한다 — next.config.ts의 experimental.useOffline은 탭이 열려있는 동안의
 * Server Action 자동 재시도를 담당하고, 이 큐는 앱을 껐다 켜도 남아있는 진짜 오프라인
 * 대기열을 담당한다(21.4 시나리오 3: "오프라인 메모가 재연결 후 한 번만 저장").
 */
export async function submitAppointmentUpdate(
  payload: QueuedMutation["payload"]
): Promise<ActionResult & { queued?: boolean }> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const mutation: QueuedMutation = {
      mutationId: crypto.randomUUID(),
      entityType: "appointment",
      entityId: payload.appointmentId,
      action: "updateAppointment",
      payload,
      createdAt: new Date().toISOString(),
    }
    await enqueueMutation(mutation)
    notifyQueueChanged()
    return { ok: true, message: "동기화 대기 중입니다. 연결되면 자동으로 저장됩니다.", queued: true }
  }

  return updateAppointment(payload)
}
