import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requireCurrentUser } from "@/features/auth/session"
import { BusinessCard } from "@/features/businesses/business-card"
import { BusinessFilters } from "@/features/businesses/business-filters"
import { BusinessTable } from "@/features/businesses/business-table"
import { BusinessPagination } from "@/features/businesses/pagination"
import { parseBusinessListFilters } from "@/features/businesses/parse-filters"
import { listBusinesses } from "@/features/businesses/query"
import { createClient } from "@/lib/supabase/server"

const VIEW_TITLE: Record<string, string> = {
  recommended: "추천후보",
  excluded: "제외·수신거부",
}

export default async function BusinessesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const currentUser = await requireCurrentUser()
  const supabase = await createClient()

  const urlParams = new URLSearchParams(
    Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined)
  )
  const filters = parseBusinessListFilters(urlParams)

  const { rows, total } = await listBusinesses(supabase, currentUser.workspace.workspaceId, filters)

  const view = params.view
  const title = (view && VIEW_TITLE[view]) || "전체업체"

  return (
    <div className="grid gap-4 p-4 md:p-6">
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <BusinessFilters filters={filters} view={view} action="/businesses" />
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <BusinessTable rows={rows} />
        <div className="grid gap-3 p-4 md:hidden">
          {rows.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground">조건에 맞는 업체가 없습니다.</p>
          ) : (
            rows.map((row) => <BusinessCard key={row.id} row={row} />)
          )}
        </div>
        <BusinessPagination
          page={filters.page}
          pageSize={filters.pageSize}
          total={total}
          searchParams={params}
        />
      </Card>
    </div>
  )
}
