# 엘베타깃 CRM V2

## 공공데이터 기반 신규사업장 발굴 · 모바일 방문영업 · 자동 동선 최적화

**Claude Code 통합 개발명세서 v2.1**  
작성 기준일: 2026-08-26  
기본 영업지역: 부천·인천  
전국 출장지역 예시: 대구·부산  
우선 기기: 갤럭시 모바일 PWA  

> **최상위 제품 원칙: 모든 신규 기능은 항상 모바일 최적화를 먼저 설계·구현·검증한다. PC 화면은 모바일 기능이 완성된 뒤 확장한다.**

---

## 0. 이 문서의 지위와 Claude Code 사용법

이 문서는 기존 `Elevator_Target_CRM_Claude_Code_Spec.md`의 2차 문서다. V2 구현에서는 이 문서가 제품 방향에 관해 우선한다.

가장 큰 변경점은 다음과 같다.

1. QDB 파일 업로드를 핵심 수집 방식에서 제외한다.
2. 공공데이터 API를 통해 신규 인허가·개업 사업장을 매일 자동 수집한다.
3. 전화영업보다 현장 방문영업을 중심에 둔다.
4. 지역을 선택하면 신규사업장 추천과 하루 방문동선을 함께 만든다.
5. PC 관리화면보다 갤럭시 모바일 현장화면을 먼저 설계한다.
6. 콜담당자가 잡은 방문 약속은 자동 동선의 고정 시간으로 반영한다.
7. AI 채팅에서 지역·업체 수·조건을 말하면 실제 DB에서 업체를 추천하고, 확인한 목록으로 최적 동선을 만든다.

### 0.1 프로젝트에 넣는 위치

권장 방식은 이 파일을 프로젝트 루트의 `CLAUDE.md`로 복사하거나, 기존 `CLAUDE.md`가 있으면 아래처럼 연결하는 것이다.

```md
## 제품 명세

`docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md`를 먼저 전체 읽고 구현한다.
제품 요구사항은 해당 문서를 기준으로 한다.
```

### 0.2 Claude Code의 첫 행동

Claude Code는 코드를 작성하기 전에 반드시 다음을 수행한다.

1. 프로젝트 루트의 `CLAUDE.md`, `README`, 패키지 설정, DB 스키마, 기존 테스트를 읽는다.
2. 기존 앱·AWS·DB·로그인·배포 구조가 있으면 재사용 범위를 먼저 정리한다.
3. API 키 파일은 **파일명과 위치만 확인**하고, 키 값을 터미널·문서·커밋·로그에 출력하지 않는다.
4. 아래 Phase 0의 진단 결과를 `docs/implementation-status.md`에 기록한다.
5. 한 번에 하나의 bounded task만 구현한다.
6. 각 Phase마다 lint, typecheck, test, build를 통과시킨다.

### 0.3 기존 코드 우선 원칙

- 이미 작동하는 프로젝트가 있으면 전면 재작성하지 않는다.
- 기존 AWS 인프라가 있으면 안전하게 확장한다.
- 기존 MySQL에 운영 데이터가 있으면 MySQL을 유지하고 필요한 테이블·인덱스만 추가한다.
- 신규 프로젝트이거나 기존 DB가 비어 있을 때만 기본안인 Supabase Postgres를 채택한다.
- 화면 컴포넌트와 데이터 접근 계층을 분리해 DB 선택이 UI에 직접 새지 않게 한다.
- 사용자 변경사항과 관계없는 파일은 수정하지 않는다.

---

## 1. 제품 한 문장 정의

사용자가 부천·인천 또는 전국 출장지역을 선택하면 공공 API에서 최근 개업 사업장을 찾아 아파트 엘리베이터 광고에 적합한 업종만 점수화하고, 방문 약속과 이동시간을 반영해 모바일에서 바로 실행할 수 있는 최적 방문동선을 만드는 내부 영업 CRM이다.

### 1.1 제품 목표

- 매일 새로 생긴 사업장을 사람이 파일로 받지 않아도 자동 발견한다.
- 음식점 등 광고 적합도가 낮은 업종은 기본적으로 숨긴다.
- 개업일이 가까울수록 먼저 추천한다.
- 전화번호가 없어도 방문가치가 높은 업체는 추천한다.
- 검색부터 길찾기, 방문결과 기록까지 휴대폰 한 대로 처리한다.
- PC와 모바일이 같은 데이터를 실시간으로 사용한다.
- 부천·인천 일상영업과 대구·부산 출장영업을 동일한 방식으로 지원한다.

### 1.2 MVP에서 하지 않는 것

- 네이버지도·구글지도·카카오맵 화면을 크롤링하지 않는다.
- 공개 API가 제공하지 않는 대표자 개인 연락처를 수집하지 않는다.
- 완전 자동 전화발신, 자동 문자발송, 자동 계약을 하지 않는다.
- 음식점을 핵심 추천대상에 넣지 않는다.
- MVP에서 30곳 이상 또는 여러 영업사원의 차량배차 문제를 풀지 않는다.
- 카카오내비에 10개 방문지를 한 번에 억지로 전달하지 않는다.
- API 수집일을 개업일로 오인하지 않는다.
- API 키를 `NEXT_PUBLIC_*` 변수나 브라우저 번들에 넣지 않는다.

---

## 2. 사용자와 실제 운영 방식

### 2.1 역할

| 역할 | 기본 기기 | 주요 업무 |
|---|---|---|
| 관리자·현장영업 `ADMIN/FIELD` | 갤럭시 모바일 + PC | 신규추천 확인, 오늘 동선 실행, 방문결과, 견적·계약, 규칙·API 관리 |
| 콜담당자 `CALLER` | PC 중심 + 모바일 보조 | 전화상담, 관심도 기록, 방문약속 등록, 수신거부 처리 |

초기 사용자는 2명이지만 처음부터 `workspace`와 `workspace_members`를 적용한다.

### 2.2 핵심 운영 흐름

```mermaid
flowchart TD
    A["매일 새벽 공공 API 수집"] --> B["원본 보존·정규화·중복제거"]
    B --> C["진짜 신규 개업 판정"]
    C --> D["음식점·부적합 업종 제외"]
    D --> E["신규성·업종·데이터 품질 점수"]
    E --> F["부천·인천 또는 출장지역 검색"]
    F --> G["직접 방문 후보 선택"]
    F --> H["콜담당자 전화상담"]
    H --> I["방문약속 등록"]
    G --> J["약속시간 포함 자동 동선 생성"]
    I --> J
    J --> K["모바일에서 한 곳씩 카카오내비 실행"]
    K --> L["방문결과 1탭 기록"]
    L --> M["남은 동선 자동 재계산"]
    M --> N["PC·모바일 실시간 동기화"]
```

### 2.3 방문 우선 원칙

- 방문이 주 업무이고 전화는 방문 성공률을 높이는 보조 채널이다.
- `전화번호 없음`은 추천 제외 조건이 아니다.
- 개업 14일 이내의 고적합 업체는 전화번호가 없어도 즉시방문 후보가 될 수 있다.
- 콜담당자가 잡은 약속은 경로계산에서 반드시 지켜야 하는 고정 시간창이다.
- 방문거절, 폐업확인, 주소오류, 방문금지는 다음 추천과 동선에서 즉시 제외한다.

---

## 3. 제품 범위와 우선순위

### 3.1 MVP 필수 기능

- 이메일 로그인과 역할별 권한
- 공공데이터 API 키 서버 보관과 연결진단
- 공공 API 커넥터 구조
- 매일 자동수집과 최근 7일 재조회
- 원본 응답 보존, 정규화, 중복제거
- 실제 인허가일·개업일 기반 신규 판정
- 신규 14일·30일·90일·180일 필터
- 업종 자동 제외와 엘리베이터 광고 적합도 점수
- 추천이유와 데이터 출처 표시
- 부천·인천 기본지역과 전국 시도·시군구 검색
- 주소 지오코딩과 지도 좌표 캐시
- 방문후보 선택과 하루 동선 자동생성
- AI 채팅을 통한 자연어 지역검색·업체 5곳 추천·목록 확인
- AI 추천목록에서 선택·제외·교체 후 최적 동선 생성
- 약속시간·근무시간·방문소요시간 반영
- 카카오내비를 다음 방문지 단위로 실행
- 방문결과 빠른 기록과 남은 경로 재계산
- PC·모바일 동일 계정·동일 DB·실시간 동기화
- 갤럭시 홈 화면 설치형 PWA
- 오프라인 조회와 변경 대기열
- 콜 기록, 방문약속, 메모, 수신거부
- 감사로그와 데이터 출처·수집시각 표시

### 3.2 후속 기능

- QDB·CSV 수동 업로드 백업
- 여러 영업사원 동시 배차
- 하루 30곳 이상 OR-Tools 최적화
- 아파트 광고매체 재고·단가와 후보업체 연결
- 견적서 PDF·전자서명
- 자동 문자·알림톡
- AI 통화요약
- 성과학습 기반 추천가중치 자동조정

---

## 4. 기술 아키텍처

### 4.1 기본 신규 프로젝트안

| 영역 | 기술 |
|---|---|
| 앱 | Next.js App Router + TypeScript |
| UI | Tailwind CSS + shadcn/ui + Lucide |
| 폼·검증 | React Hook Form + Zod |
| 서버 상태 | TanStack Query |
| DB·인증·실시간 | Supabase Postgres + Auth + Realtime + RLS |
| 스케줄 | Vercel Cron 또는 기존 AWS EventBridge |
| 수집 작업 | Next.js Route Handler 또는 기존 AWS Lambda |
| 오프라인 | IndexedDB + `idb` |
| 지도 좌표 | Kakao Local REST API |
| 이동시간 | Kakao Mobility 길찾기 API |
| 내비 실행 | Kakao Navi JavaScript SDK/딥링크 |
| 테스트 | Vitest + Testing Library + Playwright |
| 관측성 | 구조화 로그 + sync run 대시보드 |

### 4.2 기존 AWS·MySQL 프로젝트안

기존 프로젝트가 AWS와 MySQL을 사용 중이면 아래 구조를 우선한다.

```text
Mobile PWA / PC Web
        |
Existing App API
        |
Service Layer
  |           |             |
MySQL      Public API    Route Engine
Repository Connectors    + Kakao APIs
        |
EventBridge -> Lambda/Worker -> daily collection
```

다음 조건을 모두 만족하면 MySQL을 유지한다.

- 기존 운영데이터가 존재한다.
- 마이그레이션 위험이 이득보다 크다.
- 공간검색은 위도·경도 인덱스 또는 bounding box 조회로 충족 가능하다.
- 실시간 동기화를 WebSocket/SSE 또는 짧은 polling으로 구현할 수 있다.

Supabase로 바꾸는 것 자체를 Phase 목표로 삼지 않는다.

### 4.3 계층 분리

```ts
export interface BusinessRepository {
  upsertFromSource(input: NormalizedBusinessRecord): Promise<UpsertResult>;
  search(input: BusinessSearchInput): Promise<BusinessSearchResult>;
  findById(id: string): Promise<Business | null>;
  updateVisitResult(input: VisitResultInput): Promise<void>;
}

export interface PublicDataConnector {
  sourceCode: string;
  fetchPage(input: ConnectorFetchInput): Promise<RawPage>;
  normalize(raw: unknown): NormalizedBusinessRecord[];
}

export interface TravelTimeProvider {
  getMatrix(points: GeoPoint[]): Promise<TravelTimeMatrix>;
}
```

UI는 Supabase SDK나 MySQL 쿼리를 직접 호출하지 않고 서버 API와 서비스 계층을 통한다.

---

## 5. API 키 파일과 비밀정보 처리

**공공데이터 APIKEY 파일은 현재 프로젝트 폴더 안에 존재한다.** 이것은 확정 전제다. Claude Code는 사용자에게 새 키를 다시 요구하지 말고, 현재 폴더의 APIKEY 파일을 찾아 서버 전용 환경변수에 안전하게 연결한다. 단, 키의 실제 값은 어떤 출력에도 노출하지 않는다.

### 5.1 절대 규칙

- `cat`, `sed`, `grep`, `printenv`, 디버거로 키 원문을 화면에 출력하지 않는다.
- 키를 이 문서, README, 예제 코드, 테스트 fixture, 스크린샷, 로그에 넣지 않는다.
- 클라이언트 변수 `NEXT_PUBLIC_*`로 만들지 않는다.
- Git에 이미 올라갔는지 확인하고, 추적 중이면 값 출력 없이 사용자에게 즉시 알린다.
- 키 유무 확인 로그는 `configured: true/false`, `last4`도 표시하지 않는다.
- 서버 오류 응답에 요청 URL 전체를 남기지 않는다. 쿼리의 `serviceKey`를 제거한다.

