import Link from "next/link"

import { GradeBadge } from "@/components/businesses/grade-badge"
import { resolveDisplayScore } from "@/features/recommendation/v2/legacy-bridge"
import { CallButton, CopyAddressButton, MapButton } from "@/components/businesses/quick-actions"
import { StatusBadge } from "@/components/businesses/status-badge"
import { Card, CardContent } from "@/components/ui/card"
import type { RecommendationReason } from "@/types/domain"
import type { BusinessRow } from "./query"

/** PRODUCT_SPEC.md 11.3 업체 카드. 표를 억지로 축소하지 않고 모바일 전용으로 구성한다. */
export function BusinessCard({ row }: { row: BusinessRow }) {
  const display = resolveDisplayScore(row)

  const reasons = (row.recommendation_reasons as unknown as RecommendationReason[] | null) ?? []

  return (
    <Card className="md:hidden">
      <CardContent className="grid gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <Link href={`/businesses/${row.id}`} className="font-semibold hover:underline">
              {row.business_name}
            </Link>
            <p className="text-xs text-muted-foreground">
              {row.industry_name} · 개업 {row.opened_at ?? "-"}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <GradeBadge grade={display.grade} />
            <span className="text-xs text-muted-foreground">{display.score}점</span>
          </div>
        </div>

        <p className="text-sm">{row.address_raw}</p>

        {reasons.length > 0 && (
          <ul className="grid gap-0.5 text-xs text-muted-foreground">
            {reasons.slice(0, 3).map((reason, i) => (
              <li key={i}>· {reason.label}</li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between">
          <StatusBadge status={row.lead_status} />
        </div>

        <div className="flex flex-wrap gap-2">
          <CallButton phone={row.phone_normalized} className="flex-1" />
          <CopyAddressButton address={row.address_raw} className="flex-1" />
          <MapButton address={row.address_raw} className="flex-1" />
        </div>
      </CardContent>
    </Card>
  )
}
