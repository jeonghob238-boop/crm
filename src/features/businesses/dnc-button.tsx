"use client"

import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { registerDoNotCall } from "./actions"

/** PRODUCT_SPEC.md 10.4: 수신거부는 확인창을 띄우고 저장 후 콜 대기열에서 즉시 제거한다. */
export function DncButton({ businessId, businessName }: { businessId: string; businessName: string }) {
  const [isPending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)

  function handleConfirm() {
    startTransition(async () => {
      await registerDoNotCall({ businessId })
      setOpen(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="destructive" size="sm" />}>수신거부</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>수신거부 등록</DialogTitle>
          <DialogDescription>
            {businessName}을(를) 수신거부로 등록합니다. 이후 모든 콜 대기열·목록에서 제외되며
            되돌리려면 관리자에게 문의해야 합니다.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button variant="destructive" onClick={handleConfirm} disabled={isPending}>
            {isPending ? "등록 중..." : "수신거부 등록"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
