# 엘베타깃 CRM

## QDB 신규사업자 DB 기반 아파트 엘리베이터 광고 영업 앱

**Claude Code 개발기획서 v1.0**  
작성 기준일: 2026-08-26  
임시 서비스명: **엘베타깃 CRM**

---

## 0. Claude Code 사용 방법

이 문서를 프로젝트 루트에 `CLAUDE.md` 또는 `docs/PRODUCT_SPEC.md`로 넣는다.

Claude Code를 실행한 뒤 아래처럼 지시한다.

```text
CLAUDE.md 전체를 먼저 읽어라.
문서의 확정 요구사항과 금지사항을 임의로 변경하지 말고,
Phase 0부터 순서대로 구현하라.
각 Phase가 끝날 때마다 타입체크, 린트, 테스트, 빌드를 실행하고
실패한 상태로 다음 Phase에 넘어가지 마라.
```

문서 마지막의 **25. Claude Code 최종 실행 프롬프트**는 그대로 복사해 사용해도 된다.

---

## 1. 프로젝트 개요

### 1.1 개발 목적

QDB에서 내려받은 신규사업자 CSV·엑셀 파일을 PC에서 업로드하면 다음 작업을 자동화하는 내부 영업 앱을 만든다.

1. 음식점처럼 아파트 엘리베이터 광고 효율이 낮은 업종을 자동 제외한다.
2. 병·의원, 약국, 학원, 운동, 뷰티, 주거생활 서비스처럼 아파트 거주민을 대상으로 광고하기 좋은 업종을 선별한다.
3. 최근 개업일, 업종, 주소, 전화번호 확보 여부 등을 계산해 추천점수를 부여한다.
4. 부천·인천을 기본 영업지역으로 보여주되 대구·부산 등 전국 출장지역을 바로 선택할 수 있게 한다.
5. 콜담당자가 PC 또는 휴대폰으로 아웃바운드하고 방문 약속과 메모를 저장한다.
6. 현장영업 담당자가 다음날 모바일에서 방문일정, 주소, 전화번호, 메모를 확인하고 카카오내비를 실행한다.
7. PC와 모바일이 하나의 클라우드 DB를 사용해 즉시 동기화되게 한다.

### 1.2 실제 운영 방식

```mermaid
flowchart TD
    A["PC에서 QDB 파일 업로드"] --> B["컬럼 자동 인식·정제"]
    B --> C["부적합 업종 자동 제외"]
    C --> D["광고 적합도 점수 계산"]
    D --> E["지역별 추천 후보 생성"]
    E --> F["콜담당자 아웃바운드"]
    F --> G["관심·방문약속·메모 저장"]
    G --> H["현장영업 모바일에 즉시 동기화"]
    H --> I["다음날 동선·카카오내비 실행"]
    I --> J["견적·협의·계약 결과 기록"]
```

### 1.3 핵심 사용자

| 역할 | 주 사용기기 | 주요 업무 |
|---|---|---|
| 관리자·현장영업 | PC + 갤럭시 모바일 | DB 업로드, 추천 확인, 방문일정, 내비, 견적·계약 관리 |
| 콜담당자 | PC 중심 + 모바일 보조 | 콜 대기열, 통화결과, 관심도, 방문약속, 수신거부 기록 |

초기에는 2명이 사용하지만, 나중에 직원을 초대할 수 있도록 `workspace`와 `workspace_members` 구조를 처음부터 적용한다.

---

## 2. 제품 형태와 동기화 원칙

### 2.1 제품 형태

- **반응형 웹앱 + PWA**로 개발한다.
- PC에서는 넓은 표, 대량 업로드, 필터, 통계, 일정 관리에 최적화한다.
- 모바일에서는 카드형 목록, 전화, 주소복사, 길찾기, 메모, 일정 확인에 최적화한다.
- 갤럭시에서 홈 화면에 설치할 수 있어야 한다.
- 별도의 안드로이드 네이티브 앱은 MVP에서 만들지 않는다.

### 2.2 PC·모바일 연동의 필수 원칙

브라우저 `localStorage`를 영업 데이터의 원본 저장소로 사용하지 않는다.

- Supabase Postgres를 단일 원본 DB로 사용한다.
- Supabase Auth로 사용자 로그인을 처리한다.
- Supabase Realtime으로 업체 상태, 메모, 방문일정 변경을 다른 기기에 즉시 반영한다.
- 네트워크가 끊기면 모바일에서 작성한 변경사항을 IndexedDB 대기열에 보관하고 재연결 시 서버로 전송한다.
- 서버 저장 성공 전에는 화면에 `동기화 대기`, 성공 후에는 `저장 완료`를 표시한다.
- 같은 레코드를 동시에 수정한 경우 `updated_at`과 `version`을 이용해 충돌을 감지한다.
- 서버 DB가 최종 원본이며, 로컬 데이터는 캐시와 오프라인 대기열로만 사용한다.

### 2.3 권장 기술 스택

| 구분 | 권장 기술 | 선택 이유 |
|---|---|---|
| 프론트·서버 | Next.js App Router + TypeScript | PC·모바일 반응형 UI와 서버 API를 한 프로젝트에서 관리 |
| UI | Tailwind CSS + shadcn/ui + Lucide | 빠른 개발, 모바일 터치 대응, 일관된 관리자 UI |
| DB | Supabase Postgres | 클라우드 저장, SQL 검색, 인덱스, 백업 |
| 인증 | Supabase Auth | 관리자·콜담당자 계정과 세션 관리 |
| 실시간 | Supabase Realtime | PC와 모바일의 상태·일정 즉시 반영 |
| 데이터 캐시 | TanStack Query | 서버 상태 캐시, 재요청, 낙관적 업데이트 |
| 폼·검증 | React Hook Form + Zod | 입력값과 API payload 검증 |
| CSV | Papa Parse | UTF-8 CSV 파싱과 행 단위 처리 |
| XLSX | read-excel-file | QDB 엑셀 읽기 전용 사용 |
| 오프라인 | IndexedDB + idb | 네트워크 단절 시 변경 대기열 |
| 지도·내비 | Kakao Local REST API + Kakao JavaScript SDK | 주소 좌표 변환과 카카오내비 실행 |
| 배포 | Vercel + Supabase | PC와 모바일에서 동일 URL 사용 |
| 테스트 | Vitest + Testing Library + Playwright | 추천엔진, UI, 핵심 영업 흐름 검증 |

패키지는 개발 시작 시점의 **최신 안정 버전**을 사용하되, 설치 후 lockfile을 반드시 커밋한다.

