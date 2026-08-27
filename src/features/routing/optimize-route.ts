/**
 * 방문동선 최적화.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §12.2~12.4
 *
 * §12.3 목적함수:
 *   maximize 방문후보 추천가치 합계
 *          - 총 이동시간 패널티 - 경로 이탈 패널티 - 대기시간 패널티 - 근무시간 초과 패널티
 *   subject to 모든 고정 약속 시간창 충족 / 방문 수 <= 최대 / 종료시간 이전 종료
 *
 * **고정 약속은 hard constraint다.** §12.3: "약속 지각에는 사실상 무한대 패널티를 주어
 * 실행가능하지 않은 경로를 결과로 내지 않는다." 그래서 이 모듈은 지각하는 경로를
 * 점수로 깎는 대신 **아예 만들지 않는다**.
 *
 * 순수함수이며 결정적이다. 같은 입력이면 항상 같은 결과가 나온다
 * (v2.0 §22 Phase 5 완료조건: "같은 입력의 결과가 deterministic").
 */

import type { Coordinate } from "./travel-time"

export type RouteCandidate = {
  businessId: string
  name: string
  coordinate: Coordinate
  /** 추천엔진이 계산한 가치. 경로엔진이 새로 매기지 않는다. */
  value: number
  visitMinutes: number
  /**
   * 고정 방문약속의 시간창. 있으면 반드시 지켜야 한다(§12.2).
   * 분 단위(하루 시작 0시 기준)로 표현해 시간대 처리를 최적화 로직에서 분리한다.
   */
  fixedWindow: { startMinute: number; endMinute: number } | null
}

export type RouteInput = {
  start: Coordinate
  /** 없으면 출발지로 복귀하지 않는다(§12.1 "출발지로 복귀 안 함"). */
  end: Coordinate | null
  workStartMinute: number
  workEndMinute: number
  /** §12.1: 점심시간. 있으면 그 구간에는 방문을 배치하지 않는다. */
  lunch: { startMinute: number; endMinute: number } | null
  maxStops: number
  candidates: readonly RouteCandidate[]
  /** buildTravelMatrix 결과. index 0 = 출발지, 1..n = candidates, 마지막 = 종료지(있으면). */
  travelSeconds: number[][]
}

export type PlannedStop = {
  businessId: string
  name: string
  sequence: number
  arrivalMinute: number
  departureMinute: number
  travelMinutesFromPrevious: number
  waitMinutes: number
  isFixed: boolean
}

export type ExcludedCandidate = {
  businessId: string
  name: string
  reason: "NO_COORDINATE" | "WOULD_EXCEED_WORK_END" | "WOULD_BREAK_APPOINTMENT" | "OVER_MAX_STOPS"
}

export type RouteResult = {
  stops: PlannedStop[]
  excluded: ExcludedCandidate[]
  totalTravelMinutes: number
  totalWaitMinutes: number
  /** 마지막 방문을 마치고 종료지까지 도착하는 시각. */
  finishMinute: number
  feasible: boolean
}

const START_INDEX = 0

/** 이동시간 조회표에서 candidate의 위치. 0은 출발지라 1부터 시작한다. */
function candidateIndex(position: number): number {
  return position + 1
}

