import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"

import { getClientEnv, getServerEnv } from "@/lib/env"
import type { Database } from "@/types/supabase"

/**
 * 서버 컴포넌트·Route Handler·Server Action에서 사용하는 Supabase 클라이언트.
 * 로그인 세션 쿠키를 그대로 전달하므로 RLS가 요청자 권한 기준으로 적용된다.
 */
export async function createClient() {
  const env = getClientEnv()
  const cookieStore = await cookies()

  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options)
            }
          } catch {
            // Server Component에서 호출되면 쿠키 쓰기가 무시된다.
            // 세션 갱신은 middleware가 담당하므로 문제되지 않는다.
          }
        },
      },
    }
  )
}

/**
 * Supabase service role 클라이언트. RLS를 우회하므로 서버 전용 코드에서만 사용하고
 * 브라우저로 절대 전달하지 않는다. (PRODUCT_SPEC.md 4.2)
 */
export function createServiceRoleClient() {
  const env = getServerEnv()
  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    {
      cookies: {
        getAll() {
          return []
        },
        setAll() {
          // service role 클라이언트는 쿠키 세션을 사용하지 않는다.
        },
      },
    }
  )
}
