"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"

/** PRODUCT_SPEC.md 7.3: 관리자가 주소를 수정한 뒤 좌표를 재변환할 수 있어야 한다. */
export function GeocodeButton({ businessId }: { businessId: string }) {
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  function handleClick() {
    startTransition(async () => {
      const response = await fetch("/api/geocode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId }),
      })
      if (!response.ok) {
        toast.error("좌표 변환에 실패했습니다.")
        return
      }
      const result = (await response.json()) as { status: "SUCCESS" | "FAILED" }
      if (result.status === "SUCCESS") {
        toast.success("좌표 변환이 완료되었습니다.")
      } else {
        toast.error("좌표를 찾지 못했습니다. 주소를 확인해 주세요.")
      }
      router.refresh()
    })
  }

  return (
    <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={handleClick}>
      {isPending ? "변환 중..." : "좌표 재계산"}
    </Button>
  )
}
