import Link from "next/link"

import { Button } from "@/components/ui/button"

export function BusinessPagination({
  page,
  pageSize,
  total,
  searchParams,
}: {
  page: number
  pageSize: number
  total: number
  searchParams: Record<string, string | undefined>
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  if (totalPages <= 1) return null

  function hrefFor(targetPage: number) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(searchParams)) {
      if (value) params.set(key, value)
    }
    params.set("page", String(targetPage))
    return `?${params.toString()}`
  }

  return (
    <div className="flex items-center justify-between p-4 text-sm text-muted-foreground">
      <span>
        전체 {total.toLocaleString()}건 중 {(page - 1) * pageSize + 1}-
        {Math.min(page * pageSize, total)}건
      </span>
      <div className="flex gap-2">
        {page <= 1 ? (
          <Button variant="outline" size="sm" disabled>
            이전
          </Button>
        ) : (
          <Button variant="outline" size="sm" render={<Link href={hrefFor(page - 1)} />} nativeButton={false}>
            이전
          </Button>
        )}
        <span className="flex items-center px-2">
          {page} / {totalPages}
        </span>
        {page >= totalPages ? (
          <Button variant="outline" size="sm" disabled>
            다음
          </Button>
        ) : (
          <Button variant="outline" size="sm" render={<Link href={hrefFor(page + 1)} />} nativeButton={false}>
            다음
          </Button>
        )}
      </div>
    </div>
  )
}