---

## 3. MVP 범위

### 3.1 반드시 구현할 기능

- 이메일·비밀번호 로그인
- 관리자·콜담당자 권한
- QDB CSV·XLSX 업로드
- 한글 인코딩 UTF-8·EUC-KR 대응
- 컬럼 자동 인식과 수동 컬럼 매칭
- 업종 자동 제외·추천
- 추천점수와 추천이유 표시
- 부천·인천 기본지역
- 전국 시·도·시군구 선택
- 최근 30일·3개월·6개월·1년·3년 필터
- 업체명·업종·주소·전화 검색
- 콜 대기열
- 통화결과·메모·다음 연락일 저장
- 방문약속 저장
- PC·모바일 실시간 동기화
- 오늘·내일 방문일정
- 전화 바로걸기
- 주소복사
- 카카오지도·카카오내비 실행
- 중복업체 병합
- 수신거부·연락금지 관리
- 활동이력 보존
- 반응형 UI와 PWA 설치

### 3.2 2차 개발로 미룰 기능

- 아파트 광고매체 재고·가격 DB 연동
- 업체 주소 기준 인근 광고 가능 아파트 자동 추천
- 자동 방문동선 최적화
- 카카오 알림톡·문자 자동 발송
- 견적서 PDF 자동생성
- 계약서 업로드·전자서명
- 직원 실적·수수료 정산
- AI 통화요약
- 완전한 오프라인 지도

2차 기능을 위한 DB 확장 여지는 남기되 MVP 화면에는 빈 메뉴를 만들지 않는다.

---

## 4. 권한 정책

### 4.1 역할

#### ADMIN

- 모든 업체 조회·수정
- QDB 업로드
- 추천규칙 수정
- 사용자 초대·비활성화
- 중복병합
- 데이터 내보내기
- 삭제·복구

#### CALLER

- 같은 워크스페이스 업체 조회
- 콜 대기열 사용
- 통화결과·메모·방문약속 입력
- 수신거부 등록
- 업체 원본정보, 추천규칙, 사용자 권한 삭제·수정 불가

#### FIELD

- 같은 워크스페이스 업체 조회
- 오늘·내일 방문일정 확인
- 전화·내비 실행
- 방문결과·견적·계약단계·메모 입력
- DB 업로드·추천규칙 수정 불가

초기 관리자 계정은 `ADMIN + FIELD` 권한을 함께 가진다.

### 4.2 보안 원칙

- 모든 업무 테이블에 `workspace_id`를 둔다.
- 모든 공개 스키마 테이블에 RLS를 활성화한다.
- 로그인 사용자는 자신이 속한 워크스페이스 데이터만 읽고 쓸 수 있어야 한다.
- Supabase `service_role` 키는 브라우저 코드에 절대 포함하지 않는다.
- 서버 전용 환경변수로만 사용한다.
- QDB 원본 파일은 기본적으로 서버에 보관하지 않는다.
- 업로드 브라우저에서 파싱한 뒤 정제된 행만 서버 API로 전송한다.
- 로그에 전화번호 전체, 인증토큰, 엑셀 원본 행을 출력하지 않는다.
- 공개된 업무용 전화번호만 영업에 사용한다.
- 수신거부 등록 시 이후 콜 대기열에서 즉시 제외한다.
- 탈퇴·비활성 사용자 세션을 만료한다.

---

## 5. 핵심 영업 파이프라인

리드 상태와 활동로그는 분리한다. 전화 한 번을 했다고 리드 상태가 자동으로 계약단계까지 바뀌면 안 된다.

### 5.1 상태값

```ts
export type LeadStatus =
  | "NEW"
  | "CALL_QUEUED"
  | "CALLING"
  | "INTERESTED"
  | "QUOTE_SENT"
  | "VISIT_SCHEDULED"
  | "NEGOTIATING"
  | "WON"
  | "HOLD"
  | "LOST"
  | "DO_NOT_CALL";
```

### 5.2 화면 표시명

| 코드 | 한글 표시 | 의미 |
|---|---|---|
| NEW | 신규 | 추천엔진이 새로 만든 후보 |
| CALL_QUEUED | 콜예정 | 콜담당자 대기열에 담김 |
| CALLING | 통화중 | 연락 시도 또는 재통화 예정 |
| INTERESTED | 관심 | 안내·견적 수신 의사 있음 |
| QUOTE_SENT | 견적발송 | 광고단지·가격 제안 발송 |
| VISIT_SCHEDULED | 방문예정 | 방문일시 확정 |
| NEGOTIATING | 협의중 | 조건·기간·광고물 협의 |
| WON | 계약완료 | 계약 체결 |
| HOLD | 보류 | 추후 연락 |
| LOST | 거절 | 영업종료 |
| DO_NOT_CALL | 수신거부 | 이후 모든 연락목록 제외 |

### 5.3 활동유형

```ts
export type ActivityType =
  | "IMPORT"
  | "CALL_ATTEMPT"
  | "CALL_CONNECTED"
  | "SMS"
  | "KAKAO_MESSAGE"
  | "VISIT"
  | "QUOTE"
  | "STATUS_CHANGE"
  | "MEMO"
  | "DO_NOT_CALL";
```

모든 활동은 작성자, 작성시각, 이전상태, 변경상태를 기록하고 삭제 대신 `is_deleted`로 소프트삭제한다.

---

## 6. QDB 파일 업로드 사양

### 6.1 지원 형식

- `.csv`
- `.xlsx`
- 1차 시트만 기본 분석
- UTF-8, UTF-8 BOM, EUC-KR·CP949 CSV
- 최대 파일크기 기본 50MB
- 최대 행수 기본 100,000행
- 500행 단위 서버 전송
- 대용량 XLSX는 Web Worker에서 파싱해 화면 멈춤을 방지

`.xls` 구형 형식은 MVP에서 지원하지 않는다. 업로드 화면에 `.xlsx`로 다시 저장하라는 안내를 표시한다.

### 6.2 필수 컬럼

| 내부 필드 | 필수 | 자동인식 후보 헤더 |
|---|---:|---|
| business_name | 필수 | 상호명, 사업장명, 업체명, 상호, 법인명, 사업체명 |
| industry_name | 필수 | 업종명, 업태구분명, 업태명, 업태, 영업의종류, 인허가업종, 종목명 |
| address | 필수 | 도로명전체주소, 사업장도로명전체주소, 도로명주소, 소재지전체주소, 사업장주소, 주소 |
| opened_at | 필수 | 인허가일자, 개업일자, 개업일, 개업연월일, 허가일자, 설립일자, 등록일자 |
| phone | 권장 | 소재지전화, 전화번호, 연락처, 사업장전화번호, 대표전화 |
| business_no | 권장 | 사업자등록번호, 사업자번호, 관리번호, 인허가번호 |
| business_status | 선택 | 영업상태명, 영업상태, 상태구분, 폐업여부 |

