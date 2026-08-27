import Link from "next/link"

import { GradeBadge } from "@/components/businesses/grade-badge"
import { resolveDisplayScore } from "@/features/recommendation/v2/legacy-bridge"
import { CallButton, CopyAddressButton, MapButton } from "@/components/businesses/quick-actions"
import { StatusBadge } from "@/components/businesses/status-badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { BusinessRow } from "./query"

export function BusinessTable({ rows }: { rows: BusinessRow[] }) {
  if (rows.length === 0) {
    return <p className="p-6 text-center text-sm text-muted-foreground">조건에 맞는 업체가 없습니다.</p>
  }

  return (
    <div className="hidden overflow-x-auto md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>등급·점수</TableHead>
            <TableHead>상호명</TableHead>
            <TableHead>업종</TableHead>
            <TableHead>주소</TableHead>
            <TableHead>전화</TableHead>
            <TableHead>개업일</TableHead>
            <TableHead>진행상태</TableHead>
            <TableHead>실행</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const display = resolveDisplayScore(row)
            return (
            <TableRow key={row.id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <GradeBadge grade={display.grade} />
                  <span className="text-xs text-muted-foreground">{display.score}점</span>
                </div>
              </TableCell>
              <TableCell>
                <Link href={`/businesses/${row.id}`} className="font-medium hover:underline">
                  {row.business_name}
                </Link>
                {row.do_not_call && (
                  <span className="ml-1 text-xs text-destructive">(수신거부)</span>
                )}
              </TableCell>
              <TableCell>{row.industry_name}</TableCell>
              <TableCell className="max-w-64 truncate">{row.address_raw}</TableCell>
              <TableCell>{row.phone_raw ?? "-"}</TableCell>
              <TableCell>{row.opened_at ?? "-"}</TableCell>
              <TableCell>
                <StatusBadge status={row.lead_status} />
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  <CallButton phone={row.phone_normalized} />
                  <CopyAddressButton address={row.address_raw} />
                  <MapButton address={row.address_raw} />
                </div>
              </TableCell>
            </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
