/**
 * 좌표가 없는 업체의 주소를 좌표로 채운다.
 *
 * 왜 필요한가: §12 경로엔진과 §30.7 군집성 계산이 모두 좌표를 요구한다.
 * QDB 업로드 업체 10만 건에는 좌표가 없어 동선에 넣을 수 없다(HIRA 수집분만 좌표를 가진다).
 *
 * 왜 전량을 한 번에 돌리지 않는가: API 호출한도와 비용 때문이다.
 * 영업지역·등급으로 우선순위를 좁혀 실제로 방문할 업체부터 채운다.
 *
 * `geocode_cache`를 먼저 보고 같은 주소는 재호출하지 않는다(§12.5).
 *
 * 실행:
 *   npx tsx scripts/backfill-geocode.mts                 # 부천·인천 A/B등급 (기본)
 *   npx tsx scripts/backfill-geocode.mts --limit 2000
 *   npx tsx scripts/backfill-geocode.mts --all-grades
 */

import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

import { createClient } from "@supabase/supabase-js"

import { planGeocodeAttempts } from "../src/features/geocoding/simplify-address"
import { geocodeAddressViaNaver } from "../src/lib/naver/geocode"
import type { Database } from "../src/types/supabase"

function loadEnv(): void {
  const file = path.resolve(process.cwd(), ".env.local")
  if (!existsSync(file)) return

  for (const line of readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim()
    if (trimmed === "" || trimmed.startsWith("#")) continue
    const eq = trimmed.indexOf("=")
    if (eq === -1) continue
    const name = trimmed.slice(0, eq).trim()
    if (process.env[name] === undefined) process.env[name] = trimmed.slice(eq + 1).trim()
  }
}

/** 초당 호출을 제한한다. 한도를 무시한 연속요청은 §6.4가 금지한다. */
const REQUESTS_PER_SECOND = 8
const DELAY_MS = Math.ceil(1000 / REQUESTS_PER_SECOND)

async function main(): Promise<void> {
  loadEnv()

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Supabase 환경변수가 필요합니다.")

  const args = process.argv.slice(2)
  const limitArg = args.indexOf("--limit")
  const limit = limitArg >= 0 ? Number(args[limitArg + 1]) : 1000
  const allGrades = args.includes("--all-grades")

  const supabase = createClient<Database>(url, key)

  let query = supabase
    .from("businesses")
    .select("id, business_name, address_normalized, address_raw, grade, province, city")
    .is("latitude", null)
    .is("deleted_at", null)
    .neq("grade", "EXCLUDED")

  if (!allGrades) query = query.in("grade", ["A", "B"])

  /**
   * 기본은 영업지역(부천·인천)만. 실제로 방문할 곳부터 채운다.
   * `--nationwide`를 주면 전국으로 넓힌다 — 출장지역을 미리 준비할 때 쓴다.
   */
  if (!args.includes("--nationwide")) {
    query = query.or("province.eq.인천,and(province.eq.경기,city.eq.부천시)")
  }

  /**
   * PostgREST는 기본 `max_rows`가 1000이라 `.limit(3000)`을 줘도 1000행만 돌아온다.
   * (실제로 --limit 3000을 줬는데 1000건만 처리되어 알아챘다.)
   * 페이지로 나눠 요청해야 그 이상을 받을 수 있다.
   */
  const PAGE_SIZE = 1000
  const targets: NonNullable<typeof data>[number][] = []
  let data: Awaited<ReturnType<typeof query.range>>["data"] = null

  for (let offset = 0; offset < limit; offset += PAGE_SIZE) {
    const size = Math.min(PAGE_SIZE, limit - offset)
    const page = await query.order("score", { ascending: false }).range(offset, offset + size - 1)
    if (page.error) throw page.error

    data = page.data
    if (!data || data.length === 0) break
    targets.push(...data)
    if (data.length < size) break
  }
  console.log(`대상 ${targets.length}건 (좌표 없음, ${allGrades ? "전체 등급" : "A/B등급"}, 부천·인천)\n`)

  let success = 0
  let failed = 0
  let cached = 0
  let hopeless = 0
  const needsAddressFix: string[] = []

  for (const [index, business] of targets.entries()) {
    const address = (business.address_normalized || business.address_raw || "").trim()
    if (address === "") {
      failed += 1
      continue
    }

    // §12.5: 같은 주소는 캐시에서 재사용한다.
    const { data: hit } = await supabase
      .from("geocode_cache")
      .select("latitude, longitude")
      .eq("address_normalized", address)
      .eq("status", "SUCCESS")
      .maybeSingle()

    let latitude: number | null = null
    let longitude: number | null = null

    if (hit?.latitude != null && hit.longitude != null) {
      latitude = Number(hit.latitude)
      longitude = Number(hit.longitude)
      cached += 1
    } else {
      /**
       * 원본 주소로 먼저 시도하고, 실패하면 층·호를 뗀 주소로 한 번 더 시도한다.
       * `인천광역시 남동구 구월로 308 2층`처럼 도로명은 온전한데 접미사 때문에
       * 실패하는 사례가 실제로 있었다.
       *
       * 도로명 자체가 없는 주소(`인천광역시 서구 285 현해타워2`)는 아예 시도하지 않는다 —
       * 재시도해도 못 찾고 호출만 낭비하며, 사용자에게는 "주소 보완 필요"로 알려야 한다.
       */
      const plan = planGeocodeAttempts(address)

      if (plan.hopeless) {
        hopeless += 1
        if (needsAddressFix.length < 20) needsAddressFix.push(`${business.business_name ?? "?"}: ${address}`)
      } else {
        for (const candidate of plan.candidates) {
          const result = await geocodeAddressViaNaver(candidate)
          await new Promise((resolve) => setTimeout(resolve, DELAY_MS))

          if (result) {
            latitude = result.latitude
            longitude = result.longitude
            // 캐시 key는 항상 원본 주소다. 다음에 같은 업체를 봐도 바로 맞는다.
            await supabase.from("geocode_cache").upsert({
              address_normalized: address,
              latitude,
              longitude,
              status: "SUCCESS",
            })
            break
          }
        }

        // 실패는 캐시하지 않는다. 주소를 고친 뒤 재시도할 수 있어야 한다.
        if (latitude === null) failed += 1
      }
    }

    if (latitude !== null && longitude !== null) {
      await supabase
        .from("businesses")
        .update({
          latitude,
          longitude,
          geocode_status: "SUCCESS",
          geocode_confidence: "MEDIUM",
          coordinate_source: "NAVER_GEOCODE",
          geocoded_at: new Date().toISOString(),
        })
        .eq("id", business.id)

      success += 1
    }

    if ((index + 1) % 50 === 0) {
      process.stdout.write(`\r  ${index + 1}/${targets.length} — 성공 ${success} / 캐시 ${cached} / 실패 ${failed}`)
    }
  }

  console.log(
    `

완료 — 성공 ${success}, 캐시재사용 ${cached}, 실패 ${failed}, 주소보완필요 ${hopeless}`,
  )

  if (needsAddressFix.length > 0) {
    // 조용히 실패로 묻으면 왜 좌표가 없는지 알 수 없다. 원본 결함임을 명시한다.
    console.log(`
주소에 도로명이 없어 좌표를 찾을 수 없는 업체 (QDB 원본 데이터 결함):`)
    for (const item of needsAddressFix) console.log(`  - ${item}`)
  }
}

main().catch((error) => {
  // 키가 섞일 수 있어 원문을 그대로 찍지 않는다.
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : "알 수 없는 오류")
  process.exit(1)
})