자동인식하지 못한 필수 컬럼이 있으면 저장을 막고, 사용자가 드롭다운으로 직접 매칭할 수 있게 한다.

### 6.3 업로드 단계

1. 파일 선택 또는 드래그앤드롭
2. 파일 형식·크기 검사
3. 인코딩 감지
4. 헤더 자동인식
5. 필수 컬럼 누락검사
6. 전화번호·날짜·주소 정규화
7. 휴·폐업 및 제외업종 판정
8. 추천점수 계산
9. 업로드 결과 미리보기
10. 사용자 확인 후 적합업체 저장
11. 중복은 새 행 생성 대신 최신 정보 갱신
12. 업로드 실행내역 저장

### 6.4 업로드 미리보기

다음 숫자를 저장 전에 보여준다.

- 전체 행
- 정상 분석
- 광고 추천
- A등급
- B등급
- 음식점 자동 제외
- 기타 부적합 제외
- 휴·폐업 제외
- 필수정보 누락
- 기존 DB 중복
- 새로 저장될 업체
- 업데이트될 업체

사용자는 제외목록을 펼쳐보고 `수동 포함`할 수 있다. 수동 포함 사유와 작성자를 기록한다.

---

## 7. 데이터 정규화 규칙

### 7.1 전화번호

- 숫자 이외 문자를 제거한 `phone_normalized`를 별도 저장한다.
- `02`, 지역번호, 휴대전화, 대표번호 형식을 화면 표시용으로 다시 포맷한다.
- 전화번호가 여러 개면 첫 번째를 대표번호로 저장하고 원본은 `phone_raw`에 보관한다.
- 동일 전화번호가 다른 상호에서 반복되면 중복 후보 경고를 표시한다.

### 7.2 날짜

- 최종 저장형식은 `YYYY-MM-DD`다.
- `20260826`, `2026.08.26`, `2026/08/26`, 엑셀 날짜 serial을 처리한다.
- 미래 날짜, 1900년 이전 날짜는 오류행으로 분류한다.

### 7.3 주소

- 연속 공백, 괄호 안 불필요 문구를 정리한다.
- 원본은 `address_raw`에 보존한다.
- 정규화 주소는 `address_normalized`에 저장한다.
- 주소에서 `province`, `city`, `district`, `dong`을 추출한다.
- `경기도→경기`, `인천광역시→인천`처럼 시도명을 표준화한다.
- Kakao Local REST API로 `latitude`, `longitude`를 얻는다.
- 좌표 변환 실패 시 `geocode_status=FAILED`로 저장하되 업체를 버리지 않는다.
- 관리자 화면에서 주소를 수정하고 재변환할 수 있어야 한다.

### 7.4 중복판정

우선순위는 다음과 같다.

1. 사업자등록번호 또는 관리번호가 같음
2. 정규화 전화번호 + 정규화 주소가 같음
3. 정규화 상호명 + 정규화 주소가 같음
4. 상호명 유사도 90% 이상 + 동일 건물주소

중복 고유키 예시:

```ts
fingerprint = businessNo
  ? sha256(`businessNo:${businessNo}`)
  : sha256(`name:${normalizedName}|address:${normalizedAddress}`);
```

중복업데이트 시 통화이력, 방문일정, 수신거부, 담당자, 계약단계는 덮어쓰지 않는다.

---

## 8. 광고 적합업종 추천엔진

### 8.1 추천 원칙

단순히 최근에 생긴 모든 사업장을 보여주지 않는다. 다음 조건을 만족하는 사업장만 기본 추천목록에 노출한다.

- 아파트 거주자가 고객이 될 가능성이 높음
- 근거리 생활권 광고가 효과적임
- 신규고객 모집 필요성이 큼
- 반복구매·반복방문 또는 상담전환이 가능함
- 전화번호 또는 방문 가능한 주소가 있음
- 영업 중인 사업장임

### 8.2 자동 제외 업종

다음 키워드가 업종명에 포함되면 기본적으로 추천에서 제외한다.

#### 음식·주점

- 일반음식점
- 휴게음식점
- 한식·중식·일식·양식
- 식당·분식·뷔페
- 카페·커피
- 제과·제빵
- 주점·호프·유흥·단란
- 치킨·피자·배달·푸드
- 단체급식
- 식육·축산·수산

#### 주민광고 전환 가능성이 낮은 업종

- 제조공장
- 도매전용
- 창고·물류센터
- 건설현장 사무소
- 농축산 생산시설
- 온라인전용 통신판매
- 본사·지사로만 등록된 실체 없는 주소
- 폐업·휴업·영업정지
- 주소 불명

단, 관리자가 수동으로 포함할 수 있도록 한다. 수동 포함은 `manual_override=true`와 사유를 기록한다.

### 8.3 우선 추천 업종

| 분류 | 주요 키워드 | 업종 기본점수 | 추천이유 예시 |
|---|---|---:|---|
| 의료 | 병원, 의원, 치과, 한의원, 안과, 피부과, 소아과, 산부인과 | 40 | 신뢰가 중요하고 반복내원이 많은 의료 업종 |
| 약국 | 약국 | 38 | 전 연령 주민에게 필요한 근거리 생활 업종 |
| 교육 | 학원, 교습소, 공부방, 독서실, 영어, 수학, 미술, 음악, 태권도 | 36 | 아파트 학부모에게 직접 도달하기 좋음 |
| 운동 | 필라테스, 요가, 헬스, 골프, 체육관, 피트니스 | 34 | 생활권 회원 모집과 장기등록에 적합 |
| 뷰티 | 미용, 헤어, 네일, 피부관리, 에스테틱, 두피, 왁싱 | 32 | 근거리 반복이용과 여성 주민 타깃에 적합 |
| 주거생활 | 이사, 인테리어, 청소, 세탁, 방역, 정수기, 보일러, 에어컨, 입주, 줄눈 | 31 | 아파트 입주민 수요와 직접 연결 |
| 전문서비스 | 법무사, 세무사, 노무사, 행정사, 보험, 공인중개사, 부동산 | 27 | 지역 주민 상담수요 확보 가능 |
| 생활서비스 | 안경, 보청기, 사진관, 스튜디오, 산후조리, 반려동물, 동물병원 | 25 | 아파트 가구와 접점이 많은 생활업종 |