### 5.2 안전한 탐색 순서

내용을 출력하지 않고 파일명만 확인한다.

```bash
find . -maxdepth 3 -type f \
  \( -name '.env' -o -name '.env.local' -o -name '.env.production.local' \
     -o -iname '*public*data*key*' -o -iname '*api*key*' \) \
  -not -path './node_modules/*' -print
```

파일명 차이 또는 접근권한 때문에 APIKEY 파일을 자동으로 찾지 못한 경우에도 임의 값을 만들거나 새 키를 발급받으라고 하지 않는다. 현재 프로젝트 폴더에 파일이 존재한다는 전제를 유지하고 파일명·권한만 사용자에게 확인받는다.

```text
현재 프로젝트 폴더에 있는 공공데이터 APIKEY 파일을 자동으로 식별하지 못했습니다.
키 값은 보내지 말고 파일명과 위치만 확인해 주세요.
```

### 5.3 표준 환경변수

```dotenv
# 서버 전용. 예시 값을 저장소에 커밋하지 않는다.
PUBLIC_DATA_SERVICE_KEY_DECODED=
PUBLIC_DATA_SERVICE_KEY_ENCODED=

KAKAO_REST_API_KEY=
NEXT_PUBLIC_KAKAO_JAVASCRIPT_KEY=

CRON_SECRET=
DATABASE_URL=
NEXT_PUBLIC_APP_URL=

# 실제 생성형 AI를 연결할 때만 사용하는 서버 전용 값
AI_PROVIDER=
AI_MODEL=
AI_API_KEY=
```

- 공공데이터포털이 제공하는 일반키와 URL 인코딩키를 혼동하지 않는다.
- 기본 구현은 `PUBLIC_DATA_SERVICE_KEY_DECODED`와 `URLSearchParams`를 사용해 한 번만 인코딩한다.
- 제공 파일이 인코딩키만 담고 있으면 `PUBLIC_DATA_SERVICE_KEY_ENCODED` 전용 요청 빌더를 사용해 이중 인코딩을 막는다.
- 어떤 환경변수를 선택했는지는 기록하되 값은 기록하지 않는다.
- 현재 폴더의 `APIKEY`는 공공데이터 수집용이다. AI 모델 API 키와 같은 키라고 가정하지 않는다.
- `AI_API_KEY`가 없더라도 규칙 기반 자연어 명령과 빠른 선택 버튼으로 핵심 추천·동선 기능이 작동해야 한다.

### 5.4 `.gitignore`

```gitignore
.env
.env.local
.env.*.local
secrets/
*.secret
*api-key*.txt
*apikey*.txt
```

`.env.example`에는 변수 이름만 둔다.

### 5.5 연결진단

관리자 전용 `GET /api/admin/diagnostics/public-data`는 다음 정보만 반환한다.

```json
{
  "configured": true,
  "source": "LOCALDATA",
  "reachable": true,
  "statusCode": 200,
  "checkedAt": "2026-08-26T00:00:00.000Z",
  "message": "정상 연결"
}
```

키, 요청 쿼리 전체, 원본 인증 오류 본문은 반환하지 않는다.

---

## 6. 공공데이터 소스 전략

하나의 API가 전국 모든 신규사업장을 완벽하게 제공한다고 가정하지 않는다. 출처별 커넥터를 만들고 결과를 통합한다.

### 6.1 1차 소스

| 소스 | 목적 | 주요 대상 | 주의점 |
|---|---|---|---|
| 지방행정인허가데이터개방 LOCALDATA | 지역별 인허가·영업상태·주소·인허가일 수집 | 체육, 미용, 숙박, 문화, 생활서비스 등 | 변경자료가 신규처럼 보일 수 있어 인허가일과 변경일 분리 |
| 건강보험심사평가원 병원·약국 정보 | 병원·의원·치과·한의원·약국 보강 | 의료기관 | 데이터 기준월·갱신주기와 실제 개업일 구분 |
| 시도교육청 학원·교습소 API | 학원·교습소 보강 | 교육 | 교육청별 제공항목과 API가 다를 수 있어 커넥터 분리 |

### 6.2 보조·검증 소스

| 소스 | 용도 | 제한 |
|---|---|---|
| 국세청 사업자등록 상태조회 | 이미 확보한 사업자번호의 계속·휴업·폐업 검증 | 신규 사업자 전체를 검색하는 발견 API로 사용하지 않음 |
| 수동 CSV/QDB | 누락지역 긴급 보완 | MVP 핵심 수집경로 아님 |

### 6.3 소스 커버리지 표시

앱은 `전국 모든 신규사업장`이라고 과장하지 않는다. 지역·업종별로 다음을 표시한다.

- 마지막 성공 수집시각
- 마지막 조회기간
- 수집 소스
- 응답 건수와 신규·갱신·중복 건수
- 해당 지역 커버리지 상태: `정상`, `일부`, `미지원`, `오류`
- 개업일 신뢰도: `HIGH`, `MEDIUM`, `LOW`

### 6.4 금지 수집 방식

- 네이버·카카오·구글 지도 결과 HTML 크롤링
- 로그인 우회나 CAPTCHA 우회
- 이용약관 또는 호출한도를 무시한 병렬요청
- 대표자 개인 휴대전화 추정·구매·결합

---

## 7. 수집 파이프라인

### 7.1 스케줄

- 기본 실행: 매일 오전 04:30 KST
- 재시도: 05:30 KST, 실패한 커넥터만
- 매일 조회 범위: 오늘 기준 `D-7`부터 오늘까지
- 매주 일요일: 최근 90일 상태 재검증
- 수집시각은 UTC로 저장하고 화면에서 KST로 표시한다.

최근 7일을 반복 조회하는 이유는 공공데이터 반영 지연, 뒤늦은 수정, 일시적인 API 실패를 흡수하기 위해서다.

### 7.2 처리 단계

```text
schedule
 -> connector.fetchPage
 -> raw payload checksum 저장
 -> schema validation
 -> normalize
 -> source record upsert
 -> business identity matching
 -> true-new classification
 -> category mapping
 -> exclusion/scoring
 -> geocoding queue
 -> recommendation cache invalidation
 -> sync run summary
```

### 7.3 페이지 처리

- 한 페이지 성공 후 cursor/page를 `source_sync_runs.checkpoint`에 저장한다.
- 중간 실패 시 처음부터 중복 생성하지 말고 마지막 checkpoint부터 재개한다.
- `429`는 `Retry-After`를 따르고 지수 백오프와 jitter를 적용한다.
- `5xx`와 네트워크 오류는 제한된 횟수만 재시도한다.
- `4xx` 인증·파라미터 오류는 무한 재시도하지 않고 관리자 경고를 만든다.
- 원본 XML과 JSON을 내부 표준 객체로 변환한 뒤 Zod로 검증한다.
- 하나의 잘못된 행 때문에 전체 페이지를 폐기하지 말고 quarantine에 저장한다.

### 7.4 표준 정규화 모델

```ts
export type NormalizedBusinessRecord = {
  sourceCode: string;
  sourceRecordId: string;
  sourceUpdatedAt: string | null;

  businessName: string;
  normalizedBusinessName: string;
  categoryRaw: string | null;
  categoryCode: string | null;
  statusRaw: string | null;
  operationStatus: "OPEN" | "SUSPENDED" | "CLOSED" | "UNKNOWN";

  permitNumber: string | null;
  businessNumberHash: string | null;
  permitDate: string | null;
  openedAt: string | null;
  closedAt: string | null;

  roadAddress: string | null;
  lotAddress: string | null;
  normalizedAddress: string | null;
  sido: string | null;
  sigungu: string | null;
  eupmyeondong: string | null;

  publicPhone: string | null;
  rawPayloadChecksum: string;
  collectedAt: string;
};
```

### 7.5 개인정보 최소화

- 사업자번호 원문이 꼭 필요하지 않으면 단방향 hash만 저장한다.
- 공개된 사업장 대표전화만 저장한다.
- 원본 payload 보존기간은 기본 180일로 제한한다.
- 영업 활동 이력은 별도 보존정책을 적용한다.

---

## 8. ‘진짜 신규사업장’ 판정

신규 판정은 이 제품의 핵심이며 단순히 `오늘 API에서 처음 봄`으로 처리하면 안 된다.

### 8.1 반드시 분리할 날짜

| 필드 | 의미 |
|---|---|
| `opened_at` | 실제 개업일 또는 영업개시일 |
| `permit_date` | 인허가일·등록일 |
| `first_seen_at` | 우리 시스템이 최초 수집한 시각 |
| `source_updated_at` | 원천기관이 자료를 변경한 시각 |
| `last_seen_at` | 우리 시스템이 마지막으로 확인한 시각 |

### 8.2 기준 날짜 선택

```ts
function chooseBusinessStartDate(record: NormalizedBusinessRecord) {
  if (isValidPastDate(record.openedAt)) {
    return { date: record.openedAt, basis: "OPENED_AT", confidence: "HIGH" };
  }

  if (isValidPastDate(record.permitDate)) {
    return { date: record.permitDate, basis: "PERMIT_DATE", confidence: "MEDIUM" };
  }

  return { date: null, basis: "UNKNOWN", confidence: "LOW" };
}
```

- 미래 날짜, 비정상 날짜, 지나치게 오래된 변경일은 신규 기준으로 쓰지 않는다.
- `first_seen_at`만 있는 업체는 `발견 신규`로 따로 표시하고 `개업 신규`라고 부르지 않는다.
- 주소·상호·전화 변경은 새 업체가 아니라 갱신 이벤트다.
- 폐업 후 동일 인허가번호로 재개업한 자료는 소스 규칙에 따라 새 lifecycle인지 판단한다.

### 8.3 신규 구간

| 등급 | 실제 개업·인허가 경과일 | 기본 처리 |
|---|---:|---|
| `S` | 0~14일 | 즉시방문 최우선 |
| `A` | 15~30일 | 당주 방문 |
| `B` | 31~90일 | 기본 추천 |
| `C` | 91~180일 | 후보 부족 시 표시 |
| `OLD` | 181일 이상 | 기본 숨김 |
| `UNKNOWN` | 기준 날짜 없음 | 신규목록과 분리 |

기본 검색범위는 최근 90일이며 사용자가 180일까지 넓힐 수 있다.

### 8.4 동일 업체 판정 우선순위

1. 같은 소스의 `source_record_id`
2. 같은 인허가번호 + 같은 인허가 종류
3. 사업자번호 hash
4. 정규화 상호 + 도로명주소 건물번호 + 전화번호
5. 정규화 상호 + 좌표 30m 이내 + 유사업종

4~5번은 자동병합 전 confidence를 계산한다. 확신이 낮으면 `duplicate_review_queue`로 보낸다.

### 8.5 신규 판정 테스트 예시

- 2025년에 개업한 업체가 오늘 전화번호만 바뀜: 신규 아님
- 어제 인허가되고 오늘 처음 수집됨: S급 신규
- 오늘 처음 수집됐지만 인허가일이 2022년: 기존 업체, 신규 아님
- 개업일 없음, 인허가일 10일 전: S급, 신뢰도 MEDIUM
- 날짜 둘 다 없음: UNKNOWN 목록
- 동일 인허가번호를 7일 재조회: 한 업체만 유지

---

## 9. 업종 선별과 제외

### 9.1 추천 철학

아파트 엘리베이터 광고는 일정 반경의 거주민, 가족, 학부모, 건강·생활 수요와 반복적으로 만나는 업종에 유리하다. 단순히 신규라는 이유만으로 모두 추천하지 않는다.

### 9.2 우선 추천 업종

