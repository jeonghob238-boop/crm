"use client"

import { useCallback, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Upload } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

import type { ColumnMapping, InternalField, NormalizedBusinessRow, ProcessRowsResult } from "./types"
import { analyzeImport, completeImport, uploadNormalizedRows, type UploadProgress } from "./upload-client"
import { useImportWorker } from "./use-import-worker"

const FIELD_LABEL: Record<InternalField, string> = {
  businessName: "업체명",
  industryName: "업종",
  addressRoad: "도로명주소",
  addressLot: "지번주소",
  openedAt: "등록일/개업일",
  phone: "전화번호",
  businessNo: "사업자번호",
  businessStatus: "영업상태",
}

type Step =
  | { name: "idle" }
  | { name: "parsing" }
  | { name: "mapping"; file: File; parseResult: ProcessRowsResult }
  | { name: "preview"; file: File; parseResult: ProcessRowsResult; fileHash: string }
  | { name: "uploading"; progress: UploadProgress }
  | { name: "done"; insertedRows: number; updatedRows: number; errorRows: number }
  | { name: "error"; message: string }

export function ImportWizard() {
  const router = useRouter()
  const { parseFile } = useImportWorker()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>({ name: "idle" })
  const [manualMapping, setManualMapping] = useState<Partial<ColumnMapping>>({})

  const runParse = useCallback(
    async (file: File, manualMapping?: Partial<ColumnMapping>) => {
      setStep({ name: "parsing" })
      try {
        const response = await parseFile(file, manualMapping)
        if (response.type === "ERROR") {
          setStep({ name: "error", message: response.message })
          return
        }

        const { result } = response
        if (result.unmatchedRequiredFields.length > 0) {
          setStep({ name: "mapping", file, parseResult: result })
          return
        }

        setStep({ name: "preview", file, parseResult: result, fileHash: response.fileHash })
      } catch (error) {
        setStep({
          name: "error",
          message: error instanceof Error ? error.message : "파일을 처리하는 중 오류가 발생했습니다.",
        })
      }
    },
    [parseFile]
  )

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    setManualMapping({})
    void runParse(file)
  }

  async function handleUpload() {
    if (step.name !== "preview") return
    const { file, parseResult, fileHash } = step

    try {
      const { importRunId } = await analyzeImport({
        fileName: file.name,
        fileHash,
        totalRows: parseResult.totalDataRows,
      })

      setStep({
        name: "uploading",
        progress: { sentRows: 0, totalRows: parseResult.rows.length, insertedRows: 0, updatedRows: 0 },
      })

      const { insertedRows, updatedRows } = await uploadNormalizedRows(
        importRunId,
        parseResult.rows,
        (progress) => setStep({ name: "uploading", progress })
      )

      await completeImport(importRunId, parseResult.errors.length)

      setStep({ name: "done", insertedRows, updatedRows, errorRows: parseResult.errors.length })
      router.refresh()
    } catch (error) {
      setStep({
        name: "error",
        message: error instanceof Error ? error.message : "업로드 중 오류가 발생했습니다.",
      })
    }
  }

  function reset() {
    setStep({ name: "idle" })
    setManualMapping({})
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>QDB 파일 업로드</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx"
          className="hidden"
          onChange={handleFileChange}
        />

        {step.name === "idle" && (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-10 text-center">
            <Upload className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              QDB에서 내려받은 .csv 또는 .xlsx 파일을 선택하세요. (.xls는 지원하지 않습니다)
            </p>
            <Button onClick={() => fileInputRef.current?.click()}>파일 선택</Button>
          </div>
        )}

        {step.name === "parsing" && (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            파일을 분석하는 중입니다...
          </div>
        )}

        {step.name === "mapping" && (
          <ManualMappingForm
            parseResult={step.parseResult}
            mapping={manualMapping}
            onChange={setManualMapping}
            onConfirm={() => void runParse(step.file, manualMapping)}
            onCancel={reset}
          />
        )}

        {step.name === "preview" && (
          <PreviewPanel result={step.parseResult} onConfirm={handleUpload} onCancel={reset} />
        )}

        {step.name === "uploading" && <UploadProgressPanel progress={step.progress} />}

        {step.name === "done" && (
          <div className="grid gap-3">
            <p className="text-sm">
              업로드가 완료되었습니다. 신규 {step.insertedRows.toLocaleString()}건, 업데이트{" "}
              {step.updatedRows.toLocaleString()}건, 오류 {step.errorRows.toLocaleString()}건.
            </p>
            <Button onClick={reset} className="w-fit">
              다른 파일 업로드
            </Button>
          </div>
        )}

        {step.name === "error" && (
          <div className="grid gap-3">
            <p className="text-sm text-destructive" role="alert">
              {step.message}
            </p>
            <Button variant="outline" onClick={reset} className="w-fit">
              다시 시도
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ManualMappingForm({
  parseResult,
  mapping,
  onChange,
  onConfirm,
  onCancel,
}: {
  parseResult: ProcessRowsResult
  mapping: Partial<ColumnMapping>
  onChange: (mapping: Partial<ColumnMapping>) => void
  onConfirm: () => void
  onCancel: () => void
}) {
  const availableHeaders = parseResult.headerRow
  const allFieldsToShow = parseResult.unmatchedRequiredFields

  const canConfirm = allFieldsToShow.every((field) => Boolean(mapping[field]))

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        일부 필수 컬럼을 자동으로 인식하지 못했습니다. 아래에서 직접 매칭해 주세요.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {allFieldsToShow.map((field) => (
          <div key={field} className="grid gap-2">
            <Label>{FIELD_LABEL[field]}</Label>
            <Select
              value={mapping[field] ?? undefined}
              onValueChange={(value) => onChange({ ...mapping, [field]: value })}
            >
              <SelectTrigger>
                <SelectValue placeholder="컬럼 선택" />
              </SelectTrigger>
              <SelectContent>
                {availableHeaders.map((header) => (
                  <SelectItem key={header} value={header}>
                    {header}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Button onClick={onConfirm} disabled={!canConfirm}>
          매핑 적용
        </Button>
        <Button variant="outline" onClick={onCancel}>
          취소
        </Button>
      </div>
    </div>
  )
}

function PreviewPanel({
  result,
  onConfirm,
  onCancel,
}: {
  result: ProcessRowsResult
  onConfirm: () => void
  onCancel: () => void
}) {
  const manualReviewCount = result.rows.filter(
    (r) => r.isNameMasked || r.isPhoneMasked || r.isAddressMasked
  ).length

  return (
    <div className="grid gap-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="전체 행" value={result.totalDataRows} />
        <Stat label="정상 분석" value={result.rows.length} />
        <Stat label="필수정보 누락 등 오류" value={result.errors.length} />
        <Stat label="마스킹(수동검토 필요)" value={manualReviewCount} />
      </dl>

      <p className="text-xs text-muted-foreground">
        저장을 누르면 서버에서 추천점수·등급을 자동으로 계산합니다. 아래 미리보기는 정규화된 원본
        데이터만 보여줍니다.
      </p>

      <PreviewTable rows={result.rows.slice(0, 20)} />

      <div className="flex gap-2">
        <Button onClick={onConfirm} disabled={result.rows.length === 0}>
          {result.rows.length.toLocaleString()}건 저장
        </Button>
        <Button variant="outline" onClick={onCancel}>
          취소
        </Button>
      </div>
    </div>
  )
}

function PreviewTable({ rows }: { rows: NormalizedBusinessRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>업체명</TableHead>
            <TableHead>업종</TableHead>
            <TableHead>주소</TableHead>
            <TableHead>전화</TableHead>
            <TableHead>등록일</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.sourceRowIndex}>
              <TableCell>
                {row.businessName}
                {row.isNameMasked && (
                  <span className="ml-1 text-xs text-muted-foreground">(마스킹)</span>
                )}
              </TableCell>
              <TableCell>{row.industryName}</TableCell>
              <TableCell className="max-w-64 truncate">{row.addressRaw}</TableCell>
              <TableCell>{row.phoneRaw ?? "-"}</TableCell>
              <TableCell>{row.openedAt}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function UploadProgressPanel({ progress }: { progress: UploadProgress }) {
  const percent =
    progress.totalRows === 0 ? 0 : Math.round((progress.sentRows / progress.totalRows) * 100)

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between text-sm">
        <span>
          {progress.sentRows.toLocaleString()} / {progress.totalRows.toLocaleString()}행 저장 중...
        </span>
        <span>{percent}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full bg-primary transition-all"
          style={{ width: `${percent}%` }}
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        신규 {progress.insertedRows.toLocaleString()}건, 업데이트 {progress.updatedRows.toLocaleString()}건
      </p>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold">{value.toLocaleString()}</dd>
    </div>
  )
}
