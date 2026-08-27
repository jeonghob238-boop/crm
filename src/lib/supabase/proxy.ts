import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

import { getClientEnv } from "@/lib/env"

const PUBLIC_PATHS = ["/login", "/signup", "/auth/confirm"]

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
}

/**
 * API 라우트는 여기서 리다이렉트하지 않는다.
 *
 * 두 가지 이유가 있다.
 *
 * 1. **cron이 죽는다.** Vercel Cron은 `Authorization: Bearer <CRON_SECRET>` 헤더만 보내고
 *    Supabase 세션 쿠키가 없다. 리다이렉트하면 `/login` HTML을 받고 수집이 영영 돌지 않는다.
 *    `/api/cron/collect`는 자체적으로 CRON_SECRET을 검증한다.
 * 2. **JSON을 기대하는 호출자에게 HTML을 준다.** 클라이언트 fetch가 302를 따라가
 *    로그인 페이지 HTML을 JSON으로 파싱하려다 알 수 없는 오류로 끝난다.
 *
 * 모든 API 라우트는 `requireApiRole()`로 스스로 권한을 확인하므로 여기서 막을 필요가 없다.
 * 세션 갱신(쿠키 재발급)은 그대로 수행한다.
 */
function isApiPath(pathname: string) {
  return pathname === "/api" || pathname.startsWith("/api/")
}

/**
 * 모든 요청에서 Supabase 세션을 갱신하고, 로그인하지 않은 사용자가 보호된 페이지에
 * 접근하면 /login으로 보낸다. (PRODUCT_SPEC.md Phase 1 완료조건: "로그인하지 않으면 앱 접근 불가")
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  const env = getClientEnv()
  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value)
          }
          response = NextResponse.next({ request })
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options)
          }
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // API는 리다이렉트 대상이 아니다. 세션만 갱신하고 권한 판단은 각 라우트에 맡긴다.
  if (isApiPath(request.nextUrl.pathname)) return response

  if (!user && !isPublicPath(request.nextUrl.pathname)) {
    const loginUrl = new URL("/login", request.url)
    loginUrl.searchParams.set("next", request.nextUrl.pathname)
    return NextResponse.redirect(loginUrl)
  }

  if (user && isPublicPath(request.nextUrl.pathname)) {
    return NextResponse.redirect(new URL("/", request.url))
  }

  return response
}