### 8.4 추천점수 계산

총점 100점이다.

| 평가항목 | 최대점수 | 기준 |
|---|---:|---|
| 업종 적합도 | 40 | 위 우선업종표 기준 |
| 개업 최신성 | 25 | 30일 25점, 90일 21점, 180일 17점, 1년 11점, 3년 4점 |
| 연락 가능성 | 10 | 정상 전화번호 8점, 대표번호 형식 보너스 2점 |
| 주소 품질 | 10 | 도로명주소 5점, 시군구 추출 2점, 좌표변환 성공 3점 |
| 현재 선택지역 | 10 | 사용자가 선택한 영업지역과 일치 |
| 데이터 품질 | 5 | 상호·업종·개업일·사업번호가 충분함 |

```ts
score = industryScore
  + freshnessScore
  + contactScore
  + addressScore
  + selectedRegionScore
  + dataQualityScore;
```

### 8.5 등급

| 등급 | 점수 | 처리 방식 |
|---|---:|---|
| A | 85~100 | 즉시 연락할 최우선 후보 |
| B | 70~84 | 집중 영업 후보 |
| C | 55~69 | 기본화면 숨김, 필요 시 조회 |
| 제외 | 0~54 | 제외목록에서만 조회 |

### 8.6 추천이유 생성

점수만 표시하지 말고 사람이 이해할 수 있는 이유를 2~4개 만든다.

예시:

```text
A등급 92점
· 개업 21일 이내
· 아파트 학부모 타깃에 적합한 보습학원
· 전화번호와 도로명주소 확보
· 현재 선택지역인 부천시 소재
```

### 8.7 추천규칙 관리

추천 키워드, 제외 키워드, 점수는 DB의 `recommendation_rules`에서 읽는다.

- 관리자가 화면에서 활성화·비활성화할 수 있어야 한다.
- 코드에만 하드코딩하지 않는다.
- 초기 기본규칙은 seed migration으로 넣는다.
- 규칙 변경 후 기존 업체를 다시 계산하는 `재평가` 기능을 제공한다.
- 규칙 버전과 마지막 평가버전을 업체에 기록한다.

---

## 9. 지역 선택과 출장 운영

### 9.1 기본지역

첫 로그인 기본값은 **부천·인천 주무대**다.

다음 조건을 하나의 빠른 필터로 제공한다.

```sql
province = '인천'
OR (province = '경기' AND city = '부천시')
```

### 9.2 전국 출장지역

- 전국
- 시도 전체
- 시군구
- 읍면동
- 최근 사용지역
- 즐겨찾는 지역

대구·부산 출장 시 해당 지역을 선택하면 같은 추천기준으로 최근 설립 업체가 바로 나타나야 한다.

지역을 바꾸더라도 원본 DB를 다시 업로드할 필요가 없어야 한다.

### 9.3 지역 프리셋

- 부천·인천 주무대
- 대구 출장
- 부산 출장
- 사용자 지정 프리셋

프리셋에는 지역, 개업기간, 최소점수, 업종을 함께 저장한다.

---

## 10. PC 화면 요구사항

### 10.1 공통 레이아웃

왼쪽 고정 메뉴와 오른쪽 작업영역을 사용한다.

메뉴:

1. 대시보드
2. 추천후보
3. 콜관리
4. 방문일정
5. 전체업체
6. DB 업로드
7. 제외·수신거부
8. 추천규칙
9. 설정

### 10.2 대시보드

첫 화면에서 바로 보여줄 정보:

- 선택지역
- 최근 업로드일
- 신규 추천후보 수
- A등급 수
- 오늘 콜 예정
- 오늘·내일 방문예정
- 관심업체
- 견적발송
- 계약완료
- 최근 활동

마케팅용 큰 배너는 넣지 않는다. 업무필터와 추천목록이 첫 화면에 보여야 한다.

### 10.3 추천후보 화면

필터:

- 지역
- 개업기간
- 최소점수
- 등급
- 업종
- 전화번호 보유 여부
- 담당자
- 상태
- 제외 포함 여부

표 컬럼:

- 선택 체크박스
- 추천점수·등급
- 상호명
- 업종
- 주소
- 전화번호
- 개업일
- 추천이유
- 담당자
- 진행상태
- 마지막 통화
- 다음 일정
- 실행버튼

실행버튼:

- 전화
- 주소복사
- 지도
- 콜목록 담기
- 방문예약
- 상세보기

### 10.4 콜관리 화면

콜담당자가 한 업체씩 빠르게 처리할 수 있는 `콜 집중모드`를 제공한다.

표시정보:

- 상호명
- 업종
- 전화번호
- 주소
- 개업일
- 추천점수와 이유
- 최근 통화내역
- 메모
- 주변 광고 가능 단지 영역은 2차 기능 자리만 데이터 구조에 남김

통화결과 버튼:

- 부재
- 통화완료
- 관심
- 방문약속
- 재통화
- 보류
- 거절
- 수신거부

`수신거부`는 확인창을 띄우고 저장 후 콜 대기열에서 즉시 제거한다.

### 10.5 방문일정 화면

- 오늘
- 내일
- 이번 주
- 달력
- 목록
- 지도

방문일정 카드:

- 시간
- 업체명
- 주소
- 전화번호
- 담당자
- 통화메모
- 추천이유
- 주소복사
- 카카오내비
- 방문완료
- 일정변경

---

## 11. 모바일 화면 요구사항

### 11.1 하단 메뉴

- 오늘
- 추천
- 콜
- 일정
- 더보기

### 11.2 오늘 화면

첫 화면에서 다음을 보여준다.

- 오늘 방문 건수
- 다음 방문 시간
- 다음 업체명·주소
- 카카오내비 실행
- 전화하기
- 통화메모
- 오늘 콜예정
- 동기화 상태

### 11.3 업체 카드

- 추천점수 원형 배지
- 등급
- 업체명
- 업종
- 개업일
- 주소
- 전화번호
- 추천이유 2~3개
- 현재상태
- 전화
- 주소복사
- 길찾기
- 콜담기 또는 방문예약

모든 터치버튼은 최소 44px 높이를 확보한다.

### 11.4 모바일 상세화면

- 기본정보
- 추천근거
- 통화이력
- 방문이력
- 메모
- 다음 일정
- 상태변경
- 전화
- 주소복사
- 카카오내비

