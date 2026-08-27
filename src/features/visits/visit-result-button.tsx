"use client"

import { useState } from "react"
import { ClipboardCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { VisitResultSheet } from "./visit-result-sheet"

/**
 * 방문결과 입력 진입점.
 * 서버 컴포넌트인 화면들이 sheet를 쓸 수 있게 감싼 것이다.
 *
 * §13.5: 최소 48px. 이동 중에도 누를 수 있어야 한다.
 */
export function VisitResultButton({
  businessId,
  businessName,
  routeStopId,
  className,
  variant = "default",
}: {
  businessId: string
  businessName: string
  routeStopId?: string
  className?: string
  variant?: "default" | "outline"
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button
        type="button"
        variant={variant}
        className={cn("min-h-12 text-base", className)}
        onClick={() => setOpen(true)}
      >
        <ClipboardCheck className="size-4" aria-hidden="true" />
        방문결과
      </Button>

      <VisitResultSheet
        open={open}
        onOpenChange={setOpen}
        businessId={businessId}
        businessName={businessName}
        routeStopId={routeStopId}
      />
    </>
  )
}
