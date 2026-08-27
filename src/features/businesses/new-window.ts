/**
 * 신규 업체 조회 기간(등록일 기준).
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §8.3, §11.1.3
 *
 * 왜 필요한가: 대시보드와 오늘 화면의 집계에 날짜 조건이 없어서 적재된 10만 건이
 * 그대로 세어졌다. `오늘 콜예정 102,432건`처럼 "오늘"이라는 이름이 무의미해진다.
 *
 * §8.3: "기본 검색범위는 최근 90일이며 사용자가 180일까지 넓힐 수 있다."
 *
 * 어느 날짜를 쓰는가:
 *   `business_start_date`가 있으면 그것(§8.2가 고른 기준일)을 쓰고,
 *   없으면 `opened_at`으로 내려간다. QDB 업로드 업체는 후자만 가진다.
 *   두 컬럼을 하나로 합치지 않은 이유는 §8.1이 날짜의 출처를 구분하라고 요구하기 때문이다.
 */

/** §8.3 기본 검색범위. */
export const DEFAULT_NEW_WINDOW_DAYS = 90

/** §8.3이 허용하는 최대 확장 범위. */
export const MAX_NEW_WINDOW_DAYS = 180

/** 기준일 하한을 `YYYY-MM-DD`로 만든다. */
export function newWindowSince(days: number = DEFAULT_NEW_WINDOW_DAYS, now: Date = new Date()): string {
  const clamped = Math.max(1, Math.min(MAX_NEW_WINDOW_DAYS, days))
  return new Date(now.getTime() - clamped * 86_400_000).toISOString().slice(0, 10)
}

/**
 * PostgREST `.or()` 필터 문자열.
 *
 * `business_start_date`가 null인 행은 그 조건만으로는 걸러지지 않으므로
 * `opened_at` 대체 경로를 명시적으로 붙인다. 이걸 빼면 QDB 업체가 통째로 사라진다.
 */
export function newWindowFilter(since: string): string {
  return `business_start_date.gte.${since},and(business_start_date.is.null,opened_at.gte.${since})`
}

/** 화면에 범위를 표시할 때 쓰는 문구. §11.1.3이 현재 범위를 항상 보여주라고 요구한다. */
export function newWindowLabel(days: number = DEFAULT_NEW_WINDOW_DAYS): string {
  return `최근 ${days}일 등록`
}
