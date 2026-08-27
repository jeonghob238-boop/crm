/**
 * '진짜 신규사업장' 판정.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §8
 *
 * 이 모듈이 V2의 핵심이다. §8 첫 문단이 못박아 둔 원칙:
 * "단순히 `오늘 API에서 처음 봄`으로 처리하면 안 된다."
 *
 * 그래서 `firstSeenAt`은 기준일 선택에 **절대** 관여하지 않는다.
 * 우리가 오늘 처음 수집했다는 사실은 업체가 오늘 생겼다는 뜻이 아니다.
 * 발견 신규(discovered)와 개업 신규(newly opened)를 끝까지 구분한다.
 *
 * 전부 순수함수다. DB·시계·네트워크에 의존하지 않는다(기준시각은 인자로 받는다).
 */

export type StartDateBasis = "OPENED_AT" | "PERMIT_DATE" | "UNKNOWN"
export type ConfidenceLevel = "HIGH" | "MEDIUM" | "LOW"
export type FreshnessTier = "S" | "A" | "B" | "C" | "OLD" | "UNKNOWN"

export type BusinessStartDate = {
  date: string | null
  basis: StartDateBasis
  confidence: ConfidenceLevel
}

/** §8.2가 정한 정확한 형태. 필드 이름과 값까지 명세를 따른다. */
export function chooseBusinessStartDate(
  record: { openedAt?: string | null; permitDate?: string | null },
  now: Date = new Date(),
): BusinessStartDate {
  if (isValidPastDate(record.openedAt, now)) {
    return { date: record.openedAt as string, basis: "OPENED_AT", confidence: "HIGH" }
  }

  if (isValidPastDate(record.permitDate, now)) {
    return { date: record.permitDate as string, basis: "PERMIT_DATE", confidence: "MEDIUM" }
  }

  return { date: null, basis: "UNKNOWN", confidence: "LOW" }
}

/**
 * §8.2: "미래 날짜, 비정상 날짜, 지나치게 오래된 변경일은 신규 기준으로 쓰지 않는다."
 *
 * 하한을 1900-01-01로 잡는다. 공공데이터에는 `19000101`, `00000000` 같은
 * 자리채움 값이 실제로 들어온다.
 */
export function isValidPastDate(value: string | null | undefined, now: Date = new Date()): boolean {
  if (!value) return false

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false

  const [, y, m, d] = match
  const year = Number(y)
  const month = Number(m)
  const day = Number(d)

  const parsed = new Date(Date.UTC(year, month - 1, day))
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return false
  }

  if (year < 1900) return false

  // 미래 날짜는 신규 기준으로 쓰지 않는다. 인허가 예정일이 섞여 들어오는 경우가 있다.
  return parsed.getTime() <= endOfUtcDay(now)
}

/** §8.3 신규 구간. 경과일 기준이며 경계값은 명세 그대로 포함관계를 지킨다. */
export function classifyFreshnessTier(
  startDate: string | null,
  now: Date = new Date(),
): FreshnessTier {
  if (!isValidPastDate(startDate, now)) return "UNKNOWN"

  const days = daysSince(startDate as string, now)
  if (days <= 14) return "S"
  if (days <= 30) return "A"
  if (days <= 90) return "B"
  if (days <= 180) return "C"
  return "OLD"
}

/** 기준일부터 오늘까지의 경과일. 같은 날이면 0이다. */
export function daysSince(startDate: string, now: Date = new Date()): number {
  const start = Date.parse(`${startDate}T00:00:00.000Z`)
  const today = startOfUtcDay(now)
  return Math.floor((today - start) / 86_400_000)
}

export type NewnessAssessment = BusinessStartDate & {
  freshnessTier: FreshnessTier
  /**
   * 기준일이 있고 §8.3의 신규 구간(S~C) 안에 든다.
   * `OLD`와 `UNKNOWN`은 신규가 아니다.
   */
  isNewlyOpened: boolean
  /**
   * §8.2: "`first_seen_at`만 있는 업체는 `발견 신규`로 따로 표시하고
   * `개업 신규`라고 부르지 않는다."
   * 기본 신규목록에 섞지 말고 분리해 보여줘야 하는 대상이다.
   */
  isDiscoveryOnly: boolean
}

export function assessNewness(
  record: { openedAt?: string | null; permitDate?: string | null },
  now: Date = new Date(),
): NewnessAssessment {
  const chosen = chooseBusinessStartDate(record, now)
  const freshnessTier = classifyFreshnessTier(chosen.date, now)

  return {
    ...chosen,
    freshnessTier,
    isNewlyOpened: freshnessTier !== "OLD" && freshnessTier !== "UNKNOWN",
    isDiscoveryOnly: chosen.basis === "UNKNOWN",
  }
}

/**
 * §8.2: "주소·상호·전화 변경은 새 업체가 아니라 갱신 이벤트다."
 *
 * 이미 알고 있는 업체를 다시 수집했을 때, 기준일이 그대로면 신규로 승격하지 않는다.
 * 이 함수가 없으면 소스가 전화번호 한 자리를 고친 날 2025년 개업 업체가
 * 오늘의 S급 신규로 목록 맨 위에 올라온다 — §8.5의 첫 번째 금지 사례다.
 */
export function isUpdateNotNewLead(
  existing: { businessStartDate: string | null },
  incoming: { openedAt?: string | null; permitDate?: string | null },
  now: Date = new Date(),
): boolean {
  if (!existing.businessStartDate) return false
  const incomingStart = chooseBusinessStartDate(incoming, now)
  return incomingStart.date === existing.businessStartDate
}

function startOfUtcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

function endOfUtcDay(date: Date): number {
  return startOfUtcDay(date) + 86_400_000 - 1
}
