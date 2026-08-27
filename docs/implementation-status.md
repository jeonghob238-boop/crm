# 구현 현황 진단 (V2 Phase 0)

**진단일:** 2026-08-27
**대상 명세:** `docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md` (V2)
**이전 명세:** `docs/PRODUCT_SPEC.md` (V1) — 제품 방향에 관해서는 V2가 우선한다 (V2 §0).

이 문서는 V2 §0.2 4항과 §22 Phase 0의 완료조건으로 요구되는 재사용·추가·보류 기록이다.

---

## 1. 기존 앱 baseline

V1 기준 Phase 0~5가 구현되어 있고, 진단 시점에 모두 통과했다.

| 검사 | 결과 |
|---|---|
| `npm run typecheck` | 통과 |
| `npm run lint` | 통과 (경고 0) |
| `npx vitest run` | 18개 파일 / **114개 테스트 통과** |

- 프레임워크: Next.js 16.3.3 (App Router) + React 19.2.8 + TypeScript
- DB/인증/실시간: Supabase Postgres + Auth + Realtime, RLS 적용, 로컬 포트 54721~54727
- UI: Tailwind v4 + shadcn/ui(base-ui) + Lucide, next-themes, sonner
- 상태/검증: TanStack Query, Zod v4, React Hook Form
- 테스트: Vitest 4 + Testing Library + Playwright
- 배포: 미배포 (Vercel 예정)
- **AWS·MySQL 기존 인프라는 없다.** V2 §0.3의 조건에 따라 기본안인 **Supabase Postgres를 유지**한다.

기존 마이그레이션 8개가 적용되어 있다.

```
20260826010000_schema.sql               workspaces, profiles, workspace_members,
                                        recommendation_rules, import_runs, businesses,
                                        activities, appointments, saved_region_presets,
                                        sync_mutations
20260826020000_functions_triggers.sql
20260826030000_rls_policies.sql
20260826040000_grants.sql
20260826050000_business_road_address_flag.sql
20260826060000_seed_recommendation_rules.sql
20260826070000_realtime_publication.sql
20260826080000_geocode_cache.sql
```

---

## 2. 그대로 재사용 (REUSE)

V2로 전환해도 손대지 않는다. 전면 재작성 금지 원칙(V2 §0.3)의 적용 대상이다.

| 영역 | 위치 | 재사용 근거 |
|---|---|---|
| 인증·워크스페이스·RLS | `src/features/auth/`, `supabase/migrations/2026082603*` | V2 §19의 역할(ADMIN/CALLER/FIELD)과 워크스페이스 격리 요구가 V1과 동일 |
| 추천 점수엔진 (순수함수) | `src/features/recommendation/*-score.ts`, `grade.ts`, `reasons.ts`, `score-business.ts` | V2 §10도 100점 모델. 배점 재조정만 필요하고 구조는 그대로 (아래 CHANGE 참조) |
| 규칙 DB화 + 관리자 화면 | `recommendation_rules` 테이블, `fetch-rules.ts`, `rules-manager.tsx`, `/rules` | V2 §16.14가 동일 요구. `CODE`/`REGEX` match 방식만 추가하면 된다 |
| 주소 정규화 | `src/features/importer/normalize-address.ts` | 시도명 표준화·약칭 처리 로직은 소스가 바뀌어도 유효 |
| 전화·날짜·상호 정규화 | `normalize-phone.ts`, `normalize-date.ts`, `normalize-name.ts` | 공공 API 응답에도 그대로 적용된다 |
| CRM (상태·활동·약속) | `src/features/businesses/`, `src/components/calls/`, `appointments` 테이블 | V2 §15 리드상태·활동모델이 V1과 거의 동일 |
| 실시간 동기화 | `src/features/realtime/realtime-refresher.tsx` | StrictMode 경합 버그까지 해결된 상태. V2 §18.1 그대로 충족 |
| 오프라인 mutation 큐 | `src/lib/offline/`, `src/features/offline/`, `sync_mutations` 테이블 | V2 §18.2와 요구가 일치 |
| 지오코딩 캐시 | `src/lib/kakao/geocode.ts`, `geocode_cache` 테이블 | V2 §12.5 캐시 요구를 이미 만족 |
| PWA | `src/app/manifest.ts`, `public/icon-*.png` | V2 §13.6 그대로 |

