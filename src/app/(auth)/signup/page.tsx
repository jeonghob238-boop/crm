import Link from "next/link"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SignupForm } from "@/features/auth/signup-form"

export default function SignupPage() {
  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>워크스페이스 만들기</CardTitle>
          <CardDescription>
            처음 가입하는 관리자는 이 화면에서 워크스페이스를 만듭니다. 이후 팀원은 설정 &gt;
            멤버 초대에서 추가하세요.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <SignupForm />
          <p className="text-center text-sm text-muted-foreground">
            이미 계정이 있나요?{" "}
            <Link href="/login" className="font-medium text-foreground underline">
              로그인
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
