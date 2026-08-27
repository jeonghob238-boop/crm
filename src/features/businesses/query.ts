import type { SupabaseClient } from "@supabase/supabase-js"

import type { Database } from "@/types/supabase"
import type { BusinessListFilters } from "./types"

export type BusinessRow = Database["public"]["Tables"]["businesses"]["Row"]

export interface ListBusinessesResult {
  rows: BusinessRow[]
  total: number
}

/** PRODUCT_SPEC.md 10.3 필터를 적용해 businesses를 조회한다. */
export async function listBusinesses(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  filters: BusinessListFilters
): Promise<ListBusinessesResult> {
  let query = supabase
    .from("businesses")
    .select("*", { count: "exact" })
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)

  if (filters.province) {
    query = query.eq("province", filters.province)
  } else if (filters.city) {
    query = query.eq("city", filters.city)
  } else if (filters.region === "BUCHEON_INCHEON") {
    // province = '인천' OR (province = '경기' AND city = '부천시') — PRODUCT_SPEC.md 9.1
    query = query.or("province.in.(인천),and(province.eq.경기,city.eq.부천시)")
  }

  if (filters.openedWithinDays) {
    const since = new Date(Date.now() - filters.openedWithinDays * 86400000)
    query = query.gte("opened_at", since.toISOString().slice(0, 10))
  }

  if (filters.minScore !== null) query = query.gte("score", filters.minScore)
  if (filters.grade) query = query.eq("grade", filters.grade)
  else if (filters.hideExcludedGrade) query = query.neq("grade", "EXCLUDED")
  if (filters.industryCategory) query = query.eq("industry_category", filters.industryCategory)

  if (filters.hasPhone === true) {
    query = query.not("phone_normalized", "is", null).eq("is_phone_masked", false)
  }
  if (filters.hasPhone === false) {
    query = query.or("phone_normalized.is.null,is_phone_masked.eq.true")
  }

  if (filters.assignedTo === "unassigned") query = query.is("assigned_to", null)
  else if (filters.assignedTo) query = query.eq("assigned_to", filters.assignedTo)

  if (filters.leadStatus) query = query.eq("lead_status", filters.leadStatus)
  if (filters.doNotCall !== null) query = query.eq("do_not_call", filters.doNotCall)
  if (filters.manualReviewRequired !== null) {
    query = query.eq("manual_review_required", filters.manualReviewRequired)
  }

  if (filters.search) {
    const term = filters.search.replace(/[%,]/g, "")
    query = query.or(
      `business_name.ilike.%${term}%,address_normalized.ilike.%${term}%,phone_normalized.ilike.%${term}%`
    )
  }

  const from = (filters.page - 1) * filters.pageSize
  const to = from + filters.pageSize - 1

  const { data, error, count } = await query
    .order("score", { ascending: false })
    .order("opened_at", { ascending: false })
    .range(from, to)

  if (error) {
    console.error("[businesses/query] list failed", error)
    return { rows: [], total: 0 }
  }

  return { rows: data ?? [], total: count ?? 0 }
}

export async function getBusinessDetail(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  businessId: string
): Promise<BusinessRow | null> {
  const { data } = await supabase
    .from("businesses")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("id", businessId)
    .is("deleted_at", null)
    .maybeSingle()

  return data
}