---

## 3. 변경 필요 (CHANGE)

| 항목 | 현재 | V2 요구 | 영향 |
|---|---|---|---|
| 개업일 신뢰도 | `opened_at_source` (LICENSE_DATE / PORTAL_REGISTERED_AT / UNKNOWN) | `business_start_date` + `start_date_basis` + `start_date_confidence` (V2 §8.1~8.2) | 컬럼 추가 마이그레이션. 기존 값은 매핑 가능 |
| 신규 구간 | 30/90/180/365/3년 점수 티어 | `S`(0~14) `A`(15~30) `B`(31~90) `C`(91~180) `OLD`(181+) `UNKNOWN` (V2 §8.3) | `freshness-score.ts` 배점 재조정 + `freshness_tier` 컬럼 |
| 전화번호 배점 | 연락 가능성 10점 | **전화번호 없음이 제외 조건이 아님** (V2 §2.3). 방문 우선 | `contact-score.ts` 가중치 하향, 제외 규칙에서 분리 |
| 좌표 | Kakao geocoding 필수 | 심평원 응답에 `XPos`/`YPos` 포함 → 의료·약국은 **지오코딩 불필요** | `geocode-business.ts`에 "소스 제공 좌표 우선" 분기 추가 |
| 업체 식별 | `fingerprint` 단일 컬럼 | 5단계 우선순위 + `duplicate_review_queue` (V2 §8.4) | 신규 테이블 + 매칭 모듈 |
| QDB 업로드 | 핵심 수집경로 | **핵심에서 제외**, 보조 수단으로 강등 (V2 §6.2) | 코드는 유지하되 메뉴 우선순위 하향. **삭제하지 않는다** |

---

## 4. 신규 추가 (ADD)

V2에만 있는 것들. 아직 구현되지 않았다.

- `data_sources`, `source_sync_runs`, `raw_business_events`, `business_source_records`,
  `duplicate_review_queue`, `route_plans`, `route_stops`, `travel_time_cache`, `field_ratings` 테이블 (V2 §16)
- `PublicDataConnector` 인터페이스와 커넥터 구현 (V2 §22 Phase 2)
- 페이지네이션·재시도·checkpoint·quarantine 파이프라인 (V2 §7.3)
- true-new classifier (V2 §8.2)
- 관리자 연결진단 `GET /api/admin/diagnostics/public-data` (V2 §5.5)
- 매일 04:30 KST 수집 cron (V2 §7.1)
- 동선 최적화 엔진과 순차 카카오내비 (V2 §12)
- 모바일 방문결과 bottom sheet (V2 §13.4)

---

## 5. 비밀정보 처리 결과 (V2 §5)

- 키 파일 위치: `API/API KEY.txt` — **파일명만 확인했고 값은 어떤 출력에도 노출하지 않았다.**
- 이 저장소는 **git 저장소가 아니다** (`git init` 미실행). 따라서 키가 Git에 추적된 이력은 없다.
- 그럼에도 `.gitignore`에 V2 §5.4 패턴과 `/API/`를 선반영했다. `git init` 시점에 바로 보호된다.
- 파일 구조: 라벨 3줄 + 키 3줄. **세 키의 값은 서로 동일**하다 — 공공데이터포털 계정 공용 인증키 1개다.
  - `[개발계정]건강보험심사평가원_병원정보서비스`
  - `[개발계정]건강보험심사평가원_약국정보서비스`
  - `[개발계정]국세청_사업자등록정보 진위확인 및 상태조회 서비스`
