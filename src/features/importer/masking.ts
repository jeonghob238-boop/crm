/**
 * CLAUDE.md: 각 필드에 `*` 문자가 2개 이상 포함되면 해당 필드를 마스킹된 것으로 표시한다.
 * (전화 "063-***-7533", 상호 "남원연****과의원", 주소 "남문로 *** ***********" 등)
 */
export function isMaskedValue(value: string | null | undefined): boolean {
  if (!value) return false
  const count = value.match(/\*/g)?.length ?? 0
  return count >= 2
}
