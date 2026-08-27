"use client"

import { useState, useTransition } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import { addCustomRule, deleteCustomRule, recalculateRecommendations, toggleRule } from "./actions"

export interface RuleRowView {
  id: string
  ruleType: "INCLUDE" | "EXCLUDE" | "SCORE"
  category: string
  keyword: string
  scoreValue: number
  isActive: boolean
  isWorkspaceOwned: boolean
}

export function RulesManager({ rules }: { rules: RuleRowView[] }) {
  const excludeRules = rules.filter((r) => r.ruleType === "EXCLUDE")
  const includeRules = rules.filter((r) => r.ruleType === "INCLUDE")

  return (
    <div className="grid gap-6">
      <RecalculateCard />
      <RuleGroup title="제외 규칙" description="업종명에 포함되면 자동으로 제외한다." rules={excludeRules} />
      <RuleGroup
        title="추천 규칙"
        description="업종명에 포함되면 업종 적합도 점수를 준다."
        rules={includeRules}
      />
      <AddRuleCard />
    </div>
  )
}

function RecalculateCard() {
  const [isPending, startTransition] = useTransition()
  const [result, setResult] = useState<string | null>(null)

  return (
    <Card>
      <CardHeader>
        <CardTitle>재평가</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          규칙을 바꾼 뒤 기존 업체의 점수·등급을 다시 계산합니다. 수동으로 포함·제외 처리한
          업체는 건드리지 않습니다.
        </p>
        <Button
          className="w-fit"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const res = await recalculateRecommendations()
              setResult(
                `${res.recalculatedCount.toLocaleString()}건 재평가 완료 (A ${res.gradeCounts.A} · B ${res.gradeCounts.B} · C ${res.gradeCounts.C} · 제외 ${res.gradeCounts.EXCLUDED})`
              )
            })
          }
        >
          {isPending ? "재평가 중..." : "재평가 실행"}
        </Button>
        {result && <p className="text-sm text-emerald-600">{result}</p>}
      </CardContent>
    </Card>
  )
}

function RuleGroup({
  title,
  description,
  rules,
}: {
  title: string
  description: string
  rules: RuleRowView[]
}) {
  const byCategory = new Map<string, RuleRowView[]>()
  for (const rule of rules) {
    const list = byCategory.get(rule.category) ?? []
    list.push(rule)
    byCategory.set(rule.category, list)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <p className="text-sm text-muted-foreground">{description}</p>
      </CardHeader>
      <CardContent className="grid gap-4">
        {Array.from(byCategory.entries()).map(([category, categoryRules]) => (
          <div key={category} className="grid gap-2">
            <div className="text-sm font-medium">
              {category}
              {categoryRules[0]?.ruleType === "INCLUDE" && (
                <span className="ml-2 text-xs text-muted-foreground">
                  기본점수 {categoryRules[0].scoreValue}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {categoryRules.map((rule) => (
                <RuleKeywordChip key={rule.id} rule={rule} />
              ))}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function RuleKeywordChip({ rule }: { rule: RuleRowView }) {
  const [isPending, startTransition] = useTransition()

  function handleToggle() {
    startTransition(() =>
      toggleRule({
        ruleType: rule.ruleType,
        category: rule.category,
        keyword: rule.keyword,
        scoreValue: rule.scoreValue,
        nextIsActive: !rule.isActive,
      })
    )
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        size="sm"
        variant={rule.isActive ? "secondary" : "outline"}
        disabled={isPending}
        onClick={handleToggle}
        className={rule.isActive ? "" : "text-muted-foreground line-through"}
      >
        {rule.keyword}
      </Button>
      {rule.isWorkspaceOwned && (
        <Badge variant="outline" className="text-[10px]">
          커스텀
        </Badge>
      )}
      {rule.isWorkspaceOwned && (
        <button
          type="button"
          className="text-xs text-muted-foreground hover:text-destructive"
          onClick={() => startTransition(() => deleteCustomRule(rule.id))}
          aria-label={`${rule.keyword} 규칙 삭제`}
        >
          ×
        </button>
      )}
    </div>
  )
}

function AddRuleCard() {
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<string | null>(null)

  return (
    <Card>
      <CardHeader>
        <CardTitle>커스텀 규칙 추가</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          action={(formData) =>
            startTransition(async () => {
              const result = await addCustomRule(formData)
              setMessage(result.message)
            })
          }
          className="grid gap-4 sm:grid-cols-2"
        >
          <div className="grid gap-2">
            <Label htmlFor="ruleType">종류</Label>
            <Select
              name="ruleType"
              defaultValue="INCLUDE"
              items={{ INCLUDE: "추천(포함)", EXCLUDE: "제외" }}
            >
              <SelectTrigger id="ruleType">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="INCLUDE">추천(포함)</SelectItem>
                <SelectItem value="EXCLUDE">제외</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="category">카테고리</Label>
            <Input id="category" name="category" placeholder="예: 의료" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="keyword">키워드</Label>
            <Input id="keyword" name="keyword" placeholder="업종명에 포함될 키워드" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="scoreValue">업종 기본점수(추천만 해당, 0~40)</Label>
            <Input id="scoreValue" name="scoreValue" type="number" min={0} max={40} defaultValue={20} />
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={isPending} className="w-full">
              {isPending ? "추가 중..." : "규칙 추가"}
            </Button>
          </div>
          {message && <p className="sm:col-span-2 text-sm text-muted-foreground">{message}</p>}
        </form>
      </CardContent>
    </Card>
  )
}