- 키 형식: 순수 영숫자 64자. `%`, `+`, `/`, `=` 를 포함하지 않는다.
  → **decoded 형태와 encoded 형태가 동일**하므로 이중 인코딩 위험이 없다.
  V2 §5.3의 기본 방침대로 `PUBLIC_DATA_SERVICE_KEY_DECODED` + `URLSearchParams` 1회 인코딩을 채택한다.
  `PUBLIC_DATA_SERVICE_KEY_ENCODED`는 `.env.example`에 이름만 두고 사용하지 않는다.
- `.env.local`에 값을 기록했고, `.env.example`에는 변수 이름과 설명만 두었다.

---

## 6. 실제 API 연결 검증 결과

키 값·요청 URL 전체를 출력하지 않고 응답 헤더와 건수만 확인했다.

| 서비스 | 엔드포인트 | 결과 |
|---|---|---|
| 병원정보서비스 | `http://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList` | **정상** `resultCode=00 NORMAL SERVICE.` / `totalCount=79,812` |
| 약국정보서비스 | `http://apis.data.go.kr/B551182/pharmacyInfoService/getParmacyBasisList` | **정상** `resultCode=00 NORMAL SERVICE.` |

### 6.1 문서와 실제가 다른 점 (중요)

`API/OpenAPI활용가이드_건강보험심사평가원(병원정보서비스)_210616.docx` (v1.2, 2021-06-16)에 적힌
`hospInfoService1/getHospBasisList1` 은 **폐기되었다.**
호출하면 `returnReasonCode=12 NO_OPENAPI_SERVICE_ERROR (해당 오픈API 서비스가 없거나 폐기됨)` 를 반환한다.

현재 유효한 경로는 `hospInfoServicev2/getHospBasisList` 다 (실호출로 확인).
약국은 문서대로 `pharmacyInfoService/getParmacyBasisList` 가 그대로 유효하다.
(오퍼레이션명의 `Parmacy` 오타는 원 명세 그대로이며 고치면 안 된다.)

**커넥터는 문서가 아니라 실호출로 검증된 이 경로를 사용한다.**

### 6.2 응답 필드 (병원·약국 공통)

`ykiho`(암호화 요양기호, source_record_id), `yadmNm`(기관명), `clCd`/`clCdNm`(종별),
`sidoCd`/`sidoCdNm`, `sgguCd`/`sgguCdNm`, `emdongNm`, `postNo`, `addr`, `telno`,
`estbDd`(**개설일자, YYYYMMDD**), `XPos`/`YPos`(경위도). 병원은 진료과목별 의사 수가 추가된다.

의미가 큰 두 가지:

1. `estbDd`가 **실제 개설일자**다 → V2 §8.2의 `basis=OPENED_AT`, `confidence=HIGH`.
   V1의 QDB 포털 등록일(`PORTAL_REGISTERED_AT`, 추정값)보다 신뢰도가 근본적으로 높다.
2. `XPos`/`YPos`가 응답에 포함된다 → **의료·약국은 Kakao 지오코딩 없이 좌표를 확보**한다.
   Kakao 키가 아직 발급되지 않은 현재 상태에서도 동선엔진을 개발·검증할 수 있다.

### 6.3 API 제약

- 개발계정 트래픽: **일 1,000건**. 전국 병원 79,812건을 `numOfRows=1000`으로 훑으면 약 80건을 소비한다.
- **개설일자(`estbDd`) 범위 검색 파라미터가 없다.** V2 §7.1의 "D-7 ~ 오늘" 조회를 API 파라미터로 표현할 수 없다.
  → 시도·시군구 단위로 조회한 뒤 `estbDd`를 **수집측에서 필터링**해야 한다.
  → 영업지역(인천·부천 등)만 매일 조회하면 일 1,000건 한도 안에서 충분하다.
- 응답 표준은 XML이고 `_type=json` 을 붙이면 JSON을 준다.
- 초당 최대 30 TPS.

### 6.4 지역코드 전수 수집 결과

