/**
 * 원본 payload checksum.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §7.2, §16.5
 *
 * `raw_business_events`의 unique 키 `(data_source_id, source_record_id, payload_checksum)`에 쓰인다.
 * §7.1대로 최근 7일치를 매일 재조회해도 내용이 그대로면 행이 늘지 않는다.
 */

import { createHash } from "node:crypto"

/**
 * 키 순서와 무관하게 같은 내용이면 같은 checksum이 나오도록 정렬 직렬화한다.
 * JSON.stringify의 기본 동작은 키 삽입 순서를 따르므로, 소스가 필드 순서를 바꾸면
 * 내용이 같은데도 새 행이 생겨버린다.
 */
export function checksumOf(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex")
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null"
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)

  return `{${entries.join(",")}}`
}
