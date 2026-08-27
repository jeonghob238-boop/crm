import { z } from "zod"

const serverEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  /**
   * 네이버 지오코딩(NAVER Cloud Platform Maps). 선택값이다.
   *
   * 지도 보기·길찾기는 URL 스킴이라 키 없이 동작하지만, 주소를 좌표로 바꾸는 것은
   * 키가 필요하다. 없으면 좌표변환만 FAILED로 남고 나머지 기능은 정상 동작한다.
   * 서버 전용이며 NEXT_PUBLIC_을 붙이지 않는다.
   */
  NAVER_MAP_CLIENT_ID: z.string().optional(),
  NAVER_MAP_CLIENT_SECRET: z.string().optional(),

  /**
   * 공공데이터 수집 관련. 둘 다 선택값이다.
   *
   * 필수로 두지 않는 이유: 이 스키마는 앱 부팅 시 전부 검증되는데, 공공데이터 키가 없어도
   * V1 QDB 업로드 경로와 CRM 화면은 완전히 동작해야 한다. 키가 없으면 수집 기능만
   * "미설정"으로 보고되고(§5.5 진단), 앱 전체가 뜨지 않는 일은 없어야 한다.
   *
   * 값 자체는 여기서 읽지 않는다. resolveServiceKey()가 process.env를 직접 본다.
   */
  PUBLIC_DATA_SERVICE_KEY_DECODED: z.string().optional(),
  PUBLIC_DATA_SERVICE_KEY_ENCODED: z.string().optional(),
  CRON_SECRET: z.string().optional(),
})

const clientEnvSchema = serverEnvSchema.pick({
  NEXT_PUBLIC_APP_URL: true,
  NEXT_PUBLIC_SUPABASE_URL: true,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: true,
})

type ServerEnv = z.infer<typeof serverEnvSchema>
type ClientEnv = z.infer<typeof clientEnvSchema>

function readClientEnv(): ClientEnv {
  const parsed = clientEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  })

  if (!parsed.success) {
    throw new Error(
      `공개(NEXT_PUBLIC_) 환경변수가 올바르지 않습니다: ${parsed.error.message}`
    )
  }

  return parsed.data
}

function readServerEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse(process.env)

  if (!parsed.success) {
    throw new Error(`서버 환경변수가 올바르지 않습니다: ${parsed.error.message}`)
  }

  return parsed.data
}

let cachedClientEnv: ClientEnv | undefined
let cachedServerEnv: ServerEnv | undefined

/** 브라우저에서도 안전하게 접근 가능한 공개 환경변수만 반환한다. */
export function getClientEnv(): ClientEnv {
  cachedClientEnv ??= readClientEnv()
  return cachedClientEnv
}

/** 서버 전용 코드(Route Handler, Server Action 등)에서만 호출한다. */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv()는 서버 코드에서만 호출할 수 있습니다.")
  }
  cachedServerEnv ??= readServerEnv()
  return cachedServerEnv
}