HIRA는 시도·시군구 코드 조회 오퍼레이션을 제공하지 않는다. 병원정보서비스 전체 79,812건을
`numOfRows=1000`으로 80페이지 훑어 **259개 시군구 / 17개 시도** 코드표를 만들었고
`src/features/public-data/regions/hira-regions.json`에 커밋했다. 이 파일이 유일한 출처다.

추측으로는 절대 맞출 수 없는 함정이 셋 있다. 셋 다 **오류 없이 조용히 틀린 결과**를 만든다.

1. **시도코드가 표준 행정코드와 다르다.** `220000=인천`, `230000=대구`로 흔한 배열과 뒤바뀌어 있다.
   `410000`은 경기가 아니라 세종시다. (첫 시도에서 실제로 여기에 걸려 0건이 나왔다.)
2. **부천시는 폐지된 3개 구로 쪼개져 있다.** 부천시는 2016년 구를 폐지했지만 HIRA는 여전히
   소사구(310301)·오정구(310302)·원미구(310303)를 쓴다. §9.1의 부천 영업지역은 세 코드를 모두
   조회해야 완성된다.
3. **광주광역시가 두 시도코드에 걸쳐 있다.** `240000=광주`에는 동구·북구뿐이고 서구·광산구·남구는
   `360000=전남광주`에 전남 시군들과 섞여 있다. 동구·북구는 양쪽에 중복 등장한다.

인천 시군구명에는 2026년 개편(제물포구·영종구·서해구·검단구)이 반영되어 있어 데이터는 최신이다.
이 세 함정은 `tests/unit/public-data/hira-regions.test.ts`가 고정하고 있어, HIRA가 코드체계를
바꾸면 잘못된 수집이 일어나기 전에 테스트가 먼저 깨진다.

### 6.5 부천·인천 실제 샘플 조회 (V2 §28 확인항목)

실측 지역코드로 기본 영업지역을 실제 조회했다. 2026-08-27 기준.

| 지역 | 조회 코드 | 기관수 | 최근 180일 개설 |
|---|---|---:|---:|
| 부천 원미구 | 310000 / 310303 | 701 | 11 |
| 부천 소사구 | 310000 / 310301 | 284 | 3 |
| 부천 오정구 | 310000 / 310302 | 190 | 2 |
| 인천 부평구 | 220000 / 220003 | 680 | 4 |
| 인천 남동구 | 220000 / 220006 | 757 | 5 |
| 부천 원미구 약국 | 310000 / 310303 | 233 | 8 |
| **합계** | | **2,845** | **33** |

신규 구간별로는 **90일 이내 14건, 30일 이내 3건, 14일 이내 2건**이다.
가장 신규인 곳은 **개설 7일째 곰치과의원(인천 부평구)** — §8.3의 `S`급 즉시방문 최우선 후보다.

확인된 사실:

- 조회된 모든 기관에 **좌표가 들어 있었다.** 지오코딩 대기열 없이 바로 동선에 넣을 수 있다.
- **전화번호가 없는 신규 업체가 실제로 존재한다** (상동메가빅약국 33일째, 소망한의원 37일째).
  §2.3·§9.4의 "전화번호 없음은 제외 조건이 아니다"가 가정이 아니라 실제 상황임을 확인했다.
- 5개 구 + 약국 1개를 조회하는 데 API 호출 6건을 썼다. 일 1,000건 한도에 여유가 크다.
- 이 물량(주당 한 자릿수~십여 건)은 의료·약국만의 수치다. LOCALDATA가 붙으면 크게 늘어난다.

---

## 7. 보류 / 확인 필요 (BLOCKED)