| 우선도 | 업종군 | 추천 이유 예시 |
|---|---|---|
| 매우 높음 | 치과, 한의원, 피부과, 안과, 정형외과, 소아청소년과, 이비인후과, 건강검진 | 지역거주민 수요, 신뢰 형성, 반복 방문 |
| 매우 높음 | 입시·보습·영어·수학·코딩·미술·음악·학원 | 학부모 타깃, 생활권 반경, 개원 초기 모집 |
| 높음 | 필라테스, PT, 헬스, 요가, 수영, 체육도장 | 회원권 모집, 근거리 반복수요 |
| 높음 | 피부관리, 산후관리, 두피·탈모, 네일, 고급 미용 | 상권·타깃에 따라 지역광고 효과 |
| 높음 | 재활·심리·언어·발달센터, 방문요양, 주간보호 | 가족 의사결정, 지역 신뢰 필요 |
| 중상 | 세무·법무·노무·부동산, 인테리어, 이사, 청소, 방역 | 주거생활과 직접 연결 |
| 조건부 | 자동차 정비·세차, 반려동물 병원·미용, 사진관 | 생활권과 객단가·반복성 조건 확인 |

정확한 법정 업종코드는 `recommendation_rules`에서 운영자가 수정할 수 있게 한다.

### 9.3 기본 제외 업종

- 일반 음식점, 휴게음식점, 주점, 포장마차, 배달전문점
- 유흥·단란주점, 성인오락, 사행성 업종
- 도매·제조·창고 등 B2B 중심이고 주민 방문수요가 낮은 업종
- 주소가 공장·산업단지이고 소비자 방문형이 아닌 사업장
- 폐업·휴업·영업정지 상태
- 수신거부, 방문금지, 법적 분쟁 표시 업체
- 주소 미상이고 보완 가능성이 낮은 업체

음식점 자료는 원본 수집단계에서 삭제하지 않고 `excluded_reason = FOOD_SERVICE`로 보존할 수 있으나 기본 화면과 동선에서는 제외한다.

### 9.4 조건부 제외

- 미용실 전체를 자동 제외하지 않는다. 객단가·전문성·신규성에 따라 조건부 추천한다.
- 부동산은 지역·신규입주·광고권역과 맞을 때만 추천한다.
- 전화번호가 없다는 이유로 제외하지 않는다.
- 같은 프랜차이즈라도 지점별 신규개업은 별도 사업장으로 취급할 수 있다.

---

## 10. 추천점수

### 10.1 100점 모델

| 항목 | 배점 | 내용 |
|---|---:|---|
| 신규성 | 35 | 개업·인허가 후 경과일과 날짜 신뢰도 |
| 업종 적합도 | 30 | 엘리베이터 광고 적합 업종과 주민수요 |
| 동선 적합도 | 15 | 현재 선택지역·기존 경로와의 추가 이동시간 |
| 주소·좌표 품질 | 10 | 방문 가능한 상세주소와 지오코딩 신뢰도 |
| 연락 가능성 | 5 | 공개 사업장 전화번호 유무 |
| 출처·데이터 품질 | 5 | 소스 신뢰도, 상태, 중복·오류 여부 |
| 합계 | 100 | |

### 10.2 신규성 점수

```ts
function freshnessScore(ageDays: number | null, confidence: DateConfidence) {
  if (ageDays === null) return 0;

  const base =
    ageDays <= 14 ? 35 :
    ageDays <= 30 ? 30 :
    ageDays <= 60 ? 23 :
    ageDays <= 90 ? 17 :
    ageDays <= 180 ? 8 : 0;

  const factor = confidence === "HIGH" ? 1 : confidence === "MEDIUM" ? 0.9 : 0.6;
  return Math.round(base * factor);
}
```

### 10.3 업종 적합도 예시

- 의료·교육 핵심업종: 26~30
- 운동·고객관리형 뷰티·돌봄: 22~28
- 주거생활 전문서비스: 18~24
- 조건부 업종: 10~20
- 음식·유흥·폐업: 점수계산 전에 제외

### 10.4 동선 점수

동선점수는 지역 검색 단계의 임시점수와 경로 생성 단계의 실제점수를 나눈다.

- 검색단계: 선택한 행정구역·중심점·반경과의 거리
- 경로단계: 기존 경로에 삽입했을 때 증가하는 실제 이동시간
- 경로 확정 후 추천점수를 다시 표시한다.

### 10.5 등급

| 점수 | 등급 | 기본 행동 |
|---:|---|---|
| 85~100 | A+ | 오늘 또는 다음 영업일 방문 |
| 70~84 | A | 우선방문 |
| 55~69 | B | 동선이 맞으면 방문 |
| 40~54 | C | 후보 부족 시 표시 |
| 0~39 | D | 기본 숨김 |

전화번호가 없어 최대 5점을 잃더라도 신규성과 업종이 좋으면 A급이 가능해야 한다.

### 10.6 추천이유

점수만 보여주지 말고 최대 3개의 사람이 이해할 수 있는 이유를 제공한다.

```text
개업 9일째 · 치과 업종 · 오늘 경로에서 6분 추가
```

```text
인허가 24일째 · 보습학원 · 전화번호 없음, 바로 방문 추천
```

추천이유는 생성형 AI 없이 규칙 기반 템플릿으로 먼저 구현한다.

### 10.7 현장 평가 학습용 정보

각 영업사원이 업체마다 다음을 남길 수 있게 한다.

- 현장 적합도 1~5점
- 짧은 메모
- 실제 업종 일치 여부
- 광고 가능성: 높음·보통·낮음

조직 평균과 최근 현장평가는 추천이유에 표시하되 MVP에서는 자동가중치 변경에 사용하지 않는다.

---

## 11. 지역 검색

### 11.1 기본값

- UI에서 `전체업체 · 인천·부천 주무대`처럼 여러 지역을 한 이름으로 묶어 표시하지 않는다.
- 1차 지역을 `부천 / 인천 / 서울 / 경기 / 부산 / 대구 / 전국`처럼 명확히 분리한다.
- 1차 지역을 누르면 반드시 해당 지역의 구·군 선택단계를 보여준다.
- 기본 첫 선택은 `부천`으로 둘 수 있지만 화면에 `주무대`라고 표시하지 않는다.
- 최근 사용지역은 `부천 원미구`, `인천 남동구`처럼 구·군까지 포함해 최대 5개 표시한다.
- 대구·부산 등 출장지역도 동일한 1차 지역 → 구·군 구조를 사용한다.
- 내부 조회는 표시문자열이 아니라 공식 행정구역 코드로 수행한다.

### 11.1.1 모바일 1차 지역 탭

```text
[부천] [인천] [서울] [경기] [부산] [대구] [전국]
```

- 가로 chip 목록은 한 줄 scroll을 허용하되 현재 선택지역이 첫 화면에 보이게 한다.
- `부천`, `인천`, `서울`을 각각 독립된 선택값으로 취급한다.
- `경기`에는 부천 이외 시·군을 표시한다. 검색 중복을 막기 위해 내부적으로 같은 행정구역 코드를 재사용한다.
- 최근 선택한 광역지역을 다음 실행 때 복원한다.

### 11.1.2 2차 구·군 선택

부천:

```text
[부천 전체] [원미구] [소사구] [오정구]
```

인천:

```text
[인천 전체] [중구] [동구] [미추홀구] [연수구] [남동구]
[부평구] [계양구] [서구] [강화군] [옹진군]
```

서울:

```text
[서울 전체] [종로구] [중구] [용산구] [성동구] [광진구]
[동대문구] [중랑구] [성북구] [강북구] [도봉구] [노원구]
[은평구] [서대문구] [마포구] [양천구] [강서구] [구로구]
[금천구] [영등포구] [동작구] [관악구] [서초구] [강남구]
[송파구] [강동구]
```

부산·대구·경기 기타 지역도 하드코딩된 임의 목록이 아니라 `administrative_regions`의 현재 활성 구·군을 표시한다.

### 11.1.3 선택 결과 표시

상단 sticky header와 검색결과 제목에 현재 범위를 항상 표시한다.

```text
신규사업장 · 부천 > 원미구
최근 90일 · A/B등급 · 42곳
```

```text
신규사업장 · 인천 > 남동구
최근 30일 · 의료/학원 · 18곳
```

- `전체업체`라는 제목만 단독으로 사용하지 않는다.
- 선택지역이 없는 상태에서 전국 자료를 한 번에 불러오지 않는다.
- 전국 검색은 사용자가 `전국`을 명시적으로 선택했을 때만 실행한다.
- 지역을 변경하면 기존 업체 선택목록을 유지할지 묻거나 명확히 초기화한다.

### 11.1.4 지역 선택 bottom sheet

모바일에서는 좁은 select box 여러 개보다 전체폭 bottom sheet를 사용한다.

```text
┌────────────────────────────┐
│ 지역 선택              ×  │
├────────────────────────────┤
│ [부천] [인천] [서울]       │
│ [경기] [부산] [대구] [전국]│
├────────────────────────────┤
│ 부천                       │
│ [전체] [원미구]            │
│ [소사구] [오정구]          │
├────────────────────────────┤
│ 최근 선택                  │
│ 원미구 · 남동구 · 강서구   │
├────────────────────────────┤
│ [ 부천 원미구 적용하기 ]   │
└────────────────────────────┘
```

적용 버튼에는 `부천 원미구 적용하기`처럼 완성된 지역명을 표시한다.

### 11.2 검색 입력

```ts
export type RegionalSearchInput = {
  metroRegionCode: string;
  districtRegionCode?: string;
  displayRegionPath: string[];
  sido: string;
  sigungu?: string;
  eupmyeondong?: string;
  center?: { lat: number; lng: number };
  radiusKm?: number;
  openedWithinDays: 14 | 30 | 90 | 180;
  grades: Array<"A_PLUS" | "A" | "B" | "C">;
  categoryCodes?: string[];
  phone: "ANY" | "HAS_PHONE" | "NO_PHONE";
  excludeVisitedWithinDays?: number;
};
```

문자열 `중구`, `서구`만 저장하면 서울·인천·부산 사이에 충돌하므로 반드시 상위 지역코드와 함께 저장한다.

### 11.3 검색결과 카드

모바일 카드에 반드시 표시한다.

- 신규 `D+9` 또는 `개업 9일`
- 업체명과 업종
- A+/A/B 등급과 총점
- 추천이유
- 도로명주소
- 전화번호 유무
- 데이터 출처와 마지막 확인일
- `후보담기`, `전화`, `상세` 버튼

PC 표에는 같은 정보와 필터·일괄선택을 제공한다.

---

## 12. 자동 동선 최적화

### 12.1 사용자가 입력할 값

- 영업일
- 지역 또는 검색결과
- 출발지: 현재위치, 집, 사무실, 직접입력
- 종료지: 출발지와 동일 또는 직접입력
- 근무 시작·종료시간
- 점심시간 선택
- 업체당 예상 방문시간: 기본 20분
- 최대 방문수: 5·8·10·12곳
- 신규 범위와 최소 추천등급
- 이미 확정된 방문약속

### 12.2 고정 제약과 선호

고정 제약은 위반하면 안 된다.

- 방문약속의 시작시간 또는 허용 시간창
- 근무 종료시간
- 방문금지·폐업·주소오류 제외
- 좌표가 없는 업체 제외 또는 지오코딩 성공 후 포함

선호는 상황에 따라 점수로 최적화한다.

- A+와 신규 14일 이내를 우선
- 총 이동시간 최소화
- 선택지역 밖 이탈 최소화
- 전화약속 사이의 빈 시간을 가까운 즉시방문으로 채움
- 같은 건물·인접 블록 업체를 묶음

### 12.3 최적화 목적함수

```text
maximize
  방문후보 추천가치 합계
  - 총 이동시간 패널티
  - 경로 이탈 패널티
  - 대기시간 패널티
  - 근무시간 초과 패널티

subject to
  모든 고정 약속 시간창 충족
  방문 수 <= 사용자 최대 방문 수
  종료시간 이전 종료
```

약속 지각에는 사실상 무한대 패널티를 주어 실행가능하지 않은 경로를 결과로 내지 않는다.

### 12.4 MVP 경로 알고리즘

MVP는 1명, 5~12개 방문지를 대상으로 TypeScript에서 구현한다.

1. 행정구역·거리로 후보를 최대 `최대 방문수 × 4`개까지 압축한다.
2. Kakao Mobility로 출발지·후보·종료지의 이동시간을 요청한다.
3. 고정 약속을 시간순으로 경로 골격에 배치한다.
4. 약속 전후 빈 구간에 `추천가치 / 추가이동분`이 높은 후보를 삽입한다.
5. nearest insertion 결과에 `2-opt`, relocate, swap을 적용한다.
6. 모든 변경마다 약속시간·종료시간을 다시 검증한다.
7. 동일 점수면 신규성이 높은 업체를 먼저 둔다.

