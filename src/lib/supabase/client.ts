import { createBrowserClient } from "@supabase/ssr"

import { getClientEnv } from "@/lib/env"
import type { Database } from "@/types/supabase"

/** 브라우저(클라이언트 컴포넌트)에서 사용하는 Supabase 클라이언트를 생성한다. */
export function createClient() {
  const env = getClientEnv()
  return createBrowserClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )
}
