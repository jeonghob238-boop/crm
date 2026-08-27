/**
 * 공공데이터포털 인증키 해석.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §5.3
 *
 * 이 모듈은 서버에서만 import 되어야 한다. 키는 반환값 밖으로 나가지 않으며,
 * 진단·로그용으로는 `describeServiceKey()`가 주는 boolean만 쓴다.
 * `configured` 외에 길이·앞뒤 몇 글자 같은 부분정보도 노출하지 않는다(§5.1).
 */

export type ServiceKeyMode = "DECODED" | "ENCODED"

/**
 * `process.env`를 그대로 받되 테스트에서 두 변수만 담은 객체도 넘길 수 있게 한다.
 * `NodeJS.ProcessEnv`를 요구하면 호출부마다 캐스팅이 생기고, 캐스팅은 오타를 숨긴다.
 */
export type ServiceKeyEnv = Record<string, string | undefined>

export type ResolvedServiceKey = {
  key: string
  /**
   * DECODED: 원문 키. `URLSearchParams`가 1회 인코딩한다.
   * ENCODED: 이미 URL 인코딩된 키. 다시 인코딩하면 이중 인코딩이 되어 인증에 실패하므로
   *          쿼리스트링에 직접 이어붙인다.
   */
  mode: ServiceKeyMode
}

export class ServiceKeyMissingError extends Error {
  constructor() {
    super(
      "공공데이터 인증키가 설정되지 않았습니다. " +
        "PUBLIC_DATA_SERVICE_KEY_DECODED 또는 PUBLIC_DATA_SERVICE_KEY_ENCODED를 서버 환경변수로 설정하세요.",
    )
    this.name = "ServiceKeyMissingError"
  }
}

/**
 * DECODED를 우선한다. §5.3: "기본 구현은 PUBLIC_DATA_SERVICE_KEY_DECODED와
 * URLSearchParams를 사용해 한 번만 인코딩한다."
 *
 * 현재 프로젝트 키는 순수 영숫자 64자라 decoded와 encoded 표현이 동일하지만,
 * 키가 교체되어 `%2B` 같은 문자가 들어와도 동작하도록 두 경로를 모두 유지한다.
 */
export function resolveServiceKey(env: ServiceKeyEnv = process.env): ResolvedServiceKey {
  const decoded = env.PUBLIC_DATA_SERVICE_KEY_DECODED?.trim()
  if (decoded) return { key: decoded, mode: "DECODED" }

  const encoded = env.PUBLIC_DATA_SERVICE_KEY_ENCODED?.trim()
  if (encoded) return { key: encoded, mode: "ENCODED" }

  throw new ServiceKeyMissingError()
}

/** 진단 엔드포인트·로그에 쓸 수 있는 유일한 형태. 값 자체는 절대 포함하지 않는다. */
export function describeServiceKey(env: ServiceKeyEnv = process.env): {
  configured: boolean
  mode: ServiceKeyMode | null
} {
  try {
    const { mode } = resolveServiceKey(env)
    return { configured: true, mode }
  } catch {
    return { configured: false, mode: null }
  }
}
