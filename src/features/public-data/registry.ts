/**
 * 커넥터 레지스트리.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §6.1, §22 Phase 2
 *
 * LOCALDATA·시도교육청 커넥터는 인증키가 확보되면 여기에 등록만 하면 된다.
 * 파이프라인은 `PublicDataConnector` 인터페이스만 알기 때문에 다른 코드는 바뀌지 않는다.
 */

import { createHiraHospitalConnector, createHiraPharmacyConnector } from "./connectors/hira"
import type { PublicDataConnector } from "./types"

export const PUBLIC_DATA_CONNECTORS: readonly PublicDataConnector[] = [
  createHiraHospitalConnector(),
  createHiraPharmacyConnector(),
]

export function getConnector(code: string): PublicDataConnector | null {
  return PUBLIC_DATA_CONNECTORS.find((connector) => connector.code === code) ?? null
}

/**
 * 아직 커넥터가 없는 소스. `data_sources`에는 행이 있지만 수집을 돌릴 수 없다.
 * V2 §6.3이 요구하는 정직한 커버리지 표시의 근거가 된다.
 */
export const UNIMPLEMENTED_SOURCE_CODES = ["LOCALDATA", "NTS_VALIDATE"] as const
