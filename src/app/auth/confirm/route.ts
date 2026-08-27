import { NextResponse, type NextRequest } from "next/server"
import type { EmailOtpType } from "@supabase/supabase-js"

import { createClient } from "@/lib/supabase/server"

/**
 * Supabase 이메일(초대·비밀번호 재설정) 링크가 가리키는 서버 라우트.
 *
 * @supabase/ssr의 브라우저 클라이언트는 flowType이 항상 "pkce"로 고정되어 있어
 * GoTrue의 기본 /auth/v1/verify가 반환하는 구식 해시(#access_token=...) 세션을
 * 클라이언트에서 자동으로 인식하지 못한다. 그래서 이메일 템플릿(supabase/templates/*.html)이
 * GoTrue verify URL 대신 이 라우트로 token_hash를 직접 보내게 하고, 여기서 서버 클라이언트로
 * verifyOtp를 호출해 세션 쿠키를 안전하게 발급한다.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const tokenHash = searchParams.get("token_hash")
  const type = searchParams.get("type") as EmailOtpType | null
  const next = searchParams.get("next") ?? "/"

  if (tokenHash && type) {
    const supabase = await createClient()
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })

    if (!error) {
      // 초대로 처음 로그인한 사용자는 비밀번호가 없으므로 다음 로그인을 위해 설정하게 한다.
      const destination = type === "invite" ? "/set-password" : next
      return NextResponse.redirect(new URL(destination, request.url))
    }
  }

  return NextResponse.redirect(new URL("/login?error=invalid-link", request.url))
}
