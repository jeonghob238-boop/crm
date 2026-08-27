import { AiChat } from "@/features/ai-planner/ai-chat"

/**
 * AI 추천 탭.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §30.10
 *
 * §30.12 게이트에 따라 모바일 화면만 먼저 만든다. PC 2열(채팅+지도) 확장은
 * 모바일이 승인된 뒤에 한다(§30.13).
 */
export default function AiPlannerPage() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="border-b px-3 py-2">
        <h1 className="text-base font-semibold">AI 추천</h1>
        {/* §30.9: 모델 키가 없으면 규칙 기반으로 동작한다는 사실을 숨기지 않는다. */}
        <p className="text-xs text-muted-foreground">
          빠른 AI추천 · 실제 신규사업장 DB에서 조회합니다
        </p>
      </div>
      <AiChat />
    </div>
  )
}