| 항목 | 상태 | 필요한 조치 |
|---|---|---|
| **LOCALDATA (지방행정인허가데이터개방)** | **키 없음** | V2 §6.1이 **1차 소스**로 지정했는데 `API/API KEY.txt`에 키가 없다. 체육·미용·숙박·학원 등 **비의료 업종 전체의 발견 경로가 현재 없다.** localdata.go.kr 또는 공공데이터포털에서 별도 활용신청이 필요하다 |
| 시도교육청 학원·교습소 API | 키 없음 | 교육청별 개별 신청. V2 §6.1이 커넥터 분리를 명시 |
| Kakao REST / JavaScript 키 | `local-dev-placeholder` | 동선엔진의 이동시간 조회와 내비 실행에 필요. 단, 의료·약국은 좌표가 소스에 포함되어 지오코딩 없이 진행 가능 |
| 국세청 사업자등록 상태조회 | 키 있음 | V2 §6.2의 **검증용 보조 소스**. 발견 API로 쓰지 않는다. 심평원 응답에 사업자번호가 없어 당장 연결할 대상이 없다 → Phase 3 이후로 보류 |

### 7.1 커버리지에 대한 정직한 진술

현재 확보된 키로 도달 가능한 범위는 **의료기관과 약국뿐**이다.
V2 §6.3이 요구하는 대로, 앱은 "전국 모든 신규사업장"이라고 표시하지 않고
업종·지역별 커버리지를 `정상 / 일부 / 미지원 / 오류`로 구분해 표시한다.

V2 §9.2 우선 추천 업종 대비 실제 커버리지는 다음과 같다.

| V2 우선 추천 업종 | 소스 | 현재 상태 |
|---|---|---|
| 의료 (병원·의원·치과·한의원) | HIRA 병원정보서비스 | **가능** |
| 약국 | HIRA 약국정보서비스 | **가능** |
| 교육 (학원·교습소) | 시도교육청 API | 키 없음 |
| 운동·뷰티·주거생활·생활서비스 | LOCALDATA | **키 없음 — 최우선 해결 대상** |

---

## 8. 진행 상황과 다음 작업

## v2.1 델타 진단 (2026-08-27)

`docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md`가 v2.0을 대체한다.
추가된 것과 그 **의존관계**는 다음과 같다.

| v2.1 신규 | 상태 | 선행조건 |
|---|---|---|
| §30 AI 채팅 추천·동선 플래너 | 착수 | 아래 전부 |
| §30.9 규칙기반 한국어 parser | **완료** | 없음 |
| §30.8 `resolve_region` | **완료** | `administrative_regions` |
| §16.1.1 `administrative_regions` | **완료** (292행 시드) | 없음 |
| §30.8 `search_recommendation_candidates` | 미착수 | 지역·추천엔진 (둘 다 있음) |
| §30.7 5곳 선정 알고리즘 (군집성) | 미착수 | 좌표 |
| §12 경로엔진 | **완료** (엔진·테스트) | 좌표 |
| §30.8 `build_route_preview` / `confirm_route_plan` | 배선 남음 | 경로엔진(완료) + 좌표 |
| §16.17~16.20 AI 대화 테이블 | 미착수 | 없음 |
| §11.1.x 모바일 지역선택 UI | 미착수 | `administrative_regions` (있음) |

### 반드시 알아야 할 의존성

**§30의 동선 부분은 경로엔진 없이 완성할 수 없다.** §30.20 승인기준 10번이
"경로엔진이 실제 이동시간과 고정약속을 반영한다"를 요구하는데 §12 경로엔진은 아직 없다.
그래서 §30은 두 덩어리로 나눠 진행한다.

1. **추천까지** (지역 → DB 조회 → 카드) — 지금 가능. 이미 절반 완료.
2. **동선까지** (경로 preview → 확정) — 경로엔진 구현 후.

또 하나: 적재된 QDB 업체 10만 건에는 **좌표가 없다.** §30.7의 군집성 계산과 경로엔진이
모두 좌표를 요구하므로, 동선 기능은 지오코딩 키(§ 네이버 NCP 또는 카카오)가 선행되어야 한다.
HIRA 수집 업체는 소스가 좌표를 주므로 해당 없다.

### 2026 인천 행정구역 개편이 실제 문제로 드러났다