긴 표를 모바일에 억지로 축소하지 않고 카드와 아코디언으로 변환한다.

---

## 12. 카카오지도·카카오내비 연동

### 12.1 좌표 저장

업체 저장 후 서버에서 주소를 좌표로 변환해 다음을 저장한다.

- `latitude`
- `longitude`
- `geocode_status`
- `geocoded_at`

같은 정규화 주소는 `geocode_cache`에서 재사용해 API 호출을 줄인다.

### 12.2 버튼 동작

#### 주소복사

- Clipboard API 사용
- 성공 시 `주소가 복사되었습니다` 토스트
- Clipboard API 실패 시 텍스트 선택 fallback

#### 지도보기

```text
https://map.kakao.com/link/search/{URL인코딩된주소}
```

#### 카카오내비

좌표가 있으면 Kakao JavaScript SDK의 내비 시작기능을 사용한다.

```ts
Kakao.Navi.start({
  name: business.business_name,
  x: business.longitude,
  y: business.latitude,
  coordType: "wgs84",
});
```

좌표가 없거나 SDK 초기화에 실패하면 카카오지도 주소검색 URL로 fallback한다.

Kakao JavaScript key와 허용 도메인은 배포환경에 등록한다. 비밀 REST API 키는 서버에서만 사용한다.

---

## 13. DB 설계

모든 UUID는 서버에서 생성한다. 시간은 DB에 UTC로 저장하고 화면에서 Asia/Seoul로 표시한다.

### 13.1 workspaces

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | 워크스페이스 |
| name | text | 조직명 |
| default_region_preset_id | uuid nullable | 기본지역 |
| created_at | timestamptz | 생성일 |
| updated_at | timestamptz | 수정일 |

### 13.2 profiles

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK, auth.users FK | 사용자 |
| display_name | text | 표시명 |
| phone | text nullable | 연락처 |
| is_active | boolean | 활성상태 |
| created_at | timestamptz | 생성일 |

### 13.3 workspace_members

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | 멤버십 |
| workspace_id | uuid FK | 조직 |
| user_id | uuid FK | 사용자 |
| role | enum | ADMIN, CALLER, FIELD |
| created_at | timestamptz | 가입일 |

`UNIQUE(workspace_id, user_id, role)` 인덱스를 둔다.

### 13.4 businesses

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | 업체 ID |
| workspace_id | uuid FK | 조직 |
| fingerprint | text | 중복판정값 |
| business_no | text nullable | 사업자·관리번호 |
| business_name | text | 상호명 |
| normalized_name | text | 정규화 상호명 |
| industry_name | text | 업종 |
| industry_category | text | 추천 분류 |
| phone_raw | text nullable | 원본 전화 |
| phone_normalized | text nullable | 검색용 전화 |
| address_raw | text | 원본주소 |
| address_normalized | text | 정규화주소 |
| province | text | 시도 |
| city | text | 시군구 1 |
| district | text nullable | 시군구 2 |
| dong | text nullable | 읍면동 |
| latitude | numeric nullable | 위도 |
| longitude | numeric nullable | 경도 |
| geocode_status | enum | PENDING, SUCCESS, FAILED |
| opened_at | date | 개업·인허가일 |
| source_status | text nullable | 원본 영업상태 |
| score | smallint | 추천점수 |
| grade | enum | A, B, C, EXCLUDED |
| recommendation_reasons | jsonb | 추천근거 배열 |
| rule_version | integer | 평가규칙 버전 |
| manual_override | boolean | 수동 포함·제외 |
| override_reason | text nullable | 수동처리 사유 |
| lead_status | enum | 영업상태 |
| assigned_to | uuid nullable | 담당자 |
| next_action_at | timestamptz nullable | 다음 행동 |
| last_contacted_at | timestamptz nullable | 마지막 연락 |
| do_not_call | boolean | 수신거부 |
| do_not_call_at | timestamptz nullable | 수신거부일 |
| source_file_name | text | 마지막 출처파일 |
| source_import_id | uuid FK | 마지막 업로드 |
| version | integer | 충돌검사용 버전 |
| created_at | timestamptz | 생성일 |
| updated_at | timestamptz | 수정일 |
| deleted_at | timestamptz nullable | 소프트삭제 |

필수 인덱스:

```sql
unique (workspace_id, fingerprint)
index (workspace_id, province, city, opened_at desc)
index (workspace_id, score desc, opened_at desc)
index (workspace_id, lead_status, next_action_at)
index (workspace_id, phone_normalized)
index (workspace_id, do_not_call)
```

### 13.5 import_runs

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | 업로드 실행 |
| workspace_id | uuid FK | 조직 |
| uploaded_by | uuid FK | 실행자 |
| file_name | text | 파일명 |
| file_hash | text | 같은 파일 재업로드 감지 |
| total_rows | integer | 전체행 |
| inserted_rows | integer | 신규 |
| updated_rows | integer | 갱신 |
| excluded_rows | integer | 제외 |
| error_rows | integer | 오류 |
| status | enum | ANALYZING, READY, IMPORTING, DONE, FAILED |
| summary | jsonb | 업로드 결과 |
| created_at | timestamptz | 시작일 |
| completed_at | timestamptz nullable | 완료일 |

### 13.6 activities

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | 활동 |
| workspace_id | uuid FK | 조직 |
| business_id | uuid FK | 업체 |
| activity_type | enum | 활동종류 |
| actor_id | uuid FK | 작성자 |
| title | text | 제목 |
| content | text nullable | 메모 |
| from_status | enum nullable | 이전상태 |
| to_status | enum nullable | 변경상태 |
| metadata | jsonb | 통화결과 등 |
| occurred_at | timestamptz | 실제 활동일 |
| created_at | timestamptz | 등록일 |
| is_deleted | boolean | 소프트삭제 |

### 13.7 appointments

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | 일정 |
| workspace_id | uuid FK | 조직 |
| business_id | uuid FK | 업체 |
| assigned_to | uuid FK | 방문자 |
| starts_at | timestamptz | 방문일시 |
| ends_at | timestamptz nullable | 종료예정 |
| status | enum | SCHEDULED, COMPLETED, CANCELED, NO_SHOW |
| memo | text nullable | 통화·방문메모 |
| route_order | integer nullable | 방문순서 |
| reminder_minutes | integer | 알림시간 |
| created_by | uuid FK | 등록자 |
| created_at | timestamptz | 생성일 |
| updated_at | timestamptz | 수정일 |