외부 API가 한 번에 완전한 NxN matrix를 제공하지 않으면 호출한도 내에서 필요한 origin-destination 쌍만 묶어 요청하고 `travel_time_cache`에 저장한다.

### 12.5 캐시

- 지오코딩 결과: 주소가 바뀔 때까지 재사용
- 이동시간: 출발좌표, 도착좌표, 시간대 bucket, 옵션을 key로 저장
- 이동시간 TTL: 기본 24시간
- 실패 응답은 짧은 TTL을 사용
- 캐시를 사용해도 경로 생성시각을 화면에 표시

### 12.6 API 장애 fallback

Kakao 이동시간 API 장애 시 직선거리 기반 임시 정렬은 가능하지만 화면에 반드시 다음을 표시한다.

```text
실시간 도로 이동시간을 불러오지 못해 거리 기준 임시 동선입니다.
```

고정 약속이 있는 날은 부정확한 fallback 경로를 `최적 동선`이라고 표시하지 않는다.

### 12.7 카카오내비 실행 방식

카카오내비가 허용하는 경유지 수 제한 때문에 앱이 10곳 전체를 한 번에 내비로 넘기지 않는다.

```text
앱에서 전체 방문순서 계산
 -> 1번 목적지만 카카오내비 실행
 -> 도착 후 앱 복귀
 -> 방문결과 저장
 -> 다음 목적지 실행
```

필수 버튼은 다음과 같다.

- `다음 목적지 내비`
- `전화`
- `주소 복사`
- `도착`
- `건너뛰기`
- `새 약속 추가`
- `남은 동선 다시 계산`

### 12.8 재계산 조건

- 방문 완료
- 업체 부재 또는 거절
- 현장 체류시간이 예상보다 10분 이상 차이
- 새 방문약속 추가
- 현재 위치가 기존 경로에서 크게 벗어남
- 사용자가 수동으로 순서를 변경

재계산 전 기존 완료 방문은 고정하고 남은 곳만 대상으로 한다.

### 12.9 2단계 확장

다음 중 하나가 필요해질 때 managed OR-Tools 서비스 도입을 검토한다.

- 영업사원 2명 이상 동시 배차
- 하루 후보 30곳 이상
- 차량별 출발지·종료지 상이
- 여러 시간창, 적재량, 권역 담당 등 복합 제약

MVP 단계에서 Python 마이크로서비스를 미리 만들지 않는다.

---

## 13. 모바일 UX

모바일은 PC 표를 축소한 화면이 아니다. 현장에서 한 손으로 사용할 별도 정보구조를 가진다.

### 13.1 하단 메뉴

1. `오늘`
2. `AI추천`
3. `동선`
4. `일정`
5. `더보기`

### 13.2 오늘 화면

```text
┌────────────────────────────┐
│ 8월 26일 수요일  3/8 방문 │
│ 동기화 완료                │
├────────────────────────────┤
│ 다음 방문 · 10:40 도착     │
│ 봄날치과 · A+ · 개업 9일   │
│ 부천시 원미구 ...          │
│ [전화] [주소복사]          │
│ [  카카오내비 시작  ]      │
├────────────────────────────┤
│ 이후 일정                  │
│ 11:30 고정약속 · ○○학원   │
│ 12:20 즉시방문 · △△센터   │
├────────────────────────────┤
│ [건너뛰기] [동선 재계산]   │
└────────────────────────────┘
```

첫 화면에는 다음 방문지와 가장 중요한 행동만 보여준다.

### 13.3 신규검색 화면

- 상단에 `부천 / 인천 / 서울 / 경기 / 부산 / 대구 / 전국` 1차 지역 chip
- 선택한 1차 지역 아래에 `전체 / 구·군` 2차 chip
- `14일`, `30일`, `90일`, `180일`
- A+·A·B 등급 필터
- 업종 chip
- 카드 스와이프 대신 명확한 `후보담기`
- 선택 수와 예상 방문시간을 sticky footer에 표시
- `선택한 업체로 동선 만들기`

`AI추천` 화면 안에서 채팅 모드와 상세필터 모드를 탭으로 전환한다. 채팅을 사용하지 않아도 기존 필터검색이 가능해야 한다.

### 13.4 방문결과 bottom sheet

도착 후 최대 두 번의 터치로 저장한다.

```ts
export type VisitOutcome =
  | "INTERESTED"
  | "QUOTE_REQUESTED"
  | "REVISIT_REQUIRED"
  | "ABSENT"
  | "REJECTED"
  | "CLOSED_CONFIRMED"
  | "ADDRESS_ERROR"
  | "DO_NOT_VISIT";
```

추가입력:

- 메모 음성입력 또는 텍스트
- 다음 연락일
- 재방문 약속
- 현장 적합도 1~5
- 사진은 MVP 선택사항이며 기본 요구가 아님

### 13.5 터치·가독성

- 주요 버튼 높이 최소 48px, 내비 버튼 56px 권장
- 본문 최소 16px
- 이동 중 오조작을 막는 충분한 간격
- 위험행동인 `방문금지`, `폐업확인`은 확인창 제공
- 색만으로 상태를 구분하지 않고 글자·아이콘 병행
- 바깥에서 보이도록 명암대비 확보
- 로딩 skeleton, 빈 상태, 오류 후 재시도 제공

### 13.6 PWA

- 갤럭시 Chrome에서 홈 화면 설치
- standalone display
- 앱 아이콘과 manifest
- 최근 오늘 일정·업체 상세을 오프라인 캐시
- 방문결과 mutation을 IndexedDB에 저장
- 네트워크 복구시 자동전송
- 오프라인에서는 경로 API 재계산이 불가능함을 명시

---

## 14. PC 관리자 UX

PC는 환경설정과 대량 검토에 집중한다.

### 14.1 메뉴

- 대시보드
- 신규사업장
- 콜관리
- 일정·동선
- 업체·활동이력
- 공공데이터 수집상태
- 추천규칙
- 사용자·권한
- 설정

### 14.2 대시보드

- 오늘 신규 S·A·B 건수
- `부천 신규`, `인천 신규`, `서울 신규`를 합치지 않은 별도 카드
- 수집 성공·실패 커넥터
- 오늘 전화·방문·약속·견적·계약 수
- 지역별 방문전환율
- 최근 7일 API 수집 추이

### 14.3 신규사업장 표

- 개업일과 경과일
- 출처와 날짜 신뢰도
- 업종·주소·전화
- 추천점수와 이유
- 영업상태
- 최근 활동
- 중복의심
- 후보담기·담당자 배정

### 14.4 공공데이터 관리

- 커넥터별 활성화
- 마지막 성공·오류
- 다음 실행 예정
- 수동 재수집
- 일별 신규·갱신·중복·오류 건수
- 커버리지
- 키 설정 여부만 표시

---

## 15. 상태와 활동 모델

### 15.1 리드 상태

```ts
export type LeadStatus =
  | "NEW"
  | "VISIT_CANDIDATE"
  | "CALL_QUEUED"
  | "CONTACTED"
  | "VISIT_SCHEDULED"
  | "VISITED"
  | "INTERESTED"
  | "QUOTE_SENT"
  | "NEGOTIATING"
  | "WON"
  | "LOST"
  | "DO_NOT_CONTACT"
  | "DO_NOT_VISIT"
  | "CLOSED";
```

### 15.2 활동 유형

```ts
export type ActivityType =
  | "DISCOVERED"
  | "SOURCE_UPDATED"
  | "CALL"
  | "NOTE"
  | "APPOINTMENT_CREATED"
  | "ROUTE_ADDED"
  | "VISIT"
  | "QUOTE"
  | "STATUS_CHANGED"
  | "DNC_REGISTERED"
  | "DUPLICATE_MERGED";
```

상태는 현재값이고 활동은 append-only 이력이다. 과거 활동을 상태 변경 때 덮어쓰지 않는다.

---

## 16. 데이터 모델

모든 업무 테이블은 `workspace_id`, `created_at`, `updated_at`을 기본으로 가진다. UUID를 사용한다.

### 16.1 `workspaces`

- `id`
- `name`
- `timezone` 기본 `Asia/Seoul`
- `default_region_codes`

### 16.1.1 `administrative_regions`

- `code`: 공식 행정구역 식별자
- `parent_code` nullable
- `level`: `COUNTRY`, `METRO`, `DISTRICT`, `TOWN`
- `name_ko`
- `full_name_ko`
- `short_label`
- `region_group`: `BUCHEON`, `INCHEON`, `SEOUL`, `GYEONGGI`, `BUSAN`, `DAEGU`, `OTHER`
- `active`
- `valid_from`, `valid_to`
- `aliases_json`
- `sort_order`

지역 UI는 이 테이블 또는 동일 역할의 공식 지역코드 dataset을 사용한다. 행정구역 개편 때 과거 업체 주소가 깨지지 않도록 유효기간과 alias를 보존한다.

### 16.2 `profiles`, `workspace_members`

- 사용자 정보
- 역할 `ADMIN`, `CALLER`, `FIELD`
- 활성상태
- 마지막 접속

### 16.3 `data_sources`

- `id`
- `code`: `LOCALDATA`, `HIRA`, `EDU_*`, `NTS_VALIDATE`, `MANUAL`
- `name`
- `connector_version`
- `enabled`
- `coverage_note`
- `last_success_at`
- `last_error_code`
- `next_run_at`

비밀키는 이 테이블에 저장하지 않는다.

### 16.4 `source_sync_runs`

- `id`
- `data_source_id`
- `started_at`, `finished_at`
- `date_from`, `date_to`
- `status`: `RUNNING`, `SUCCESS`, `PARTIAL`, `FAILED`
- `checkpoint_json`
- `fetched_count`
- `new_count`
- `updated_count`
- `duplicate_count`
- `quarantined_count`
- `error_summary_redacted`

### 16.5 `raw_business_events`

- `id`
- `data_source_id`
- `source_record_id`
- `payload_encrypted_or_json`
- `payload_checksum`
- `source_updated_at`
- `collected_at`
- `processing_status`
- `quarantine_reason`
- unique: `(data_source_id, source_record_id, payload_checksum)`

### 16.6 `businesses`

- `id`, `workspace_id`
- `name`, `normalized_name`
- `category_code`, `category_label`, `category_raw`
- `operation_status`
- `permit_number`
- `opened_at`, `permit_date`
- `business_start_date`
- `start_date_basis`
- `start_date_confidence`
- `first_seen_at`, `last_seen_at`, `source_updated_at`
- `freshness_tier`
- `road_address`, `lot_address`, `normalized_address`
- `sido`, `sigungu`, `eupmyeondong`, `legal_dong_code`
- `latitude`, `longitude`, `geocode_confidence`, `geocoded_at`
- `public_phone`
- `recommendation_score`, `recommendation_grade`
- `recommendation_reasons_json`
- `excluded`, `excluded_reason`
- `lead_status`
- `assigned_to`
- `version`

인덱스:

```sql
create index businesses_region_start_idx
  on businesses (workspace_id, sido, sigungu, business_start_date desc);

create index businesses_grade_idx
  on businesses (workspace_id, recommendation_grade, business_start_date desc);

create index businesses_status_idx
  on businesses (workspace_id, lead_status, assigned_to);
```

DB가 Postgres면 좌표에 PostGIS를 선택적으로 사용한다. MySQL이면 `POINT`와 spatial index 또는 lat/lng bounding box를 사용한다.

### 16.7 `business_source_records`

- `business_id`
- `data_source_id`
- `source_record_id`
- `source_status`
- `first_seen_at`, `last_seen_at`, `source_updated_at`
- `record_fingerprint`
- unique: `(data_source_id, source_record_id)`

### 16.8 `duplicate_review_queue`

- 두 후보 업체 ID
- 유사도 근거
- confidence
- 상태 `PENDING`, `MERGED`, `SEPARATE`
- 검토자와 검토시각

### 16.9 `activities`

- `business_id`
- `actor_id`
- `type`
- `outcome`
- `memo`
- `occurred_at`
- `metadata_json`

### 16.10 `appointments`

- `business_id`
- `assigned_to`
- `starts_at`, `ends_at`
- `time_window_start`, `time_window_end`
- `is_fixed`
- `status`
- `memo`

### 16.11 `route_plans`

- `id`, `workspace_id`
- `route_date`
- `assigned_to`
- `start_address`, `start_latitude`, `start_longitude`
- `end_address`, `end_latitude`, `end_longitude`
- `work_start`, `work_end`
- `default_visit_minutes`
- `status`: `DRAFT`, `ACTIVE`, `COMPLETED`, `CANCELLED`
- `optimization_version`
- `matrix_provider`
- `total_travel_seconds`
- `total_visit_seconds`
- `generated_at`