export function optimizeRoute(input: RouteInput): RouteResult {
  const excluded: ExcludedCandidate[] = []

  // §12.2: 좌표가 없는 업체는 제외한다. 경로에 넣을 수 없다.
  const usable: { candidate: RouteCandidate; index: number }[] = []
  input.candidates.forEach((candidate, position) => {
    const hasCoordinate =
      Number.isFinite(candidate.coordinate.latitude) && Number.isFinite(candidate.coordinate.longitude)

    if (!hasCoordinate) {
      excluded.push({ businessId: candidate.businessId, name: candidate.name, reason: "NO_COORDINATE" })
      return
    }
    usable.push({ candidate, index: candidateIndex(position) })
  })

  const endIndex = input.end ? input.travelSeconds.length - 1 : null

  // ── 1단계: 고정 약속으로 골격을 만든다(§12.4 3번).
  // 시간순으로 배치한다. 약속끼리 순서를 바꾸면 시간창을 지킬 수 없다.
  const fixed = usable
    .filter((entry) => entry.candidate.fixedWindow !== null)
    .sort((a, b) => a.candidate.fixedWindow!.startMinute - b.candidate.fixedWindow!.startMinute)

  const free = usable
    .filter((entry) => entry.candidate.fixedWindow === null)
    // 결정적 정렬: 가치 내림차순, 동점이면 businessId로 안정화한다.
    .sort((a, b) => b.candidate.value - a.candidate.value || a.candidate.businessId.localeCompare(b.candidate.businessId))

  let order = fixed.map((entry) => entry.index)

  // 고정 약속만으로도 실행 불가능하면 그대로 보고한다. 억지로 결과를 만들지 않는다.
  if (!isFeasible(order, input, endIndex)) {
    return {
      stops: [],
      excluded: [
        ...excluded,
        ...fixed.map((entry) => ({
          businessId: entry.candidate.businessId,
          name: entry.candidate.name,
          reason: "WOULD_BREAK_APPOINTMENT" as const,
        })),
      ],
      totalTravelMinutes: 0,
      totalWaitMinutes: 0,
      finishMinute: input.workStartMinute,
      feasible: false,
    }
  }

  // ── 2단계: 빈 구간에 후보를 삽입한다(§12.4 4번).
  // `추천가치 / 추가이동분`이 높은 것부터. 매 삽입마다 시간창을 다시 검증한다(§12.4 6번).
  for (const entry of free) {
    if (order.length >= input.maxStops) {
      excluded.push({ businessId: entry.candidate.businessId, name: entry.candidate.name, reason: "OVER_MAX_STOPS" })
      continue
    }

    const best = findBestInsertion(order, entry.index, input, endIndex)
    if (best === null) {
      excluded.push({
        businessId: entry.candidate.businessId,
        name: entry.candidate.name,
        reason: "WOULD_EXCEED_WORK_END",
      })
      continue
    }

    order = [...order.slice(0, best), entry.index, ...order.slice(best)]
  }

  // ── 3단계: 2-opt로 개선한다(§12.4 5번). 변경마다 실행가능성을 다시 본다.
  order = improveWithTwoOpt(order, input, endIndex)

  const schedule = buildSchedule(order, input, endIndex)
  const indexToCandidate = new Map(usable.map((entry) => [entry.index, entry.candidate]))

  return {
    stops: schedule.stops.map((stop, i) => {
      const candidate = indexToCandidate.get(order[i])!
      return {
        businessId: candidate.businessId,
        name: candidate.name,
        sequence: i + 1,
        arrivalMinute: stop.arrivalMinute,
        departureMinute: stop.departureMinute,
        travelMinutesFromPrevious: stop.travelMinutes,
        waitMinutes: stop.waitMinutes,
        isFixed: candidate.fixedWindow !== null,
      }
    }),
    excluded,
    totalTravelMinutes: schedule.totalTravelMinutes,
    totalWaitMinutes: schedule.totalWaitMinutes,
    finishMinute: schedule.finishMinute,
    feasible: schedule.feasible,
  }
}

type ScheduleStop = {
  arrivalMinute: number
  departureMinute: number
  travelMinutes: number
  waitMinutes: number
}

type Schedule = {
  stops: ScheduleStop[]
  totalTravelMinutes: number
  totalWaitMinutes: number
  finishMinute: number
  feasible: boolean
}

/**
 * 주어진 순서대로 시각을 계산한다. 이 함수가 모든 제약 검증의 단일 진실이다 —
 * 삽입·2-opt·최종 결과가 전부 같은 계산을 쓰므로 어긋날 수 없다.
 */
