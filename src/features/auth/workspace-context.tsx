"use client"

import { createContext, useContext, type ReactNode } from "react"

import type { CurrentUserContext } from "@/features/auth/session"

const WorkspaceContext = createContext<CurrentUserContext | null>(null)

export function WorkspaceProvider({
  value,
  children,
}: {
  value: CurrentUserContext
  children: ReactNode
}) {
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

/** 로그인 사용자, 소속 워크스페이스, 역할 정보를 클라이언트 컴포넌트에서 읽는다. */
export function useCurrentUser(): CurrentUserContext {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) {
    throw new Error("useCurrentUser는 WorkspaceProvider 하위에서만 사용할 수 있습니다.")
  }
  return ctx
}