### 13.8 recommendation_rules

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | 규칙 |
| workspace_id | uuid nullable | null이면 시스템 기본 |
| rule_type | enum | INCLUDE, EXCLUDE, SCORE |
| category | text | 의료, 음식 등 |
| keyword | text | 판정 키워드 |
| score_value | integer | 점수 |
| priority | integer | 판정순서 |
| is_active | boolean | 활성화 |
| version | integer | 규칙버전 |
| created_at | timestamptz | 생성일 |

### 13.9 saved_region_presets

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | 프리셋 |
| workspace_id | uuid FK | 조직 |
| name | text | 부천·인천 주무대 등 |
| regions | jsonb | 지역목록 |
| days | integer | 개업기간 |
| min_score | integer | 최소점수 |
| industries | jsonb | 업종필터 |
| is_default | boolean | 기본값 |

### 13.10 sync_mutations

오프라인 변경 중복적용 방지를 위한 테이블이다.

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | 클라이언트 생성 mutation ID |
| workspace_id | uuid FK | 조직 |
| user_id | uuid FK | 사용자 |
| entity_type | text | business, activity, appointment |
| entity_id | uuid | 대상 |
| applied_at | timestamptz | 서버 반영일 |

---

## 14. API 설계

모든 API는 인증세션과 워크스페이스 권한을 검사한다. 요청·응답은 Zod로 검증한다.

| Method | Endpoint | 기능 |
|---|---|---|
| GET | `/api/businesses` | 지역·기간·점수·상태·검색 필터와 페이지네이션 |
| GET | `/api/businesses/:id` | 업체 상세와 최근 활동·일정 |
| PATCH | `/api/businesses/:id` | 담당자·상태·메모·다음행동 수정 |
| POST | `/api/imports/analyze` | 업로드 메타데이터와 매핑 검증 |
| POST | `/api/imports/:id/batches` | 정제된 업체 500행 단위 저장 |
| POST | `/api/imports/:id/complete` | 업로드 마감과 집계 |
| GET | `/api/imports/:id` | 진행률·오류행 조회 |
| POST | `/api/businesses/:id/activities` | 통화·방문·메모 등록 |
| POST | `/api/businesses/:id/appointments` | 방문일정 등록 |
| PATCH | `/api/appointments/:id` | 일정수정·완료·취소 |
| POST | `/api/businesses/:id/do-not-call` | 수신거부 등록 |
| POST | `/api/recommendations/recalculate` | 추천점수 재계산 |
| POST | `/api/geocode` | 서버에서 주소 좌표변환 |
| POST | `/api/sync/batch` | 오프라인 변경 일괄반영 |

목록 API는 기본 50개, 최대 100개 페이지 크기를 사용한다. 대량 데이터를 한 번에 브라우저로 내려보내지 않는다.

---

## 15. 실시간 동기화 설계

### 15.1 구독 대상

- `businesses`: 상태, 담당자, 점수, 다음행동
- `activities`: 새 통화·방문·메모
- `appointments`: 방문일정 추가·변경·취소

### 15.2 동기화 흐름

```mermaid
sequenceDiagram
    participant C as "콜담당자 PC"
    participant DB as "Supabase DB"
    participant M as "현장영업 모바일"
    C->>DB: 방문약속 저장
    DB-->>C: 저장 성공
    DB-->>M: Realtime 변경 알림
    M->>M: 오늘 일정 즉시 갱신
    M->>DB: 방문완료·메모 저장
    DB-->>C: Realtime 변경 알림
```

### 15.3 오프라인 변경

1. 모바일 요청 실패
2. 클라이언트가 `mutation_id`와 payload를 IndexedDB에 저장
3. 화면에 `동기화 대기 1건` 표시
4. 온라인 복귀 감지
5. `/api/sync/batch`로 전송
6. 서버는 `sync_mutations.id`로 중복 확인
7. 성공한 항목만 로컬 대기열에서 제거
8. 충돌 시 최신 서버값과 사용자의 로컬값을 비교창에 표시

전화걸기와 카카오내비 실행은 오프라인에서도 가능하지만, 주소·전화번호는 마지막으로 캐시된 값만 사용한다.

---

## 16. PWA 요구사항

- `app/manifest.ts` 또는 동일한 Web App Manifest 구현
- 앱명 `엘베타깃 CRM`
- `display: standalone`
- 테마색과 아이콘
- 갤럭시 Chrome에서 홈 화면 설치
- PC Chrome·Edge 설치 지원
- 마지막 방문목록과 오늘 일정 캐시
- 로그아웃 시 민감 캐시 삭제
- 새 버전 배포 시 업데이트 안내
- 오프라인일 때 상단에 명확한 배너
- 푸시알림은 2차 기능으로 분리하되 일정 리마인드 구조는 준비

---

## 17. UI·디자인 원칙

### 17.1 톤앤매너

- 내부 영업도구다운 신뢰감
- 진한 네이비·딥그린 기반
- 추천 A등급은 초록
- 콜예정은 주황
- 방문예정·계약은 청록
- 제외·수신거부는 빨강
- 과도한 그라데이션과 마케팅용 영웅이미지 금지

### 17.2 사용성

- 첫 화면에 지역, 기간, 점수 필터와 추천결과가 보여야 한다.
- 저장 중 중복클릭을 막는다.
- 성공·실패를 토스트로 알린다.
- 빈 화면에는 다음 행동을 안내한다.
- 모바일 전화·길찾기 버튼은 엄지로 누르기 쉽게 배치한다.
- 상태색에만 의존하지 않고 텍스트와 아이콘을 함께 쓴다.
- 키보드 탐색과 화면읽기용 label을 적용한다.
- 로딩·빈값·오류·권한없음·오프라인 상태를 각각 구현한다.

---

## 18. 폴더 구조

```text
src/
├─ app/
│  ├─ (auth)/login/page.tsx
│  ├─ (app)/layout.tsx
│  ├─ (app)/dashboard/page.tsx
│  ├─ (app)/businesses/page.tsx
│  ├─ (app)/businesses/[id]/page.tsx
│  ├─ (app)/calls/page.tsx
│  ├─ (app)/appointments/page.tsx
│  ├─ (app)/imports/page.tsx
│  ├─ (app)/rules/page.tsx
│  ├─ api/
│  ├─ manifest.ts
│  └─ globals.css
├─ components/
│  ├─ layout/
│  ├─ dashboard/
│  ├─ businesses/
│  ├─ calls/
│  ├─ appointments/
│  ├─ imports/
│  └─ ui/
├─ features/
│  ├─ auth/
│  ├─ importer/
│  ├─ recommendation/
│  ├─ crm/
│  ├─ appointments/
│  ├─ geocoding/
│  └─ sync/
├─ lib/
│  ├─ supabase/
│  ├─ kakao/
│  ├─ validation/
│  └─ utils/
├─ workers/
│  └─ import.worker.ts
└─ types/
supabase/
├─ migrations/
├─ seed.sql
└─ tests/
tests/
├─ unit/
├─ integration/
└─ e2e/
```

