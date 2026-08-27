"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { LEAD_STATUS_LABEL, type LeadStatus } from "@/types/domain"
import type { BusinessListFilters } from "./types"

const STATUS_OPTIONS = Object.entries(LEAD_STATUS_LABEL) as [LeadStatus, string][]

const REGION_ITEMS = { BUCHEON_INCHEON: "부천·인천 주무대", ALL: "전국" }
const DAYS_ITEMS = {
  ALL: "전체",
  "30": "최근 30일",
  "90": "최근 3개월",
  "180": "최근 6개월",
  "365": "최근 1년",
  "1095": "최근 3년",
}
const GRADE_ITEMS = { ALL: "전체", A: "A등급", B: "B등급", C: "C등급", EXCLUDED: "제외" }
const STATUS_ITEMS = { ALL: "전체", ...Object.fromEntries(STATUS_OPTIONS) }
const HAS_PHONE_ITEMS = { ALL: "전체", true: "보유", false: "미보유" }

/** GET 폼 제출로 URL 쿼리스트링을 그대로 필터로 쓴다 — 별도 클라이언트 상태가 필요 없다. */
export function BusinessFilters({
  filters,
  view,
  action,
}: {
  filters: BusinessListFilters
  view?: string
  action: string
}) {
  return (
    <form action={action} method="GET" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
      {view && <input type="hidden" name="view" value={view} />}

      <div className="grid gap-1.5">
        <Label htmlFor="region">지역</Label>
        <Select name="region" defaultValue={filters.region} items={REGION_ITEMS}>
          <SelectTrigger id="region" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="BUCHEON_INCHEON">부천·인천 주무대</SelectItem>
            <SelectItem value="ALL">전국</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="days">개업기간</Label>
        <Select
          name="days"
          defaultValue={filters.openedWithinDays?.toString() ?? "ALL"}
          items={DAYS_ITEMS}
        >
          <SelectTrigger id="days" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">전체</SelectItem>
            <SelectItem value="30">최근 30일</SelectItem>
            <SelectItem value="90">최근 3개월</SelectItem>
            <SelectItem value="180">최근 6개월</SelectItem>
            <SelectItem value="365">최근 1년</SelectItem>
            <SelectItem value="1095">최근 3년</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="grade">등급</Label>
        <Select name="grade" defaultValue={filters.grade ?? "ALL"} items={GRADE_ITEMS}>
          <SelectTrigger id="grade" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">전체</SelectItem>
            <SelectItem value="A">A등급</SelectItem>
            <SelectItem value="B">B등급</SelectItem>
            <SelectItem value="C">C등급</SelectItem>
            <SelectItem value="EXCLUDED">제외</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="status">진행상태</Label>
        <Select name="status" defaultValue={filters.leadStatus ?? "ALL"} items={STATUS_ITEMS}>
          <SelectTrigger id="status" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">전체</SelectItem>
            {STATUS_OPTIONS.map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="hasPhone">전화번호</Label>
        <Select
          name="hasPhone"
          defaultValue={filters.hasPhone === null ? "ALL" : String(filters.hasPhone)}
          items={HAS_PHONE_ITEMS}
        >
          <SelectTrigger id="hasPhone" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">전체</SelectItem>
            <SelectItem value="true">보유</SelectItem>
            <SelectItem value="false">미보유</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="q">검색</Label>
        <div className="flex gap-2">
          <Input id="q" name="q" defaultValue={filters.search ?? ""} placeholder="업체명·주소·전화" />
          <Button type="submit">검색</Button>
        </div>
      </div>
    </form>
  )
}
