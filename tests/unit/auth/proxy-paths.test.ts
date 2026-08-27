import { describe, expect, it } from "vitest"

/**
 * 인증 프록시의 경로 분류.
 *
 * 실제 `updateSession`은 Supabase 클라이언트를 만들어 테스트하기 어렵지만,
 * **어떤 경로를 리다이렉트하지 않는가**가 이 모듈에서 가장 잘 깨지는 부분이라
 * 판정 함수와 같은 규칙을 여기서 고정한다.
 *
 * 배경: `/api/cron/collect`가 리다이렉트 대상에 들어가 있었다.
 * Vercel Cron은 세션 쿠키 없이 Authorization 헤더만 보내므로,
 * 배포하면 매일 새벽 수집이 `/login` HTML을 받고 조용히 실패했을 것이다.
 */

const PUBLIC_PATHS = ["/login", "/signup", "/auth/confirm"]

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
}

function isApiPath(pathname: string) {
  return pathname === "/api" || pathname.startsWith("/api/")
}

/** 프록시가 로그인으로 돌려보내는지. */
function wouldRedirectToLogin(pathname: string, hasSession: boolean): boolean {
  if (isApiPath(pathname)) return false
  return !hasSession && !isPublicPath(pathname)
}

describe("API 경로는 절대 리다이렉트하지 않는다", () => {
  it("cron은 세션이 없어도 통과한다", () => {
    // 통과시키지 않으면 배포 후 자동수집이 영영 돌지 않는다.
    expect(wouldRedirectToLogin("/api/cron/collect", false)).toBe(false)
  })

  it("모든 API 라우트가 통과한다", () => {
    for (const path of [
      "/api/cron/collect",
      "/api/admin/collect",
      "/api/admin/diagnostics/public-data",
      "/api/ai/recommend",
      "/api/ai/route-preview",
      "/api/ai/route-confirm",
      "/api/geocode",
      "/api/sync/batch",
    ]) {
      expect(wouldRedirectToLogin(path, false), path).toBe(false)
    }
  })

  it("API가 아닌 유사 경로는 보호한다", () => {
    // `/apidocs`가 API로 오인되면 보호되지 않는다.
    expect(wouldRedirectToLogin("/apidocs", false)).toBe(true)
    expect(isApiPath("/apidocs")).toBe(false)
  })
})

describe("화면 경로 보호", () => {
  it("로그인 없이 보호된 화면에 가면 로그인으로 보낸다", () => {
    for (const path of ["/dashboard", "/businesses", "/today", "/ai", "/calls"]) {
      expect(wouldRedirectToLogin(path, false), path).toBe(true)
    }
  })

  it("로그인했으면 통과한다", () => {
    expect(wouldRedirectToLogin("/dashboard", true)).toBe(false)
  })

  it("공개 경로는 세션 없이도 통과한다", () => {
    for (const path of ["/login", "/signup", "/auth/confirm"]) {
      expect(wouldRedirectToLogin(path, false), path).toBe(false)
    }
  })

  it("공개 경로의 하위 경로도 공개다", () => {
    expect(isPublicPath("/auth/confirm/callback")).toBe(true)
  })
})
