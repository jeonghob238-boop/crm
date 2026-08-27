"use client"

import { Copy, MapPin, Navigation, Phone } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { naverMapSearchUrl } from "@/lib/naver/map-links"
import { startNaverNavi } from "@/lib/naver/navi-client"
import { cn } from "@/lib/utils"

/** PRODUCT_SPEC.md 12.2: 주소복사 — Clipboard API, 실패 시 텍스트 선택 fallback. */
async function copyAddress(address: string) {
  try {
    await navigator.clipboard.writeText(address)
    toast.success("주소가 복사되었습니다")
  } catch {
    const textarea = document.createElement("textarea")
    textarea.value = address
    textarea.style.position = "fixed"
    textarea.style.opacity = "0"
    document.body.appendChild(textarea)
    textarea.focus()
    textarea.select()
    try {
      document.execCommand("copy")
      toast.success("주소가 복사되었습니다")
    } catch {
      toast.error("주소 복사에 실패했습니다. 직접 선택해 복사해 주세요.")
    } finally {
      document.body.removeChild(textarea)
    }
  }
}



export function CallButton({ phone, className }: { phone: string | null; className?: string }) {
  if (!phone) {
    return (
      <Button variant="outline" size="sm" disabled className={className}>
        <Phone className="size-4" aria-hidden="true" />
        전화번호 없음
      </Button>
    )
  }
  return (
    <Button
      variant="outline"
      size="sm"
      className={cn("min-h-11", className)}
      render={<a href={`tel:${phone}`} />}
      nativeButton={false}
    >
      <Phone className="size-4" aria-hidden="true" />
      전화
    </Button>
  )
}

export function CopyAddressButton({ address, className }: { address: string; className?: string }) {
  return (
    <Button
      variant="outline"
      size="sm"
      className={cn("min-h-11", className)}
      onClick={() => void copyAddress(address)}
    >
      <Copy className="size-4" aria-hidden="true" />
      주소복사
    </Button>
  )
}

export function MapButton({ address, className }: { address: string; className?: string }) {
  return (
    <Button
      variant="outline"
      size="sm"
      className={cn("min-h-11", className)}
      render={<a href={naverMapSearchUrl(address)} target="_blank" rel="noopener noreferrer" />}
      nativeButton={false}
    >
      <MapPin className="size-4" aria-hidden="true" />
      지도
    </Button>
  )
}

/**
 * 길안내 버튼.
 *
 * 네이버지도로 연다. 좌표가 있으면 `nmap://` 앱 스킴으로 길안내를 바로 시작하고,
 * 앱이 없으면 웹 경로안내로 넘어간다. 좌표가 없으면 주소 검색으로 연다 —
 * 방금 적재한 QDB 데이터에는 좌표가 없어서 이 경로가 실제로 많이 쓰인다.
 *
 * 지도·길찾기는 URL 스킴이라 API 키가 필요 없다.
 */
export function NaviButton({
  businessName,
  address,
  latitude,
  longitude,
  className,
}: {
  businessName: string
  address: string
  latitude: number | null
  longitude: number | null
  className?: string
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn("min-h-11", className)}
      onClick={() =>
        startNaverNavi({ name: businessName, address, latitude, longitude })
      }
    >
      <Navigation className="size-4" aria-hidden="true" />
      길찾기
    </Button>
  )
}
