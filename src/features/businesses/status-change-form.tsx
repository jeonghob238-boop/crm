"use client"

import { useState, useTransition } from "react"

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
import { Textarea } from "@/components/ui/textarea"
import { LEAD_STATUS_LABEL, type LeadStatus } from "@/types/domain"
import { changeLeadStatus } from "./actions"

const STATUS_OPTIONS = Object.entries(LEAD_STATUS_LABEL) as [LeadStatus, string][]
const STATUS_ITEMS = LEAD_STATUS_LABEL

export function StatusChangeForm({
  businessId,
  currentStatus,
  version,
}: {
  businessId: string
  currentStatus: LeadStatus
  version: number
}) {
  const [isPending, startTransition] = useTransition()
  const [status, setStatus] = useState<LeadStatus>(currentStatus)
  const [message, setMessage] = useState<string | null>(null)

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const memo = String(formData.get("memo") ?? "")
      const nextActionAtRaw = String(formData.get("nextActionAt") ?? "")
      const result = await changeLeadStatus({
        businessId,
        toStatus: status,
        expectedVersion: version,
        memo: memo || undefined,
        nextActionAt: nextActionAtRaw ? new Date(nextActionAtRaw).toISOString() : null,
      })
      setMessage(result.message)
    })
  }

  return (
    <form action={handleSubmit} className="grid gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="status">진행상태</Label>
          <Select
            value={status}
            onValueChange={(v) => setStatus(v as LeadStatus)}
            items={STATUS_ITEMS}
          >
            <SelectTrigger id="status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="nextActionAt">다음 행동 일시</Label>
          <Input id="nextActionAt" name="nextActionAt" type="datetime-local" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="memo">메모(선택)</Label>
        <Textarea id="memo" name="memo" rows={2} placeholder="통화·방문 내용을 남겨주세요" />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isPending} className="w-fit">
          {isPending ? "저장 중..." : "상태 저장"}
        </Button>
        {message && <p className="text-sm text-muted-foreground">{message}</p>}
      </div>
    </form>
  )
}
