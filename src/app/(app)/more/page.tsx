import Link from "next/link"
import { Building2, ShieldOff, SlidersHorizontal, Upload, UserCircle } from "lucide-react"

import { requireCurrentUser } from "@/features/auth/session"

export default async function MorePage() {
  const currentUser = await requireCurrentUser()
  const isAdmin = currentUser.workspace.roles.includes("ADMIN")

  const items = [
    { href: "/businesses", label: "전체업체", icon: Building2, show: true },
    { href: "/businesses?view=excluded", label: "제외·수신거부", icon: ShieldOff, show: true },
    { href: "/imports", label: "DB 업로드", icon: Upload, show: isAdmin },
    { href: "/rules", label: "추천규칙", icon: SlidersHorizontal, show: isAdmin },
    { href: "/settings", label: "설정", icon: UserCircle, show: true },
  ].filter((item) => item.show)

  return (
    <div className="grid gap-2 p-4">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="flex min-h-11 items-center gap-3 rounded-lg border px-4 py-3 text-sm font-medium hover:bg-muted"
        >
          <item.icon className="size-4" aria-hidden="true" />
          {item.label}
        </Link>
      ))}
    </div>
  )
}
