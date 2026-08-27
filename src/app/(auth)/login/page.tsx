import { Suspense } from "react"
import Link from "next/link"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LoginForm } from "@/features/auth/login-form"

export default function LoginPage() {
  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>엘베타깃 CRM 로그인</CardTitle>
          <CardDescription>워크스페이스 계정 이메일과 비밀번호를 입력하세요.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Suspense fallback={null}>
            <LoginForm />
          </Suspense>
          <p className="text-center text-sm text-muted-foreground">
            아직 워크스페이스가 없나요?{" "}
            <Link href="/signup" className="font-medium text-foreground underline">
              워크스페이스 만들기
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