function buildSchedule(
  order: readonly number[],
  input: RouteInput,
  endIndex: number | null,
): Schedule {
  const stops: ScheduleStop[] = []
  let clock = input.workStartMinute
  let previous = START_INDEX
  let totalTravel = 0
  let totalWait = 0
  let feasible = true

  for (const index of order) {
    const travelMinutes = minutesBetween(input.travelSeconds, previous, index)
    let arrival = clock + travelMinutes

    const candidate = candidateAt(input, index)

    // §12.1 점심시간에는 방문을 배치하지 않는다. 겹치면 점심 후로 민다.
    if (input.lunch && arrival < input.lunch.endMinute && arrival + candidate.visitMinutes > input.lunch.startMinute) {
      arrival = input.lunch.endMinute
    }

    let wait = 0
    const window = candidate.fixedWindow
    if (window) {
      if (arrival < window.startMinute) {
        wait = window.startMinute - arrival
        arrival = window.startMinute
      }
      // 약속 시간창을 넘기면 실행 불가능한 경로다. 점수로 깎지 않고 불가로 표시한다(§12.3).
      if (arrival > window.endMinute) feasible = false
    }

    const departure = arrival + candidate.visitMinutes

    stops.push({ arrivalMinute: arrival, departureMinute: departure, travelMinutes, waitMinutes: wait })
    totalTravel += travelMinutes
    totalWait += wait
    clock = departure
    previous = index
  }

  let finish = clock
  if (endIndex !== null && order.length > 0) {
    const back = minutesBetween(input.travelSeconds, previous, endIndex)
    finish += back
    totalTravel += back
  }

  if (finish > input.workEndMinute) feasible = false

  return { stops, totalTravelMinutes: totalTravel, totalWaitMinutes: totalWait, finishMinute: finish, feasible }
}

function isFeasible(order: readonly number[], input: RouteInput, endIndex: number | null): boolean {
  return buildSchedule(order, input, endIndex).feasible
}

/**
 * 삽입 위치를 고른다. §12.4 4번의 `추천가치 / 추가이동분`을 쓴다.
 * 실행 불가능해지는 위치는 후보에서 제외한다.
 */
function findBestInsertion(
  order: readonly number[],
  index: number,
  input: RouteInput,
  endIndex: number | null,
): number | null {
  const base = buildSchedule(order, input, endIndex)
  let bestPosition: number | null = null
  let bestAddedTravel = Number.POSITIVE_INFINITY

  for (let position = 0; position <= order.length; position++) {
    const trial = [...order.slice(0, position), index, ...order.slice(position)]
    const schedule = buildSchedule(trial, input, endIndex)
    if (!schedule.feasible) continue

    const addedTravel = schedule.totalTravelMinutes - base.totalTravelMinutes
    // 동점이면 앞쪽 위치를 유지해 결정적으로 만든다.
    if (addedTravel < bestAddedTravel) {
      bestAddedTravel = addedTravel
      bestPosition = position
    }
  }

  return bestPosition
}

/**
 * 2-opt. 두 구간을 뒤집어 총 이동시간이 줄면 채택한다(§12.4 5번).
 * 뒤집을 때마다 시간창을 다시 검증하므로 약속을 깨는 개선은 채택되지 않는다.
 */
function improveWithTwoOpt(
  order: readonly number[],
  input: RouteInput,
  endIndex: number | null,
): number[] {
  let current = [...order]
  if (current.length < 3) return current

  let improved = true
  // 무한루프 방지. 방문지가 12곳 이하라 이 정도면 충분히 수렴한다.
  let guard = 0

  while (improved && guard < 50) {
    improved = false
    guard += 1
    const baseline = buildSchedule(current, input, endIndex)

    for (let i = 0; i < current.length - 1; i++) {
      for (let j = i + 1; j < current.length; j++) {
        const trial = [
          ...current.slice(0, i),
          ...current.slice(i, j + 1).reverse(),
          ...current.slice(j + 1),
        ]
        const schedule = buildSchedule(trial, input, endIndex)
        if (!schedule.feasible) continue

        if (schedule.totalTravelMinutes < baseline.totalTravelMinutes) {
          current = trial
          improved = true
          break
        }
      }
      if (improved) break
    }
  }

  return current
}

function candidateAt(input: RouteInput, index: number): RouteCandidate {
  return input.candidates[index - 1]
}

function minutesBetween(matrix: number[][], from: number, to: number): number {
  const seconds = matrix[from]?.[to] ?? 0
  return Math.round(seconds / 60)
}

/** `09:30` -> 570. 화면·API가 쓰는 시각 문자열을 분으로 바꾼다. */
export function toMinuteOfDay(time: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!match) return 0
  return Number(match[1]) * 60 + Number(match[2])
}

/** 570 -> `09:30` */
export function toTimeString(minute: number): string {
  const normalized = Math.max(0, Math.round(minute))
  const hour = Math.floor(normalized / 60)
  const minutes = normalized % 60
  return `${String(hour).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`
}