### 16.12 `route_stops`

- `route_plan_id`
- `business_id`
- `appointment_id` nullable
- `sequence`
- `planned_arrival_at`, `planned_departure_at`
- `actual_arrival_at`, `actual_departure_at`
- `travel_seconds_from_previous`
- `is_fixed`
- `status`: `PLANNED`, `EN_ROUTE`, `ARRIVED`, `COMPLETED`, `SKIPPED`
- `skip_reason`
- unique: `(route_plan_id, sequence)`

### 16.13 `travel_time_cache`

- origin·destination 좌표 hash
- time bucket
- provider
- duration seconds
- distance meters
- expires at

### 16.14 `recommendation_rules`

- 업종 match 방식 `CODE`, `KEYWORD`, `REGEX`
- include/exclude
- industry score
- 이유 템플릿
- 활성상태·버전·수정자

### 16.15 `field_ratings`

- `business_id`
- `user_id`
- `rating` 1~5
- `fit`: `HIGH`, `MEDIUM`, `LOW`
- `memo`
- 최신 사용자별 평가와 조직 평균 조회

### 16.16 `sync_mutations`

- 모바일 offline mutation ID
- entity·entity ID
- payload
- client timestamp
- server status
- retry count
- conflict reason

### 16.17 `ai_conversations`

- `id`, `workspace_id`
- `user_id`
- `title`
- `status`: `ACTIVE`, `ARCHIVED`
- `context_json`: 현재 선택지역·날짜·출발지·근무시간 등
- `last_message_at`

### 16.18 `ai_messages`

- `id`, `conversation_id`
- `role`: `USER`, `ASSISTANT`, `TOOL`, `SYSTEM`
- `message_type`: `TEXT`, `RECOMMENDATION_LIST`, `ROUTE_PREVIEW`, `QUICK_QUESTION`, `ERROR`
- `content_text`
- `structured_payload_json`
- `model_provider` nullable
- `model_name` nullable
- `created_at`

원본 비밀키, 전체 시스템 프롬프트, 전화번호 전체가 모델 로그에 들어가지 않게 한다.

### 16.19 `ai_recommendation_runs`

- `id`, `conversation_id`, `workspace_id`
- `requested_region_json`
- `normalized_region_code`
- `requested_count`
- `opened_within_days`
- `minimum_grade`
- `category_filters_json`
- `excluded_filters_json`
- `source_last_synced_at`
- `scoring_version`
- `status`
- `created_at`

### 16.20 `ai_recommendation_items`

- `recommendation_run_id`
- `business_id`
- `rank`
- `score_snapshot`
- `grade_snapshot`
- `reason_snapshot_json`
- `selection_status`: `RECOMMENDED`, `SELECTED`, `EXCLUDED`, `REPLACED`
- `route_fit_snapshot` nullable
- unique: `(recommendation_run_id, business_id)`

추천 당시의 점수·근거를 snapshot으로 보존해 나중에 왜 추천했는지 확인할 수 있게 한다.

---

## 17. 서버 API

### 17.1 수집·관리

```text
POST /api/cron/public-data-sync
POST /api/admin/sources/:sourceCode/sync
GET  /api/admin/sources
GET  /api/admin/sync-runs
GET  /api/admin/diagnostics/public-data
POST /api/admin/quarantine/:id/retry
```

Cron endpoint는 `CRON_SECRET`을 검증한다. 브라우저에서 공공 API를 직접 호출하지 않는다.

### 17.2 검색·추천

```text
GET  /api/businesses/new
GET  /api/businesses/:id
POST /api/businesses/:id/assign
POST /api/businesses/:id/field-rating
POST /api/businesses/:id/exclude
```

목록은 cursor pagination을 사용한다.

### 17.3 CRM

```text
POST /api/businesses/:id/activities
POST /api/businesses/:id/appointments
PATCH /api/appointments/:id
POST /api/businesses/:id/do-not-contact
POST /api/businesses/:id/do-not-visit
```

### 17.4 동선

```text
POST /api/routes/preview
POST /api/routes
GET  /api/routes/:id
POST /api/routes/:id/activate
POST /api/routes/:id/recalculate
POST /api/routes/:id/stops/:stopId/arrive
POST /api/routes/:id/stops/:stopId/complete
POST /api/routes/:id/stops/:stopId/skip
```

### 17.5 AI 채팅

```text
POST /api/ai/conversations
GET  /api/ai/conversations/:id
POST /api/ai/conversations/:id/messages
POST /api/ai/recommendations/:runId/select
POST /api/ai/recommendations/:runId/replace
POST /api/ai/recommendations/:runId/create-route-preview
POST /api/ai/recommendations/:runId/confirm-route
```

`messages` endpoint는 사용자의 자연어를 해석하지만 실제 업체검색·점수계산·경로계산은 서버 도구를 호출한다. AI가 임의 사업장을 생성하지 않는다.

### 17.5 요청 예시

```json
{
  "date": "2026-08-27",
  "region": { "sido": "경기도", "sigungu": "부천시" },
  "start": { "type": "CURRENT_LOCATION", "lat": 37.503, "lng": 126.766 },
  "end": { "type": "SAME_AS_START" },
  "workWindow": { "start": "09:30", "end": "17:30" },
  "visitMinutes": 20,
  "maxStops": 8,
  "openedWithinDays": 90,
  "minimumGrade": "B",
  "businessIds": ["uuid-1", "uuid-2"],
  "includeScheduledAppointments": true
}
```

### 17.6 오류 형식

```ts
type ApiError = {
  code: string;
  message: string;
  retryable: boolean;
  fieldErrors?: Record<string, string[]>;
  requestId: string;
};
```

키나 전화번호 전체가 오류에 포함되지 않게 한다.

---

## 18. 실시간·오프라인 동기화

### 18.1 실시간 대상

- 업체 상태·담당자
- 활동과 메모
- 방문약속
- 당일 route plan과 stop
- 방문완료·건너뛰기

공공 API raw payload는 실시간 구독하지 않는다.

### 18.2 오프라인 쓰기

```text
사용자 입력
 -> UI 즉시 반영
 -> IndexedDB mutation queue
 -> 네트워크 확인
 -> 서버 idempotency key와 전송
 -> 성공: queue 제거
 -> 충돌: 서버 최신값과 비교 UI
```

- 각 mutation에 UUID idempotency key를 사용한다.
- `version` 또는 `updated_at`으로 충돌을 감지한다.
- 방문결과·메모는 가능한 한 append-only로 저장해 충돌을 줄인다.
- 화면 상단에 `저장 완료`, `동기화 중`, `오프라인`, `충돌 확인`을 표시한다.

### 18.3 위치정보

- 현재위치는 경로생성·재계산 요청 때만 사용한다.
- 백그라운드 상시 위치추적은 MVP에서 하지 않는다.
- 사용자가 거부하면 주소 입력으로 대체한다.

---

## 19. 인증·권한·보안

### 19.1 권한

`ADMIN`

- 소스·규칙·사용자·중복 관리
- 모든 업체와 활동 조회
- 수동 재수집

`CALLER`

- 업체 조회, 콜 활동, 메모, 방문약속
- 추천규칙·API 설정 수정 불가

`FIELD`

- 업체 조회, 후보담기, 동선, 방문결과, 견적·단계
- API 설정·사용자 권한 수정 불가

초기 관리자 계정은 `ADMIN + FIELD` 역할을 가진다.

### 19.2 RLS 또는 서버 권한

- 모든 쿼리에 `workspace_id` 적용
- Supabase면 공개 스키마의 모든 업무테이블에 RLS
- service role과 공공 API 키는 서버에서만 사용
- MySQL이면 API middleware에서 workspace와 역할 검증
- 사용자가 전달한 `workspace_id`를 그대로 신뢰하지 않음
- 수정·병합·방문금지에 감사로그

### 19.3 영업 준수사항

- 공개 사업장 연락처만 사용
- 수신거부는 즉시 이후 콜에서 제외
- 방문금지는 이후 동선에서 제외
- 데이터 출처와 마지막 확인일 제공
- 공공데이터 이용조건·표시의무·호출한도 준수
- 법률 자문이 필요한 자동마케팅 기능은 별도 검토 후 개발

---

## 20. 폴더 구조

기존 프로젝트 구조가 있으면 그 규칙을 우선하되 역할은 다음처럼 분리한다.

```text
src/
  app/
    (auth)/
    (mobile)/
      today/
      search/
      routes/
      calendar/
    (desktop)/
      dashboard/
      businesses/
      calls/
      admin/sources/
      admin/rules/
    api/
      cron/public-data-sync/
      businesses/
      routes/
      admin/
  components/
    mobile/
    desktop/
    business/
    route/
  features/
    ai-chat/
      intent/
      tools/
      prompts/
      provider/
      safety/
    collection/
      connectors/
        localdata/
        hira/
        education/
        nts/
      normalize/
      deduplicate/
      true-new/
    recommendations/
    routes/
      optimizer/
      travel-time/
      kakao-navi/
    crm/
    sync/
  server/
    repositories/
    services/
    auth/
    logger/
  lib/
    env.ts
    database.ts
    kakao.ts
    dates.ts
  types/
  tests/
    fixtures/
    unit/
    integration/
    e2e/
supabase/
  migrations/
docs/
  implementation-status.md
  public-data-source-map.md
  runbook.md
```

실제 API 응답 fixture에는 키와 실제 전화번호를 넣지 않고 익명화한다.

---

## 21. 환경검증과 관측성

### 21.1 환경변수 검증

서버 시작 시 Zod로 필수 변수를 검증한다. 클라이언트와 서버 스키마를 분리한다.

```ts
const serverEnvSchema = z.object({
  PUBLIC_DATA_SERVICE_KEY_DECODED: z.string().min(1).optional(),
  PUBLIC_DATA_SERVICE_KEY_ENCODED: z.string().min(1).optional(),
  KAKAO_REST_API_KEY: z.string().min(1),
  CRON_SECRET: z.string().min(24),
});
```

두 공공데이터 키 변수가 모두 없으면 수집 기능만 비활성화하고 관리자에게 설정 필요를 표시한다. 앱 전체를 흰 화면으로 만들지 않는다.

### 21.2 구조화 로그

포함:

- request ID
- source code
- sync run ID
- page/cursor
- duration
- fetched/new/updated/error counts

제외:

- API 키
- Authorization header
- 전화번호 전체
- 원본 payload 전체
- 쿼리스트링이 붙은 공공 API URL

### 21.3 알림

- 연속 2회 수집 실패
- 전일 대비 응답 90% 이상 급감
- quarantine 비율 5% 초과
- 지오코딩 실패율 급증
- 카카오 API 한도 접근

MVP에서는 관리자 대시보드 경고로 시작하고 외부 알림은 후속으로 둔다.

---

## 22. 구현 단계

### Phase 0. 기존 프로젝트 진단과 안전장치

- 기존 프레임워크·DB·AWS·인증·배포 확인
- 키 파일 이름만 탐색
- Git 추적 여부 확인
- `.gitignore`와 `.env.example` 정비
- 아키텍처 결정 기록
- 현재 테스트 baseline 실행

완료조건:

- `docs/implementation-status.md`에 재사용·추가·보류 항목이 기록됨
- 비밀 값이 터미널·문서·Git에 노출되지 않음
- 기존 앱 baseline이 확인됨

### Phase 1. DB와 권한

- workspace·member·business·source·activity·appointment·route 테이블
- migration
- repository interface
- 권한·RLS
- seed 추천규칙

완료조건:

- 두 workspace 사이 데이터 격리 테스트 통과
- migration up/down 또는 안전한 rollback 계획

### Phase 2. 공공데이터 커넥터

- `PublicDataConnector` 인터페이스
- 사용 가능한 키에 맞춘 첫 커넥터 구현
- 페이지·재시도·checkpoint
- raw event와 quarantine
- 관리자 연결진단

첫 커넥터는 실제 준비된 API 키가 접근할 수 있는 공식 명세를 확인한 뒤 선택한다. 이름만 보고 endpoint를 추측하지 않는다.

완료조건:

- 샘플 지역 1곳의 실제 응답 수집
- 재실행시 중복 0건
- 인증오류에 키가 로그로 새지 않음

### Phase 3. 신규 판정·업종추천

