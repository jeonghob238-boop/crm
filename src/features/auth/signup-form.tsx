"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createClient } from "@/lib/supabase/client"

export function SignupForm() {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendingConfirmation, setPendingConfirmation] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setIsSubmitting(true)

    const formData = new FormData(event.currentTarget)
    const displayName = String(formData.get("displayName") ?? "")
    const workspaceName = String(formData.get("workspaceName") ?? "")
    const email = String(formData.get("email") ?? "")
    const password = String(formData.get("password") ?? "")

    const supabase = createClient()
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } },
    })

    if (signUpError) {
      setIsSubmitting(false)
      setError(
        signUpError.message.includes("already registered")
          ? "이미 가입된 이메일입니다."
          : "가입 중 오류가 발생했습니다. 다시 시도해 주세요."
      )
      return
    }

    if (!data.session) {
      // 이메일 확인이 활성화된 환경: 로그인 시 워크스페이스 자동 생성은 다음 로그인 때 처리한다.
      setIsSubmitting(false)
      setPendingConfirmation(true)
      return
    }

    const { error: rpcError } = await supabase.rpc("create_workspace_and_join_as_admin", {
      workspace_name: workspaceName,
    })

    setIsSubmitting(false)

    if (rpcError) {
      setError("워크스페이스 생성 중 오류가 발생했습니다. 관리자에게 문의해 주세요.")
      return
    }

    router.push("/")
    router.refresh()
  }

  if (pendingConfirmation) {
    return (
      <p className="text-sm text-muted-foreground">
        확인 이메일을 발송했습니다. 이메일의 링크를 눌러 인증을 완료한 뒤 로그인해 주세요.
      </p>
    )
  }

  return (
    <form className="grid gap-4" onSubmit={handleSubmit}>
      <div className="grid gap-2">
        <Label htmlFor="displayName">이름</Label>
        <Input id="displayName" name="displayName" autoComplete="name" required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="workspaceName">워크스페이스 이름</Label>
        <Input
          id="workspaceName"
          name="workspaceName"
          placeholder="예: 엘베타깃 영업팀"
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="email">이메일</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="password">비밀번호</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={6}
          required
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "생성 중..." : "워크스페이스 만들고 시작하기"}
      </Button>
    </form>
  )
}
