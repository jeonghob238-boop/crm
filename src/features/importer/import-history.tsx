import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Database } from "@/types/supabase"

type ImportRun = Database["public"]["Tables"]["import_runs"]["Row"]

const STATUS_LABEL: Record<ImportRun["status"], string> = {
  ANALYZING: "분석 중",
  READY: "준비됨",
  IMPORTING: "업로드 중",
  DONE: "완료",
  FAILED: "실패",
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })
}

/** PRODUCT_SPEC.md 6.3 12단계 "업로드 실행내역 저장"에 대응하는 이력 목록. */
export function ImportHistory({ importRuns }: { importRuns: ImportRun[] }) {
  if (importRuns.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>업로드 이력</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">아직 업로드한 파일이 없습니다.</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>업로드 이력</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>파일명</TableHead>
              <TableHead>상태</TableHead>
              <TableHead>전체</TableHead>
              <TableHead>신규</TableHead>
              <TableHead>업데이트</TableHead>
              <TableHead>오류</TableHead>
              <TableHead>업로드 시각</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {importRuns.map((run) => (
              <TableRow key={run.id}>
                <TableCell className="max-w-64 truncate">{run.file_name}</TableCell>
                <TableCell>
                  <Badge variant={run.status === "DONE" ? "secondary" : "outline"}>
                    {STATUS_LABEL[run.status]}
                  </Badge>
                </TableCell>
                <TableCell>{run.total_rows.toLocaleString()}</TableCell>
                <TableCell>{run.inserted_rows.toLocaleString()}</TableCell>
                <TableCell>{run.updated_rows.toLocaleString()}</TableCell>
                <TableCell>{run.error_rows.toLocaleString()}</TableCell>
                <TableCell>{formatDateTime(run.created_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
