import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SetPasswordForm } from "@/features/auth/set-password-form"

export default function SetPasswordPage() {
  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>비밀번호 설정</CardTitle>
          <CardDescription>
            초대를 수락했습니다. 다음부터 이 비밀번호로 로그인할 수 있도록 설정하세요.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SetPasswordForm />
        </CardContent>
      </Card>
    </div>
  )
}