- 날짜 분리와 true-new classifier
- 업종 mapping
- 음식점·부적합 제외
- 100점 추천엔진과 이유
- 관리자 규칙화면

완료조건:

- 변경자료가 신규로 들어오지 않는 fixture 테스트
- 전화번호 없는 고적합 신규업체가 A등급 가능

### Phase 4. 지역 검색과 CRM

- 전국 행정구역 선택
- `부천 / 인천 / 서울 / 경기 / 부산 / 대구 / 전국` 1차 지역 분리
- 부천 원미구·소사구·오정구를 포함한 지역별 구·군 2차 선택
- 신규검색 목록과 상세
- 콜·메모·방문약속·수신거부
- 활동이력

완료조건:

- 대구·부산 등 다른 지역도 동일 UI로 검색
- 고정 약속이 현장영업 모바일에 동기화

### Phase 5. 지오코딩과 동선엔진

- Kakao 주소 좌표 변환
- 이동시간 provider와 cache
- 약속 time window 포함 optimizer
- route preview·save·recalculate
- 알고리즘 단위테스트

완료조건:

- 8개 후보 + 고정약속 2개 경로가 약속시간을 지킴
- 종료시간을 넘는 후보는 자동 제외
- 같은 입력의 결과가 deterministic

### Phase 6. 모바일 PWA

- 모바일 하단메뉴
- 오늘·신규검색·동선·일정
- 순차 카카오내비
- 방문결과 bottom sheet
- 오프라인 캐시·mutation queue
- 갤럭시 설치검증

완료조건:

- 360px 폭에서 가로스크롤 없이 핵심흐름 수행
- 주요 버튼 48px 이상
- 오프라인 방문결과가 재연결 후 1회만 저장

### Phase 7. PC 관리자와 운영

- 수집상태·실패·커버리지
- 신규사업장 대량검토
- 사용자·규칙
- 감사로그
- runbook

### Phase 8. 종합검증·배포

- lint, typecheck, unit, integration, e2e, build
- 모바일 실기기
- cron 운영 테스트
- 백업·복구
- API quota와 비용 경고
- 배포 후 smoke test

---

## 23. 필수 테스트

### 23.1 수집

- XML·JSON 정상 응답
- 빈 페이지
- 스키마 변경 필드
- 429 backoff
- 500 재시도
- 인증실패 redaction
- checkpoint 재개
- 동일 기간 재수집 idempotency

### 23.2 신규 판정

- 수집일과 개업일 분리
- 변경자료 신규 오인 방지
- 인허가일 fallback
- 미래·잘못된 날짜 격리
- 14·30·90·180일 경계값
- 폐업 상태 제외

### 23.3 추천

- 음식점 제외
- 의료·학원 고득점
- 전화번호 없음은 5점만 감점
- 규칙 변경 후 재계산
- 이유와 점수 일치

### 23.4 지역·경로

- 부천·인천·서울이 각각 별도 1차 지역으로 표시됨
- 부천 원미구·소사구·오정구 개별 검색
- 인천·서울 구·군 개별 검색
- 대구·부산 검색
- 좌표 없는 업체 처리
- 고정약속 0·1·2개
- 점심시간
- 종료지 다름
- 후보 수 5·8·10·12
- unreachable route
- API 장애 fallback 표시
- skip 후 남은 동선 재계산

### 23.5 모바일·동기화

- 360×800, 390×844, 태블릿, PC
- 전화·주소복사·내비
- offline mutation
- 중복전송 방지
- 두 사용자 동시수정
- 모바일 완료가 PC에 반영
- PC 약속이 모바일에 반영

### 23.6 보안

- 비로그인 API 차단
- 다른 workspace 접근 차단
- CALLER의 관리자 API 차단
- public bundle에 서버키 없음
- 오류·로그 snapshot에 키 없음
- cron secret 검증

---

## 24. 완료 승인 기준

다음 조건을 모두 만족해야 V2 MVP 완료로 본다.

1. 공공 API가 매일 자동 실행된다.
2. 최근 7일 재조회에도 업체 중복이 생기지 않는다.
3. 개업일·인허가일·최초수집일·원천수정일이 분리 저장된다.
4. 오래된 업체의 정보변경이 신규목록에 들어오지 않는다.
5. 음식점이 기본 추천과 경로에서 제외된다.
6. 최근 90일의 적합업종을 `부천 / 인천 / 서울 / 기타 지역`으로 명확히 나누고 구·군별로 검색할 수 있다.
7. 대구·부산 등 전국 지역을 선택할 수 있다.
8. 전화번호 없는 고적합 업체도 추천될 수 있다.
9. 사용자가 최대 방문수와 근무시간을 정해 동선을 만든다.
10. 콜담당자의 고정 방문약속이 경로에 반영되고 지각 경로를 만들지 않는다.
11. 카카오내비가 다음 목적지 단위로 실행된다.
12. 방문 완료·부재·거절을 두 번 이내 터치로 기록한다.
13. 결과 저장 후 남은 경로가 재계산된다.
14. 갤럭시 PWA에서 핵심흐름이 가로스크롤 없이 작동한다.
15. PC·모바일 데이터가 실시간 또는 명시된 sync 상태로 일치한다.
16. 오프라인 방문기록이 재연결 후 중복 없이 저장된다.
17. 관리자 화면에서 소스별 마지막 수집상태와 커버리지를 확인한다.
18. API 키가 소스·로그·브라우저 번들·문서에 노출되지 않는다.
19. lint, typecheck, test, build가 통과한다.
20. 운영자가 개발자 없이 수집 실패 원인을 확인할 수 있다.

---

## 25. 개발 금지사항

- 기존 프로젝트를 조사하지 않고 새 프로젝트로 덮어쓰기
- 기존 운영 MySQL을 이유 없이 Supabase로 전환
- 실제 키를 코드에 하드코딩
- 키 파일 내용을 터미널에 출력
- 공공 API를 브라우저에서 직접 호출
- `first_seen_at`을 무조건 개업일로 사용
- 수집자료 변경을 신규업체로 생성
- 음식점을 기본 추천에 포함
- 전화번호 없는 업체를 자동 제외
- 거리만으로 약속시간을 무시한 경로 생성
- fallback 경로를 실제 교통 최적화라고 표시
- 카카오내비 제한을 무시하고 다수 경유지를 한 번에 전달
- PC 표를 폭만 줄여 모바일 화면으로 사용
- `localStorage`를 영업데이터 원본으로 사용
- 권한검사 없이 workspace ID를 요청값에서 신뢰
- 테스트 실패 상태로 다음 Phase 진행
- 사용자와 무관한 기존 파일 정리·삭제

---

## 26. 공식 참고자료

구현 시 각 서비스의 최신 공식 문서를 다시 확인한다. 블로그 예제보다 공식 명세를 우선한다.

- 공공데이터포털 건강보험심사평가원 병원정보서비스:  
  `https://www.data.go.kr/data/15001698/openapi.do`
- 공공데이터포털 건강보험심사평가원 병원·약국 개폐업 관련 데이터:  
  `https://www.data.go.kr/dataset/3039500/openapi.do`
- 지방행정인허가데이터개방 개발자센터:  
  `https://www.localdata.go.kr/`
- LOCALDATA 변경자료가 신규 조회에 섞일 수 있는 사례 참고:  
  `https://www.localdata.go.kr/devcenter/bbs/devQnaDetail.do?bbsId=B0000100&menuNo=20003&nttId=1733`
- 카카오모빌리티 Developers:  
  `https://developers.kakaomobility.com/`
- 카카오모빌리티 이용한도·가격:  
  `https://developers.kakaomobility.com/price/`
- 카카오내비 공통 문서:  
  `https://developers.kakao.com/docs/en/kakaonavi/common`
- 카카오내비 JavaScript SDK:  
  `https://developers.kakao.com/docs/en/kakaonavi/js`
- Google OR-Tools VRP with Time Windows:  
  `https://developers.google.com/optimization/routing/vrptw`
- Next.js PWA 가이드:  
  `https://nextjs.org/docs/app/guides/progressive-web-apps`
- Supabase Auth:  
  `https://supabase.com/docs/guides/auth`
- Supabase RLS:  
  `https://supabase.com/docs/guides/database/postgres/row-level-security`
- Supabase Realtime Postgres Changes:  
  `https://supabase.com/docs/guides/realtime/postgres-changes`

공식 문서에서 실제 endpoint, 필드명, 호출한도, 상업적 이용조건을 확인한 뒤 `docs/public-data-source-map.md`에 출처별 매핑을 기록한다.

---

## 27. Claude Code 최종 실행 프롬프트

아래 내용을 Claude Code에 그대로 전달한다.

```text
당신은 기존 엘베타깃 CRM을 확장하는 시니어 풀스택 엔지니어다.

먼저 프로젝트 루트의 CLAUDE.md와
docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md,
기존 README, DB 스키마, 패키지 설정, 테스트를 전체 읽어라.

이 앱의 핵심은 다음과 같다.
- QDB가 아니라 공공데이터 API를 통한 신규사업장 자동수집이 주 경로다.
- 실제 개업일/인허가일을 기준으로 최근 사업장을 판정한다.
- 변경자료와 최초수집일을 신규 개업으로 오인하면 안 된다.
- 음식점은 기본 제외하고 엘리베이터 광고 적합업종만 추천한다.
- 전화번호가 없어도 방문가치가 높으면 추천한다.
- 사용자가 지역을 선택하면 고정 방문약속과 실제 이동시간을 반영한 하루 동선을 만든다.
- 모바일 직접방문 경험이 PC보다 우선이다.
- PC와 모바일은 동일한 서버 DB를 사용한다.

공공데이터 APIKEY 파일은 현재 프로젝트 폴더 안에 존재한다. 이것은 확정 전제다.
키 내용은 터미널, 로그, 문서, 테스트, Git에 절대 출력하거나 복사하지 마라.
파일명과 존재 여부만 확인하고 서버 전용 환경변수로 연결하라.
자동으로 찾지 못하면 임의 키를 만들거나 새 키를 요구하지 말고,
현재 폴더 안에서 파일명·경로·접근권한만 다시 확인하라.
NEXT_PUBLIC 변수에 공공데이터 키를 넣지 마라.

기존 앱, AWS, MySQL, 로그인, 배포가 있으면 먼저 진단하고 재사용하라.
운영데이터가 있는 MySQL을 이유 없이 Supabase로 바꾸지 마라.
새 프로젝트일 때만 문서의 기본 Next.js + Supabase 구성을 사용하라.

작업 방식:
1. Phase 0 진단부터 시작한다.
2. docs/implementation-status.md에 현재 구조, 재사용할 것, 추가할 것, 위험을 기록한다.
3. 구현 전 해당 Phase의 작은 작업계획을 작성한다.
4. 한 번에 하나의 bounded task만 구현한다.
5. 스키마 변경은 migration으로 만든다.
6. 외부 API는 connector/provider interface 뒤에 둔다.
7. 실제 endpoint와 응답필드는 공식문서를 확인하고 추측하지 않는다.
8. 키와 전화번호를 로그에서 redaction한다.
9. 각 Phase 종료 때 lint, typecheck, unit test, integration test, build를 실행한다.
10. 실패를 고친 뒤에만 다음 Phase로 간다.

우선 Phase 0만 수행하라.
파일을 삭제하거나 대규모 재작성하지 마라.
Phase 0이 끝나면 발견한 구조, API 키 파일 발견 여부(값 제외),
DB 유지 결정, 첫 공공데이터 커넥터 후보, 다음 작업을 한국어로 보고하고 멈춰라.
```

---

## 28. 첫 실행 후 사용자 확인사항

Claude Code의 Phase 0 보고서에서 다음만 확인하면 된다.

- 현재 프로젝트 폴더의 APIKEY 파일이 `발견됨`으로 표시되는가. 값은 보이면 안 된다.
- 기존 DB를 유지하는지, 새 DB를 쓰는지 이유가 적혀 있는가.
- 첫 수집 API의 정확한 이름과 공식 문서가 확인되었는가.
- 부천 또는 인천의 샘플 조회가 가능한가.
- 모바일 우선과 자동동선이 후순위로 밀리지 않았는가.

그 다음 Claude Code에 다음처럼 지시한다.

```text
Phase 0 보고서를 승인한다.
이제 Phase 1을 구현하고 테스트 결과까지 보고한 뒤 멈춰라.
```

