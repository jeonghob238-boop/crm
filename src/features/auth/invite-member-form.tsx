"use client"

import { useActionState } from "react"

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
import { inviteMember, type InviteMemberResult } from "@/features/auth/actions"

export function InviteMemberForm() {
  const [state, formAction, isPending] = useActionState<InviteMemberResult | null, FormData>(
    (_prevState, formData) => inviteMember(formData),
    null
  )

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="invite-displayName">이름</Label>
        <Input id="invite-displayName" name="displayName" required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="invite-email">이메일</Label>
        <Input id="invite-email" name="email" type="email" required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="invite-role">역할</Label>
        <Select
          name="role"
          defaultValue="CALLER"
          items={{ ADMIN: "관리자", CALLER: "콜담당자", FIELD: "현장영업" }}
        >
          <SelectTrigger id="invite-role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ADMIN">관리자</SelectItem>
            <SelectItem value="CALLER">콜담당자</SelectItem>
            <SelectItem value="FIELD">현장영업</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-end">
        <Button type="submit" disabled={isPending} className="w-full">
          {isPending ? "초대 중..." : "초대 메일 보내기"}
        </Button>
      </div>
      {state && (
        <p
          role="status"
          className={`sm:col-span-2 text-sm ${state.ok ? "text-emerald-600" : "text-destructive"}`}
        >
          {state.message}
        </p>
      )}
    </form>
  )
}