DB에 인천 `중구·동구·서구`(QDB, 과거)와 `제물포구·영종구·서해구·검단구`(HIRA, 현재)가
**동시에 존재한다.** alias 없이 지역 검색하면 같은 지역이 절반씩 누락된다.
`administrative_regions.aliases_json`에 개편 전 명칭을 넣고, 개편 전 행은 `active=false`로 남겨
선택 목록에는 안 나오되 과거 데이터 매칭에는 쓰이도록 했다.

---

### 완료 (2026-08-27)

**Phase 1 검증 완료.** Docker를 띄워 미적용 마이그레이션만 올렸다(`db reset` 아님 — 기존 계정·데이터 보존).
신규 테이블 5개, `businesses` 확장 컬럼 16개 + 추천점수 컬럼 5개, RLS 5개 테이블 활성화 확인.
pgTAP 18건 통과(워크스페이스 격리 12건 신규).

**Phase 2 완료조건 3개 모두 실증.**

| 완료조건 | 결과 |
|---|---|
| 샘플 지역 1곳의 실제 응답 수집 | 부천 원미구 701건 수신 → 11건 저장 |
| 재실행시 중복 0건 | 2차 실행 701건 전부 중복 판정, 신규 0건 |
| 인증오류에 키가 로그로 새지 않음 | redact 단위테스트 + 오케스트레이터 오류요약 테스트 |

`tests/integration/collect-live.test.ts`가 실제 API + 실제 DB로 이 검증을 반복한다. 멱등하다.

**Phase 3 수집 경로 점수화 완료.** 실제 수집 데이터에 V2 100점 모델이 적용된다.
예: 송내탑정형외과의원(개업 34일) → A+ 88점,
추천이유 `개업 34일째 · 의원 업종 · 선택지역 부천원미구 소재`.

### RLS에서 확인한 것 (기록)

Postgres RLS는 UPDATE/DELETE에 정책이 없으면 **예외를 던지지 않고 조용히 0행**을 처리한다
(예외를 던지는 건 INSERT의 WITH CHECK 위반뿐). 차단은 정상 작동하지만 호출자에겐 성공처럼 보이므로,
서버 코드는 update 결과의 영향 행 수를 반드시 확인해야 한다.

### 이전 기록

- **Phase 0** — 이 문서, `.gitignore` 정비, 키 연결, baseline 확인
- **Phase 1 (부분)** — 마이그레이션 2건 작성:
  `20260827010000_v2_public_data_sources.sql`, `20260827020000_v2_public_data_rls.sql`.
  **Docker Desktop이 실행 중이 아니어서 `supabase db reset`으로 검증하지 못했다.**
  다음 세션의 첫 작업이다.
- **Phase 2 (부분)** — `src/features/public-data/`:
  `service-key.ts`, `redact.ts`, `request.ts`(재시도·백오프·치명적/재시도가능 코드 분류),
  `checksum.ts`, `connectors/hira.ts`, `registry.ts`, `diagnostics.ts`,
  `GET /api/admin/diagnostics/public-data`, 지역 코드표
- **Phase 3 (부분)** — `classify-new.ts`: §8.2 기준일 선택, §8.3 신규 구간,
  §8.5의 6개 판정 사례 전부 테스트

검증: typecheck·lint 통과, 단위테스트 24파일 221건 통과, 운영빌드 통과.

### 다음

1. Docker 기동 후 마이그레이션 적용·검증 (`supabase db reset`, `supabase test db`)
2. 수집 오케스트레이터: 커넥터 → `raw_business_events` → 동일업체 판정(§8.4) →
   `businesses` upsert → 점수계산. checkpoint 재개와 중복 0건이 완료조건이다.
3. 매일 04:30 KST cron (§7.1)
4. 지역 검색 UI와 §9.1 부천·인천 프리셋
5. LOCALDATA 키 확보 후 3번째 커넥터 추가 (레지스트리에 등록만 하면 된다)