각 Phase를 같은 방식으로 승인하면 비개발자도 변경 범위를 확인하면서 안전하게 개발을 이어갈 수 있다.

---

## 29. V2 핵심 결정 요약

```text
주 데이터: 공공데이터 API 자동수집
백업 데이터: QDB/CSV 수동 업로드
신규 기준: 실제 개업일 > 인허가일 > 날짜미상 분리
기본 신규범위: 90일, 최대 180일
최우선: 개업 0~14일
기본 제외: 음식점·유흥·폐업·방문금지
핵심 추천: 의료·학원·운동·뷰티·돌봄·주거생활 전문서비스
영업 방식: 모바일 직접방문 우선, 전화 보조
동선: 1명·5~12곳·고정약속 time window 반영
내비: 전체 순서는 앱이 계산하고 카카오내비는 다음 목적지씩 실행
모바일: 갤럭시 PWA, 오프라인 기록, 큰 터치버튼
개발 우선순위: 모바일 설계·구현·실기기 검증 완료 후 PC 확장
PC: API·규칙·대량검토·통계·사용자 관리
동기화: 단일 서버 DB + 실시간 + IndexedDB 대기열
비밀키: 서버 전용, 출력·커밋·브라우저 노출 금지
APIKEY 위치: 현재 프로젝트 폴더 안에 존재
```

---

## 30. AI 채팅 추천·동선 플래너

### 30.1 기능 한 문장 정의

모바일 채팅창에 `부천 원미구 최적화된 업체 5곳 추천해줘`라고 입력하면 AI가 요청을 구조화하고, 실제 공공데이터 기반 신규사업장 DB에서 엘리베이터 광고 적합업체 5곳을 근거와 함께 보여준 뒤, 사용자가 목록을 확인·교체·선택하면 이동시간과 방문약속을 반영한 최적 방문동선을 생성한다.

### 30.2 절대 원칙

1. AI는 존재하지 않는 업체·주소·전화번호를 만들지 않는다.
2. 업체명·개업일·주소·업종·영업상태는 반드시 내부 DB 조회결과만 사용한다.
3. 추천점수는 기존 100점 추천엔진이 계산한다. LLM이 임의 점수를 매기지 않는다.
4. 동선은 기존 TypeScript 경로엔진과 Kakao 이동시간 provider가 계산한다. LLM이 방문순서를 추측하지 않는다.
5. 음식점과 제외업종은 채팅 요청만으로 다시 포함하지 않는다. 관리자가 명시적으로 규칙을 바꿔야 한다.
6. 변경자료를 신규 개업으로 오인하지 않는다.
7. 전화번호가 없어도 방문가치가 높으면 추천한다.
8. 데이터가 24시간 이상 오래됐으면 마지막 수집시각을 경고하고 최신이라고 표현하지 않는다.
9. 고정 방문약속은 동선의 hard constraint다.
10. 모든 화면과 상호작용은 모바일을 먼저 완성하고 PC는 이후 확장한다.

### 30.3 사용자가 보는 대표 흐름

```mermaid
flowchart TD
    A["AI추천 탭 열기"] --> B["부천 원미구 업체 5곳 추천해줘"]
    B --> C["자연어를 구조화된 검색조건으로 변환"]
    C --> D["실제 DB에서 후보 조회"]
    D --> E["신규성·업종·주소·데이터품질로 재정렬"]
    E --> F["추천업체 카드 5개 표시"]
    F --> G{"사용자 확인"}
    G -->|제외| H["해당 업체 제외"]
    G -->|교체| I["차순위 업체로 교체"]
    G -->|확정| J["출발지·영업시간 확인"]
    H --> I
    I --> F
    J --> K["이동시간·약속시간 기반 경로 계산"]
    K --> L["지도 + 순서 + 예상시간 표시"]
    L --> M["오늘 동선으로 저장"]
    M --> N["다음 목적지 카카오내비 실행"]
```

### 30.4 대표 대화 예시

#### 사용자 첫 요청

```text
부천 원미구 최적화된 업체 5곳 추천해줘
```

#### AI가 내부적으로 만드는 검색조건

```json
{
  "intent": "RECOMMEND_BUSINESSES",
  "region": {
    "sido": "경기도",
    "sigungu": "부천시 원미구",
    "normalizedRegionCode": "resolved-by-region-service"
  },
  "count": 5,
  "openedWithinDays": 90,
  "minimumGrade": "B",
  "excludedCategories": ["FOOD_SERVICE", "NIGHTLIFE", "CLOSED"],
  "sort": ["TOTAL_SCORE_DESC", "FRESHNESS_DESC"],
  "purpose": "ELEVATOR_AD_FIELD_SALES"
}
```

행정구역명은 문자열만으로 쿼리하지 말고 공식 행정구역 코드 매핑을 통해 정규화한다.

#### AI 응답 예시

```text
원미구에서 최근 90일 이내 개업한 업체 중
엘리베이터 광고 적합도와 방문 효율이 높은 5곳을 골랐습니다.

1. ○○치과 · A+ · 개업 8일
   의료업종 + 신규성 높음 + 주소 확인 완료

2. △△보습학원 · A · 개업 17일
   학부모 대상 + 아파트 생활권 + 오늘 후보와 가까움

3. □□필라테스 · A · 개업 23일
   지역회원 모집형 + 방문 가능 주소

4. ○○발달센터 · A · 개업 29일
   가족 의사결정형 + 지역광고 적합

5. △△세무회계 · B · 개업 41일
   주거생활 전문서비스 + 동선 추가 7분

[5곳 모두 선택] [업체 교체] [상세필터]
```

이 예시의 업체명은 UI 설명용이다. 실제 앱에서는 DB에 존재하는 업체만 표시한다.

#### 사용자 확정 후

```text
이 5곳으로 동선 짜줘
```

AI는 이미 대화에 저장된 `recommendation_run_id`를 사용한다. 업체명을 자연어에서 다시 추출하지 않는다.

#### 출발정보가 없는 경우

질문을 여러 문장으로 길게 하지 않고 모바일 quick action으로 한 번만 묻는다.

```text
어디서 출발할까요?
[현재 위치] [사무실] [주소 입력]
```

그 다음 기본값을 보여준다.

```text
방문시간 20분 · 오후 6시 종료 · 출발지로 복귀 안 함
[바로 동선 만들기] [시간 변경]
```

### 30.5 자연어로 지원할 명령

#### 지역·개수

- `부천 원미구 5곳 추천`
- `인천 남동구 8곳 찾아줘`
- `대구 수성구 신규 업체 10곳`
- `부산 해운대구 오늘 방문할 곳 추천`

#### 신규기간·업종

- `최근 14일 이내 병원하고 학원 5곳`
- `한 달 안에 생긴 필라테스 위주로`
- `전화번호 없어도 괜찮으니 A등급만`
- `음식점 빼고 광고 잘 맞는 곳`

#### 목록 수정

- `3번 빼줘`
- `세무사는 빼고 학원으로 바꿔줘`
- `전화번호 있는 업체로 1곳 교체`
- `1번이랑 4번만 선택`
- `모두 담아줘`

#### 동선

- `이 5곳으로 동선 짜줘`
- `현재 위치에서 시작해줘`
- `11시 약속을 먼저 반영해줘`
- `오후 5시까지 끝나는 코스로`
- `3번은 마지막에 가고 싶어`

### 30.6 기본값 정책

채팅이 매번 같은 질문을 반복하지 않도록 workspace와 사용자 기본값을 사용한다.

| 값 | 기본값 |
|---|---|
| 기본지역 | 신규 사용자는 부천, 이후 최근 선택한 `지역 > 구·군` 복원 |
| 신규기간 | 최근 90일 |
| 추천개수 | 사용자가 말하지 않으면 5곳 |
| 최소등급 | B |
| 방문시간 | 업체당 20분 |
| 최대 방문수 | 5곳 |
| 제외 | 음식점·유흥·폐업·방문금지 |
| 출발지 | 사용자가 허용한 현재위치, 없으면 저장된 사무실 |
| 종료시간 | 사용자 영업설정값, 없으면 18:00 |

AI는 기본값을 적용한 경우 응답 하단에 짧게 보여준다.

```text
기준: 최근 90일 · B등급 이상 · 음식점 제외
```

### 30.7 추천 5곳 선정 알고리즘

단순히 추천점수 상위 5곳만 자르면 서로 멀리 떨어질 수 있다. 다음 두 단계로 선정한다.

#### 1단계: 적격 후보 조회

- 선택지역 일치
- 개업 90일 이내 기본
- 영업상태 OPEN
- 제외업종 아님
- 방문금지·폐업확인 아님
- 주소와 좌표가 유효함
- 추천등급 B 이상
- 최근 방문·중복 활동 필터 적용

#### 2단계: 추천가치와 군집성 동시 최적화

```text
candidate_value =
  기존 추천점수 × 0.70
  + 신규성 보정 × 0.10
  + 다른 후보와의 군집성 × 0.15
  + 데이터 최신성 × 0.05
```

구현 절차:

1. 추천점수 상위 30개를 가져온다.
2. 좌표기반으로 서로 가까운 후보군을 만든다.
3. 각 후보군에서 5곳의 총 추천가치와 예상 이동시간을 비교한다.
4. 고정 약속이 있으면 약속 전후 접근성이 좋은 후보에 route fit을 더한다.
5. 최종 5곳과 차순위 10곳을 recommendation run에 저장한다.
6. 사용자가 `교체`를 누르면 같은 조건의 차순위 중 동선 손실이 가장 적은 업체를 넣는다.

신규 1등 업체가 조금 멀다는 이유만으로 무조건 빠지지 않게 `A+ 또는 개업 14일 이내`는 후보 다양성 규칙을 둔다.

### 30.8 AI의 역할과 서버 도구

AI 모델은 자연어 이해와 설명만 담당한다.

```ts
type AiPlannerTool =
  | "resolve_region"
  | "search_recommendation_candidates"
  | "create_recommendation_run"
  | "replace_recommendation_item"
  | "get_user_route_defaults"
  | "get_fixed_appointments"
  | "build_route_preview"
  | "confirm_route_plan";
```

#### `resolve_region`

입력:

```json
{ "query": "부천 원미구" }
```

출력:

```json
{
  "displayName": "경기도 부천시 원미구",
  "regionCode": "official-code",
  "confidence": 1,
  "needsClarification": false
}
```

#### `search_recommendation_candidates`

- 업체 DB만 조회
- workspace 권한 적용
- 기존 추천엔진 실행
- 민감한 내부 메모는 모델에 전달하지 않음
- 필요한 필드만 반환

#### `build_route_preview`

- 선택된 business ID만 받음
- 사용자의 고정 약속을 서버에서 재조회
- 이동시간 provider 호출
- 실행가능한 경로와 제외된 후보·이유 반환

#### `confirm_route_plan`

- 사용자가 `이 동선으로 시작`을 눌렀을 때만 저장
- AI가 대화만으로 임의 확정하지 않음

### 30.9 LLM 사용 여부와 fallback

#### 생성형 AI 키가 설정된 경우

- 서버에서만 모델 API 호출
- JSON Schema 또는 tool calling으로 intent 추출
- 모델의 자유 텍스트 결과를 DB 쿼리로 직접 연결하지 않고 Zod 검증
- 허용된 tool만 실행
- 최대 tool call 횟수와 timeout 설정

#### `AI_API_KEY`가 없는 경우

핵심 기능을 막지 않는다. 규칙 기반 Korean command parser로 다음을 처리한다.

- 지역명
- 숫자 + `곳`
- `최근 14일`, `한 달`, `90일`
- 업종 키워드
- `빼줘`, `교체`, `선택`, `동선`

이 경우 화면에 `빠른 AI추천`이라고 표시하고, 해석하지 못한 조건만 chip으로 선택하게 한다. 실제 추천과 동선 품질은 동일한 서버 엔진을 쓰므로 유지된다.

### 30.10 모바일 채팅 화면

