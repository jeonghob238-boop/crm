import type { SupabaseClient } from "@supabase/supabase-js"

import { geocodeAddress } from "./geocode-provider"
import { createServiceRoleClient } from "@/lib/supabase/server"
import type { Database } from "@/types/supabase"

export interface GeocodeOutcome {
  status: "SUCCESS" | "FAILED"
  latitude: number | null
  longitude: number | null
}

/**
 * PRODUCT_SPEC.md 12.1: 업체 주소를 좌표로 변환해 businesses에 저장한다.
 * 성공 결과만 geocode_cache에 재사용한다 — 실패를 캐시하면 나중에 실제 지오코딩 키를 설정해도
 * "재변환"(PRODUCT_SPEC.md 7.3)이 영원히 막히므로, 실패는 매번 다시 시도할 수 있게 둔다.
 * businesses 갱신은 호출부가 넘긴 RLS 적용 클라이언트로 하고, geocode_cache만 서비스 롤로 다룬다
 * (이 캐시 테이블은 authenticated에 아무 권한도 주지 않았다 — 20260826080000_geocode_cache.sql).
 */
export async function geocodeBusiness(params: {
  supabase: SupabaseClient<Database>
  businessId: string
  addressNormalized: string
}): Promise<GeocodeOutcome> {
  const { supabase, businessId, addressNormalized } = params
  const cacheKey = addressNormalized.trim()

  if (!cacheKey) {
    const outcome: GeocodeOutcome = { status: "FAILED", latitude: null, longitude: null }
    await applyResult(supabase, businessId, outcome)
    return outcome
  }

  const serviceRole = createServiceRoleClient()

  const { data: cached } = await serviceRole
    .from("geocode_cache")
    .select("latitude, longitude")
    .eq("address_normalized", cacheKey)
    .eq("status", "SUCCESS")
    .maybeSingle()

  if (cached?.latitude != null && cached.longitude != null) {
    const outcome: GeocodeOutcome = {
      status: "SUCCESS",
      latitude: cached.latitude,
      longitude: cached.longitude,
    }
    await applyResult(supabase, businessId, outcome)
    return outcome
  }

  const result = await geocodeAddress(cacheKey)
  const outcome: GeocodeOutcome = result
    ? { status: "SUCCESS", latitude: result.latitude, longitude: result.longitude }
    : { status: "FAILED", latitude: null, longitude: null }

  await serviceRole.from("geocode_cache").upsert(
    {
      address_normalized: cacheKey,
      latitude: outcome.latitude,
      longitude: outcome.longitude,
      status: outcome.status,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "address_normalized" }
  )

  await applyResult(supabase, businessId, outcome)
  return outcome
}

async function applyResult(
  supabase: SupabaseClient<Database>,
  businessId: string,
  outcome: GeocodeOutcome
) {
  await supabase
    .from("businesses")
    .update({
      latitude: outcome.latitude,
      longitude: outcome.longitude,
      geocode_status: outcome.status,
      geocoded_at: new Date().toISOString(),
    })
    .eq("id", businessId)
}