기능 로직을 페이지 컴포넌트 안에 몰아넣지 않는다. 추천엔진, 파일파서, 주소정규화, 동기화는 각각 독립모듈로 만든다.

---

## 19. 환경변수

```bash
NEXT_PUBLIC_APP_URL=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
KAKAO_REST_API_KEY=
NEXT_PUBLIC_KAKAO_JAVASCRIPT_KEY=
```

규칙:

- `.env.local`은 커밋하지 않는다.
- `.env.example`에는 키 이름만 둔다.
- 브라우저에서 필요한 키만 `NEXT_PUBLIC_`을 붙인다.
- Supabase service role과 Kakao REST key는 서버 코드에서만 사용한다.
- 운영·개발 Supabase 프로젝트를 분리한다.

---

## 20. 개발 단계

### Phase 0. 프로젝트 초기화

- Next.js TypeScript 프로젝트
- Tailwind·shadcn/ui
- ESLint·Prettier
- Vitest·Playwright
- 환경변수 검증
- 기본 레이아웃
- `README.md`, `CLAUDE.md`, `.env.example`

완료조건:

- 개발서버 실행
- 타입체크·린트·빌드 통과
- 모바일·PC 기본 레이아웃 확인

### Phase 1. 인증·워크스페이스·DB

- Supabase 연결
- migration 작성
- Auth 로그인
- 프로필·역할
- RLS 정책
- 초기 관리자·콜담당자 초대 흐름

완료조건:

- 로그인하지 않으면 앱 접근 불가
- 다른 워크스페이스 데이터 접근 테스트 실패
- 권한별 메뉴·API 제한 통과

### Phase 2. QDB 업로드

- CSV·XLSX 파서
- 인코딩·날짜·전화·주소 정규화
- 자동 컬럼매핑과 수동매핑
- 업로드 미리보기
- 중복판정
- 배치저장
- 업로드 이력

완료조건:

- 샘플 10,000행 업로드
- 화면 멈춤 없이 진행률 표시
- 같은 파일 재업로드 시 중복행 미생성

### Phase 3. 추천엔진

- 추천·제외규칙 seed
- 점수계산
- 등급
- 추천이유
- 관리자 규칙화면
- 재평가 작업

완료조건:

- 음식점이 추천목록에 나오지 않음
- 의료·학원·운동·뷰티 등은 기준점수에 맞게 나옴
- 경계값 단위테스트 통과

### Phase 4. CRM·콜·일정

- 추천후보 목록
- 콜 대기열
- 통화결과
- 활동로그
- 방문약속
- 수신거부
- 오늘·내일 일정

완료조건:

- 콜담당자가 방문약속 저장
- 관리자 모바일 일정에 즉시 반영
- 수신거부 업체가 모든 콜목록에서 제거

### Phase 5. 모바일·PWA·카카오

- 모바일 카드 UI
- 전화
- 주소복사
- 카카오지도
- 좌표변환
- 카카오내비
- PWA manifest·설치
- IndexedDB 오프라인 대기열

완료조건:

- 갤럭시 홈 화면 설치
- 방문카드에서 전화·내비 실행
- 오프라인 메모가 재연결 후 서버에 반영

### Phase 6. 검증·배포

- 성능 최적화
- 보안검사
- RLS 테스트
- 오류·빈화면·오프라인 상태
- 반응형 E2E
- Vercel 배포
- 운영계정 설정
- 백업·복구 문서

완료조건:

- 타입체크·린트·단위·통합·E2E·빌드 모두 통과
- 운영 URL에서 PC·모바일 실시간 연동 확인

---

## 21. 필수 테스트 시나리오

### 21.1 추천엔진

1. 일반음식점은 0점·제외다.
2. 신규 치과는 A등급이다.
3. 개업 3년 이상 업체는 최신성 점수를 거의 받지 않는다.
4. 전화번호가 없으면 연락 가능성 점수를 받지 않는다.
5. 주소가 불완전해도 버리지 않고 주소품질 점수만 낮춘다.
6. 수동 포함은 자동 제외보다 우선한다.
7. 수동 제외는 높은 점수보다 우선한다.

### 21.2 업로드

1. UTF-8 CSV 정상처리
2. CP949 CSV 정상처리
3. XLSX 날짜 serial 정상처리
4. 헤더명이 달라도 alias로 자동매칭
5. 필수컬럼 누락 시 저장 차단
6. 동일 사업자번호 중복갱신
7. 동일 전화·주소 중복경고
8. 100,000행 파일 진행률 표시
9. 부분실패 후 재시도해도 중복 없음

### 21.3 CRM

1. 콜담당자가 `CALL_QUEUED→INTERESTED` 변경 가능
2. 콜담당자는 추천규칙 삭제 불가
3. 방문약속 저장 시 일정과 활동로그 동시 생성
4. 수신거부 등록 후 콜 대기열 즉시 제외
5. 업체 원본정보 재업로드 후 기존 활동이력 유지

### 21.4 동기화

1. PC 상태변경이 모바일에 3초 안에 반영
2. 모바일 방문완료가 PC에 3초 안에 반영
3. 오프라인 메모가 재연결 후 한 번만 저장
4. 동시수정 충돌을 감지
5. 로그아웃 후 다른 사용자가 이전 캐시를 보지 못함

### 21.5 모바일

1. 갤럭시 세로 화면에서 가로스크롤 없이 사용
2. 전화버튼 `tel:` 실행
3. 주소복사 성공토스트
4. 좌표가 있으면 카카오내비 실행
5. 좌표가 없으면 카카오지도 검색 fallback
6. PWA 설치 후 standalone 실행

---

## 22. 완료 승인 기준

다음 조건이 모두 충족되어야 MVP 완료로 본다.

