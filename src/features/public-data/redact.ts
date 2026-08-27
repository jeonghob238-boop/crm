/**
 * 인증키 유출 방지.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §5.1
 *
 * "서버 오류 응답에 요청 URL 전체를 남기지 않는다. 쿼리의 serviceKey를 제거한다."
 *
 * 공공데이터포털 응답 본문은 인증 실패 시 요청한 키를 그대로 되돌려주는 경우가 있어
 * 응답 텍스트도 그대로 로그·DB에 넣으면 안 된다.
 */

const REDACTED = "[REDACTED]"

/**
 * 쿼리스트링에서 인증키 파라미터의 값을 지운다.
 * 공공데이터포털은 `serviceKey`와 `ServiceKey`를 혼용하므로 대소문자를 구분하지 않는다.
 *
 * URL 파서를 쓰지 않고 문자열 치환만 한다. 입력이 순수 URL이 아니라
 * "Error: fetch failed for http://..." 같은 오류 메시지인 경우가 많은데,
 * `new URL()`은 이런 문자열의 `Error:`를 스킴으로 인식해 통과시킨 뒤
 * 스킴을 소문자로 바꾸고 나머지를 재인코딩해 원문을 훼손한다.
 * 치환 방식은 URL이든 자유 문장이든 키만 정확히 지우고 나머지는 그대로 둔다.
 */
export function redactUrl(rawUrl: string): string {
  return rawUrl.replace(/([?&](?:service_?key|api_?key)=)[^&#\s]*/gi, `$1${REDACTED}`)
}

/**
 * 임의의 문자열(응답 본문, 오류 메시지, 스택)에서 실제 키 값을 지운다.
 * `redactUrl`이 파라미터 이름 기준이라면 이쪽은 값 기준이라, 응답 본문에 키가 그대로
 * 에코되는 경우까지 막는다.
 */
export function redactSecret(text: string, secret: string | undefined | null): string {
  let output = redactUrl(text)
  if (secret && secret.length >= 8) {
    output = output.split(secret).join(REDACTED)
    // 키가 URL 인코딩되어 실린 경우도 지운다.
    const encoded = encodeURIComponent(secret)
    if (encoded !== secret) output = output.split(encoded).join(REDACTED)
  }
  return output
}

/**
 * DB의 `source_sync_runs.error_summary_redacted`에 넣을 짧은 요약을 만든다.
 * 길이를 제한해 원본 payload가 통째로 보존되는 일을 막는다.
 */
export function toRedactedErrorSummary(
  error: unknown,
  secret: string | undefined | null,
  maxLength = 500,
): string {
  const base = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  const cleaned = redactSecret(base, secret).replace(/\s+/g, " ").trim()
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned
}