```text
┌──────────────────────────────┐
│ AI 추천                  ⋮   │
│ 데이터 갱신: 오늘 04:32      │
├──────────────────────────────┤
│ [부천] [인천] [서울] [경기]  │
│ [전체] [원미구] [소사구]     │
│ [오정구]                     │
├──────────────────────────────┤
│ 무엇을 찾아드릴까요?         │
│ [원미구 5곳] [인천 5곳]      │
│ [14일 신규] [오늘 동선]      │
│                              │
│ 나: 부천 원미구 5곳 추천     │
│                              │
│ AI: 실제 신규 DB에서         │
│ 광고 적합업체를 골랐습니다.  │
│ ┌──────────────────────────┐ │
│ │ 1  ○○치과   A+  D+8     │ │
│ │ 원미구 ○○로 · 92점      │ │
│ │ [상세] [교체] [선택✓]    │ │
│ └──────────────────────────┘ │
│          · · ·               │
├──────────────────────────────┤
│ 5곳 선택 · 예상 2시간 40분   │
│ [   이 업체로 동선 만들기  ] │
├──────────────────────────────┤
│ 메시지 입력...          [➤]  │
└──────────────────────────────┘
```

### 30.11 모바일 최적화 세부 규칙

- 기본 viewport 390×844에서 먼저 설계한다.
- 최소 지원폭 360px에서 가로스크롤이 없어야 한다.
- 광역지역과 구·군 선택을 서로 다른 행으로 분리하고 현재 선택을 `부천 > 원미구`로 표시한다.
- `인천·부천 주무대`, `전체업체`처럼 지역범위가 불명확한 합성 제목을 사용하지 않는다.
- 추천카드는 한 열로 표시한다.
- 업체카드 전체를 눌러 상세를 열 수 있게 한다.
- `선택`, `교체`, `전화` 버튼은 48px 이상 터치영역을 확보한다.
- 하단 `이 업체로 동선 만들기`는 sticky CTA로 둔다.
- 채팅 입력창이 키보드에 가려지지 않게 visual viewport를 처리한다.
- 추천 5개 전체를 보기 위해 과도한 좌우 swipe를 요구하지 않는다.
- 긴 AI 설명보다 카드와 빠른 선택 버튼을 우선한다.
- `3번 빼줘`처럼 음성입력으로 말해도 처리한다.
- 지도는 전체화면 전환이 가능하되 초기에는 카드 목록을 우선 표시한다.
- 앱 복귀 시 대화·선택목록·경로 초안을 복원한다.
- 느린 네트워크에서 메시지 전송을 중복실행하지 않는다.
- AI 응답을 기다리는 동안 `실제 신규사업장 조회 중` 단계를 표시한다.
- 생성 중 취소 버튼을 제공한다.
- 모델 응답이 실패해도 상세필터 검색으로 즉시 전환할 수 있다.

### 30.12 모바일 우선 개발 게이트

AI 채팅 기능은 아래 순서를 바꾸지 않는다.

1. 390px 모바일 wireframe
2. 모바일 API 연결
3. 모바일 실제 데이터 카드
4. 모바일 선택·교체
5. 모바일 경로 preview
6. 갤럭시 실기기 검증
7. 모바일 접근성·오프라인 검증
8. 마지막에 PC 2열 채팅·지도 확장

PC 화면을 먼저 만들고 CSS로 줄이는 구현은 승인하지 않는다.

### 30.13 PC 화면

PC는 모바일 기능이 승인된 뒤 다음만 확장한다.

- 왼쪽: 채팅과 추천카드
- 오른쪽: 지도와 경로 preview
- 추천 근거·원천데이터 상세
- 대화이력 검색
- 추천 run 비교

PC에만 있는 핵심 영업행동을 만들지 않는다. 모바일에서도 추천·교체·확정·내비 실행이 모두 가능해야 한다.

### 30.14 채팅 상태머신

```ts
export type AiPlannerState =
  | "IDLE"
  | "PARSING_REQUEST"
  | "NEEDS_CLARIFICATION"
  | "SEARCHING_DB"
  | "SHOWING_RECOMMENDATIONS"
  | "EDITING_SELECTION"
  | "NEEDS_ROUTE_DEFAULTS"
  | "OPTIMIZING_ROUTE"
  | "SHOWING_ROUTE_PREVIEW"
  | "ROUTE_CONFIRMED"
  | "FAILED";
```

상태전이를 서버에서 검증한다. 추천 run 없이 바로 route confirmation으로 건너뛸 수 없다.

### 30.15 안전한 system prompt 요약

```text
당신은 엘베타깃 CRM의 모바일 방문영업 도우미다.
사용자의 지역·신규기간·업종·개수·동선 요청을 구조화한다.
업체 사실, 점수, 영업상태, 주소, 전화번호를 생성하거나 추측하지 않는다.
반드시 제공된 서버 도구의 결과만 설명한다.
추천은 아파트 엘리베이터 광고 적합업종을 대상으로 하며 음식점은 제외한다.
실제 개업일 또는 인허가일을 사용하고 최초수집일을 개업일로 표현하지 않는다.
전화번호가 없는 업체도 방문가치가 높으면 유지한다.
고정 방문약속을 변경하거나 무시하지 않는다.
업체목록을 먼저 보여주고 사용자가 확인한 뒤에만 동선을 확정한다.
응답은 모바일에서 빠르게 읽도록 짧게 쓰고 선택지는 버튼형으로 제공한다.
```

system prompt만으로 안전을 보장하지 않는다. 서버 tool과 Zod schema가 최종 권한과 입력을 검증한다.

### 30.16 응답 payload

AI의 UI 응답은 Markdown 문자열 하나가 아니라 구조화된 block 배열이다.

```ts
type AiChatBlock =
  | { type: "text"; text: string }
  | { type: "quick_actions"; actions: QuickAction[] }
  | { type: "recommendation_cards"; runId: string; items: RecommendationCard[] }
  | { type: "route_defaults"; defaults: RouteDefaults }
  | { type: "route_preview"; routePlanDraftId: string; stops: RouteStopCard[] }
  | { type: "warning"; code: string; text: string };
```

이렇게 해야 모바일에서 카드·버튼·지도와 접근성 label을 안정적으로 렌더링할 수 있다.

### 30.17 API 요청 예시

```json
POST /api/ai/conversations/{conversationId}/messages
{
  "message": "부천 원미구 최적화된 업체 5곳 추천해줘",
  "clientMessageId": "uuid",
  "timezone": "Asia/Seoul",
  "currentLocation": null
}
```

응답:

```json
{
  "assistantMessageId": "uuid",
  "state": "SHOWING_RECOMMENDATIONS",
  "blocks": [
    {
      "type": "text",
      "text": "원미구에서 실제 신규사업장 5곳을 골랐습니다."
    },
    {
      "type": "recommendation_cards",
      "runId": "uuid",
      "items": []
    }
  ],
  "appliedDefaults": {
    "openedWithinDays": 90,
    "minimumGrade": "B"
  },
  "dataFreshness": {
    "lastSyncedAt": "2026-08-27T04:32:00+09:00",
    "status": "FRESH"
  }
}
```

### 30.18 성능 기준

- 채팅 입력 UI 반응: 100ms 이내
- 규칙 기반 intent parse: 300ms 이내
- DB 추천결과: 목표 2초 이내
- LLM 포함 첫 진행상태 표시: 500ms 이내
- 전체 추천응답: 목표 5초 이내, 10초 초과 시 단계·취소 표시
- 저장된 5곳 경로 preview: cache hit 목표 3초 이내
- 모바일 저속망에서 skeleton과 재시도 제공

### 30.19 AI 채팅 테스트

#### intent

- `부천 원미구 5곳`
- `원미구 다섯 군데`
- `인천에서 새로 생긴 병원만`
- `최근 한 달 학원 8개`
- 모호한 `중동 5곳`은 저장지역과 행정구역 후보로 확인
- 존재하지 않는 지역은 임의 보정하지 않음

#### 사실성

- DB에 없는 업체가 응답에 나타나지 않음
- 모든 business ID가 workspace에서 조회 가능
- 카드의 개업일·점수·주소가 DB snapshot과 동일
- 오래된 데이터 경고
- 폐업·음식점·방문금지 제외

#### 대화맥락

- `3번 빼줘`가 현재 run의 3번을 제외
- `학원으로 바꿔줘`가 차순위 학원으로 교체
- 새 지역을 말하면 이전 run과 섞이지 않음
- 앱 재접속 후 선택상태 복원
- 중복 메시지 ID 재전송 시 한 번만 처리

#### 경로

- 확정 5곳만 경로에 포함
- 고정 약속 자동포함
- 출발지 없으면 quick action 질문
- 종료시간 초과 시 제외업체와 이유 표시
- 사용자가 승인하기 전 active route로 저장하지 않음

#### 모바일

- 360px 가로스크롤 없음
- 키보드가 입력창·CTA를 가리지 않음
- 한 손으로 추천→교체→동선확정 가능
- TalkBack label
- 네트워크 단절·복구
- 갤럭시 Chrome·설치형 PWA

### 30.20 AI 기능 완료 승인 기준

1. 갤럭시 모바일에서 `AI추천` 탭을 바로 열 수 있다.
2. `부천 원미구 최적화된 업체 5곳 추천해줘`를 자연어로 처리한다.
3. 부천·인천·서울이 별도 1차 지역으로 보이고, 선택지역의 구·군을 2차로 고를 수 있다.
4. 결과 5곳은 실제 DB 업체이며 추천 근거·개업경과일·출처를 표시한다.
5. 음식점·폐업·방문금지 업체가 나오지 않는다.
6. 전화번호 없는 고적합 업체도 추천될 수 있다.
7. 사용자가 카드에서 업체를 선택·제외·교체할 수 있다.
8. `이 5곳으로 동선 짜줘`가 같은 recommendation run을 사용한다.
9. 출발지·종료시간이 없으면 모바일 버튼으로 최소 질문만 한다.
10. 경로엔진이 실제 이동시간과 고정약속을 반영한다.
11. 사용자가 확인하기 전에는 오늘 동선으로 확정하지 않는다.
12. 확정 후 다음 목적지를 카카오내비로 실행할 수 있다.
13. 360px 화면에서 가로스크롤 없이 전 과정을 수행한다.
14. AI가 실패해도 상세필터와 수동 동선 기능은 작동한다.
15. AI 모델 키가 없어도 기본 한국어 명령 parser로 핵심 흐름이 작동한다.
16. 모바일 완료 후에만 PC 확장화면을 완료 처리한다.

### 30.21 Claude Code 추가 구현 프롬프트

기존 Phase 0~8을 완료했거나 AI 기능을 별도 branch에서 추가할 때 아래 프롬프트를 사용한다.

```text
CLAUDE.md의 기존 V2 요구사항을 유지하면서
30장 'AI 채팅 추천·동선 플래너'를 구현하라.

최상위 원칙은 항상 모바일 최적화다.
먼저 390×844 모바일 화면과 상태흐름을 구현하고,
360px·갤럭시 실기기 기준을 통과한 뒤에만 PC 화면을 확장하라.
PC 화면을 먼저 만든 뒤 줄이는 방식은 금지한다.

AI는 자연어 요청을 구조화하고 결과를 설명하는 역할만 한다.
업체 사실과 점수는 실제 DB·추천엔진에서 가져오고,
동선은 기존 route optimizer가 계산해야 한다.
AI가 업체, 주소, 전화번호, 개업일, 점수, 방문순서를 생성하거나 추측하면 안 된다.

첫 목표 시나리오는 다음 하나다.
1. 사용자가 모바일 AI추천 탭에서
   '부천 원미구 최적화된 업체 5곳 추천해줘'라고 입력한다.
2. 실제 DB에서 최근 90일·B등급 이상·음식점 제외 조건으로 조회한다.
3. 추천가치와 업체 간 군집성을 함께 반영한 5개 카드를 표시한다.
4. 사용자가 선택·제외·교체할 수 있다.
5. '이 5곳으로 동선 짜줘'라고 입력하거나 CTA를 누른다.
6. 현재위치·종료시간·고정약속을 반영해 route preview를 만든다.
7. 사용자가 확인한 뒤 오늘 동선으로 저장하고 카카오내비를 실행한다.

AI_API_KEY가 없더라도 규칙 기반 Korean command parser와 quick action으로
이 목표 시나리오가 끝까지 작동하도록 구현하라.

작업순서:
A. ai-chat DB migration과 타입
B. Korean command parser 및 단위테스트
C. 추천 tool과 실제 DB 연결
D. 모바일 채팅 UI와 구조화 block renderer
E. 선택·제외·교체
F. route preview 연결
G. offline·idempotency·오류 fallback
H. 모바일 e2e와 갤럭시 검증
I. 마지막으로 PC 확장

한 번에 하나의 bounded task만 수행하고,
각 단계가 끝날 때 lint, typecheck, test, build를 실행하라.
우선 A 작업계획만 보고하고 멈춰라.
```