- QDB CSV·XLSX를 PC에서 업로드할 수 있다.
- 음식점 등 제외업종이 추천결과에서 숨겨진다.
- 적합업종만 점수와 이유를 받아 표시된다.
- 부천·인천이 기본으로 열린다.
- 대구·부산 등 전국 지역을 선택할 수 있다.
- 콜담당자가 통화결과와 방문약속을 저장할 수 있다.
- 관리자·현장영업 모바일에 일정이 즉시 나타난다.
- 전화·주소복사·카카오내비가 동작한다.
- PC와 모바일이 같은 로그인과 클라우드 DB를 사용한다.
- 수신거부 업체는 이후 연락목록에서 완전히 제외된다.
- 재업로드해도 활동·일정·상태가 사라지지 않는다.
- 모바일 PWA 설치가 가능하다.
- 모든 주요 변경에 활동이력이 남는다.
- RLS와 역할권한 테스트가 통과한다.
- 타입체크·린트·테스트·운영빌드가 통과한다.

---

## 23. 개발 시 금지사항

- 영업데이터를 `localStorage`에만 저장하지 않는다.
- Supabase service role 키를 클라이언트에 노출하지 않는다.
- 모든 업종을 추천하지 않는다.
- 음식점 제외를 단순 화면필터로만 처리하지 않는다.
- 원본업체 재업로드 시 활동이력과 영업상태를 덮어쓰지 않는다.
- 수신거부 업체를 재업로드로 다시 콜목록에 넣지 않는다.
- 10만 행 데이터를 한 번에 API payload로 보내지 않는다.
- 추천점수를 UI 컴포넌트 안에서 계산하지 않는다.
- 페이지 파일 하나에 DB·파싱·추천·UI 로직을 전부 넣지 않는다.
- 모바일에서 PC 표를 축소해 보여주지 않는다.
- 미구현 메뉴와 가짜 버튼을 남기지 않는다.
- 샘플 데이터를 실제 DB처럼 표시하지 않는다.
- 테스트 실패 상태로 배포하지 않는다.

---

## 24. 공식 기술 참고자료

- Next.js PWA 가이드: https://nextjs.org/docs/app/guides/progressive-web-apps
- Supabase Auth: https://supabase.com/docs/guides/auth
- Supabase Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase API 보안: https://supabase.com/docs/guides/api/securing-your-api
- Supabase Realtime Postgres Changes: https://supabase.com/docs/guides/realtime/postgres-changes
- Kakao JavaScript SDK 시작: https://developers.kakao.com/docs/en/javascript/getting-started
- Kakao Navi JavaScript: https://developers.kakao.com/docs/en/kakaonavi/js

---

## 25. Claude Code 최종 실행 프롬프트

아래를 Claude Code에 그대로 전달한다.

```text
당신은 시니어 풀스택 개발자이자 제품개발 책임자다.

프로젝트 루트의 CLAUDE.md를 처음부터 끝까지 읽고,
그 문서를 엘베타깃 CRM의 확정 제품요구사항으로 사용하라.

목표:
QDB에서 내려받은 신규사업자 CSV/XLSX를 PC에서 업로드하면
음식점 등 아파트 엘리베이터 광고 부적합 업종을 제외하고,
병의원·약국·학원·운동·뷰티·주거생활 서비스 등 적합업체를
추천점수와 이유로 정렬하는 PC·모바일 연동 PWA를 만든다.

핵심 운영:
1. 부천·인천을 기본 영업지역으로 한다.
2. 대구·부산 등 전국 시도·시군구를 언제든 선택할 수 있다.
3. 콜담당자가 먼저 아웃바운드하고 통화결과·메모·방문약속을 저장한다.
4. 현장영업 담당자는 다음날 갤럭시 모바일에서 일정과 메모를 보고
   전화·주소복사·카카오내비를 실행한다.
5. PC와 모바일은 Supabase 클라우드 DB와 Realtime으로 즉시 동기화한다.
6. localStorage는 영업데이터의 원본 저장소로 사용하지 않는다.

기술기준:
- Next.js App Router, TypeScript
- Tailwind CSS, shadcn/ui
- Supabase Postgres, Auth, Realtime, RLS
- TanStack Query, Zod, React Hook Form
- CSV/XLSX 브라우저 파싱과 500행 배치 업로드
- IndexedDB 오프라인 변경 대기열
- Kakao Local REST API와 Kakao JavaScript SDK
- Vitest, Testing Library, Playwright
- Vercel 배포

개발방법:
1. 먼저 CLAUDE.md 요구사항에서 구현 체크리스트를 생성하라.
2. Phase 0부터 Phase 6까지 순서대로 개발하라.
3. DB migration과 RLS 정책을 먼저 작성하고 테스트하라.
4. 추천엔진, 파일파서, 주소정규화, 중복판정은 순수함수로 분리하라.
5. 추천·제외 키워드는 DB seed로 관리하고 관리자 화면에서 수정 가능하게 하라.
6. 각 Phase 종료 시 타입체크, 린트, 단위테스트, 관련 E2E, 빌드를 실행하라.
7. 오류를 해결하기 전 다음 Phase로 넘어가지 마라.
8. 미구현 가짜 버튼, 빈 메뉴, 실제처럼 보이는 샘플데이터를 남기지 마라.
9. 비밀키를 코드나 Git에 넣지 마라.
10. 완료 후 README에 설치, Supabase 설정, Kakao 키 설정, 배포,
    관리자·콜담당자 계정 생성방법을 초보자도 따라할 수 있게 작성하라.

먼저 현재 폴더를 검사하고 기존 코드가 있으면 보존해야 할 부분을 보고하라.
새 프로젝트라면 Phase 0을 시작하라.
질문이 꼭 필요한 경우에만 한 번에 최대 3개로 묻고,
그 외에는 CLAUDE.md 기준으로 합리적으로 결정해 계속 진행하라.
```

---

## 26. 실제 QDB 파일을 받은 뒤 반드시 보정할 항목

현재 문서는 여러 형태의 QDB 컬럼명을 대응하도록 설계했다. 실제 QDB 원본 파일 1개를 확보하면 개발자는 다음을 최종 점검해야 한다.

1. 정확한 시트명
2. 실제 헤더 행 위치
3. 상호명 컬럼
4. 업종·업태·종목 컬럼 조합
5. 도로명·지번주소 우선순위
6. 개업일·인허가일 컬럼
7. 휴·폐업 상태값
8. 전화번호 데이터형식
9. 사업자번호·관리번호 중복률
10. 음식점 제외키워드의 오탐·누락
11. 적합업종 추천점수 분포
12. 부천·인천 실제 추천결과 50건 수동검수

실제 파일 보정이 끝나기 전 추천엔진을 완성으로 간주하지 않는다.
