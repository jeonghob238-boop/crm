import type { LucideIcon } from "lucide-react"
import {
  LayoutDashboard,
  Sparkles,
  Phone,
  CalendarClock,
  Building2,
  Upload,
  ShieldOff,
  SlidersHorizontal,
  Settings,
} from "lucide-react"

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  /** ADMIN/CALLER/FIELD 중 접근 가능한 역할. 비어있으면 전체 허용. */
  roles?: Array<"ADMIN" | "CALLER" | "FIELD">
}

/** PC 좌측 고정 메뉴 (PRODUCT_SPEC.md 10.1) */
export const desktopNavItems: NavItem[] = [
  { href: "/dashboard", label: "대시보드", icon: LayoutDashboard },
  { href: "/ai", label: "AI 추천", icon: Sparkles },
  { href: "/businesses?view=recommended", label: "추천후보", icon: Sparkles },
  { href: "/calls", label: "콜관리", icon: Phone, roles: ["ADMIN", "CALLER"] },
  { href: "/appointments", label: "방문일정", icon: CalendarClock },
  { href: "/businesses", label: "전체업체", icon: Building2 },
  { href: "/imports", label: "DB 업로드", icon: Upload, roles: ["ADMIN"] },
  { href: "/businesses?view=excluded", label: "제외·수신거부", icon: ShieldOff },
  { href: "/rules", label: "추천규칙", icon: SlidersHorizontal, roles: ["ADMIN"] },
  { href: "/settings", label: "설정", icon: Settings },
]

/** 모바일 하단 메뉴 (PRODUCT_SPEC.md 11.1) */
export const mobileTabItems: NavItem[] = [
  { href: "/today", label: "오늘", icon: LayoutDashboard },
  { href: "/ai", label: "AI추천", icon: Sparkles },
  { href: "/calls", label: "콜", icon: Phone, roles: ["ADMIN", "CALLER"] },
  { href: "/appointments", label: "일정", icon: CalendarClock },
  { href: "/more", label: "더보기", icon: Settings },
]
