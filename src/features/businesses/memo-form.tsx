"use client"

import { useRef, useTransition } from "react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { addMemo } from "./actions"

export function MemoForm({ businessId }: { businessId: string }) {
  const [isPending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)

  function handleSubmit(formData: FormData) {
    const content = String(formData.get("content") ?? "").trim()
    if (!content) return
    startTransition(async () => {
      await addMemo({ businessId, content })
      formRef.current?.reset()
    })
  }

  return (
    <form ref={formRef} action={handleSubmit} className="flex gap-2">
      <Textarea name="content" rows={2} placeholder="메모 추가" className="flex-1" required />
      <Button type="submit" disabled={isPending} className="h-fit self-end">
        {isPending ? "저장 중..." : "메모 추가"}
      </Button>
    </form>
  )
}
