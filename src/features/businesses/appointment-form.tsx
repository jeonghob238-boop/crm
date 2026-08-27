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
import { createAppointment } from "@/features/appointments/actions"

export function AppointmentForm({
  businessId,
  members,
  defaultAssigneeId,
}: {
  businessId: string
  members: { id: string; displayName: string }[]
  defaultAssigneeId: string
}) {
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<string | null>(null)

  function handleSubmit(formData: FormData) {
    const startsAtRaw = String(formData.get("startsAt") ?? "")
    if (!startsAtRaw) return
    startTransition(async () => {
      const result = await createAppointment({
        businessId,
        startsAt: new Date(startsAtRaw).toISOString(),
        assignedTo: String(formData.get("assignedTo") ?? defaultAssigneeId),
        memo: String(formData.get("memo") ?? "") || undefined,
        reminderMinutes: 30,
      })
      setMessage(result.message)
    })
  }

  return (
    <form action={handleSubmit} className="grid gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="startsAt">방문일시</Label>
          <Input id="startsAt" name="startsAt" type="datetime-local" required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="assignedTo">방문자</Label>
          <Select
            name="assignedTo"
            defaultValue={defaultAssigneeId}
            items={Object.fromEntries(members.map((m) => [m.id, m.displayName]))}
          >
            <SelectTrigger id="assignedTo" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {members.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="appointmentMemo">메모(선택)</Label>
        <Textarea id="appointmentMemo" name="memo" rows={2} />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isPending} className="w-fit">
          {isPending ? "저장 중..." : "방문약속 저장"}
        </Button>
        {message && <p className="text-sm text-muted-foreground">{message}</p>}
      </div>
    </form>
  )
}
