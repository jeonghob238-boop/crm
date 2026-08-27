import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { LEAD_STATUS_LABEL, type LeadStatus } from "@/types/domain"

/** PRODUCT_SPEC.md 17.1: 콜예정은 주황, 방문예정·계약은 청록, 제외·수신거부는 빨강. */
const STATUS_CLASS: Record<LeadStatus, string> = {
  NEW: "border-border bg-muted text-muted-foreground",
  CALL_QUEUED: "border-amber-600/30 bg-amber-600/10 text-amber-700 dark:text-amber-400",
  CALLING: "border-amber-600/30 bg-amber-600/10 text-amber-700 dark:text-amber-400",
  INTERESTED: "border-sky-600/30 bg-sky-600/10 text-sky-700 dark:text-sky-400",
  QUOTE_SENT: "border-sky-600/30 bg-sky-600/10 text-sky-700 dark:text-sky-400",
  VISIT_SCHEDULED: "border-teal-600/30 bg-teal-600/10 text-teal-700 dark:text-teal-400",
  NEGOTIATING: "border-teal-600/30 bg-teal-600/10 text-teal-700 dark:text-teal-400",
  WON: "border-teal-600/30 bg-teal-600/10 text-teal-700 dark:text-teal-400",
  HOLD: "border-border bg-muted text-muted-foreground",
  LOST: "border-destructive/30 bg-destructive/10 text-destructive",
  DO_NOT_CALL: "border-destructive/30 bg-destructive/10 text-destructive",
}

export function StatusBadge({ status, className }: { status: LeadStatus; className?: string }) {
  return (
    <Badge variant="outline" className={cn(STATUS_CLASS[status], className)}>
      {LEAD_STATUS_LABEL[status]}
    </Badge>
  )
}
