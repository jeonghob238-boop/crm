# 배포 가이드 (Supabase 클라우드 + Vercel)

로컬에서 동작하는 앱을 실제 URL로 올려 **휴대폰에서 PWA로 설치**하기까지의 절차다.

> **이 앱은 APK가 없다.** 명세 §13.6대로 PWA로 만들어져, 배포된 주소를 크롬으로 열고
> `홈 화면에 추가`를 누르면 아이콘·전체화면이 붙어 앱처럼 동작한다.
> PWA 설치는 **HTTPS에서만** 제안되므로 배포가 선행되어야 한다.

---

## 0. 시작 전 필수 확인 — 저장소 공개 여부

`qdb-samples/`의 xlsx 16개에는 **실제 업체 12만 건의 상호·주소·전화번호**가 들어 있다.
저장소를 GitHub에 올린다면 **반드시 Private이어야 한다.**

```
Settings > 맨 아래 Danger Zone > Change repository visibility > Make private
```

공개 여부는 인증 없이 확인할 수 있다. `404`가 나와야 정상(Private)이다.

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://api.github.com/repos/<계정>/<저장소>
# 200 = Public (푸시하면 안 된다) / 404 = Private
```

한 번 Public으로 푸시되면 삭제해도 git 히스토리와 GitHub 캐시에 남는다. 되돌릴 수 없다.

인증키 파일 `API/API KEY.txt`는 `.gitignore`로 계속 제외된다. 키는 저장소가 아니라
Vercel 환경변수로 들어가므로 커밋할 이유가 없다.

---

## 1. Supabase 프로젝트 만들기

https://supabase.com/dashboard → **New project**

- **Region: Northeast Asia (Seoul)** — 서버가 멀면 모든 조회가 느려진다
- 데이터베이스 비밀번호는 안전한 곳에 보관한다(마이그레이션 push에 필요)

프로젝트 참조 ID는 콘솔 URL에서 확인한다: `/project/<여기>`

---

## 2. 스키마 올리기

### 방법 A. SQL Editor에 붙여넣기 (권장 — CLI 로그인 불필요)

`supabase/cloud-bootstrap.sql` 한 파일에 마이그레이션 16개가 순서대로 들어 있다.

```
Supabase 콘솔 > SQL Editor > New query > 파일 전체 붙여넣기 > Run
```

전체가 하나의 트랜잭션이라 중간에 실패하면 아무것도 적용되지 않는다.
반쯤 적용된 상태로 남지 않으므로 그냥 원인을 고치고 다시 실행하면 된다.

마지막에 `supabase_migrations.schema_migrations`에 16개 버전을 기록하므로,
나중에 CLI를 쓰더라도 같은 마이그레이션을 다시 적용하려 하지 않는다.

> 이 파일은 자동 생성물이다. 직접 고치지 말고 마이그레이션을 고친 뒤 다시 만든다.
> 마이그레이션을 추가했다면 재생성해야 한다.

적용 후 아래가 나와야 정상이다(빈 DB에서 실측 확인한 값).

| 항목 | 값 |
|---|---:|
| public 테이블 | 21 |
| RLS 켜진 테이블 | 21 (전부) |
| RLS 정책 | 48 |
| enum 타입 | 24 |
| 인덱스 | 69 |
| 추천규칙 seed | 94 |

### 방법 B. CLI

Supabase CLI는 **비-TTY 환경에서 브라우저 로그인을 거부한다.** 에이전트가 대신
띄워줄 수 없으므로, 직접 터미널에서 실행하거나 액세스 토큰을 발급해 넘겨야 한다.

```bash
npx supabase login   # 또는 SUPABASE_ACCESS_TOKEN 환경변수
npx supabase link --project-ref <프로젝트-참조-ID>
npx supabase db push
npx supabase migration list
```

---

## 3. Vercel에 올리기

### 방법 A. 브라우저 Import (권장 — CLI 로그인 불필요)

저장소를 **Private으로 바꾼 뒤** 푸시하고,

https://vercel.com/new → GitHub 연결 → `crm` 저장소 Import

프레임워크는 Next.js로 자동 감지된다. 환경변수(4장)를 넣고 Deploy를 누르면 끝이다.
이후에는 `git push`만 하면 자동 재배포된다.

### 방법 B. CLI 직접 업로드 (GitHub 없이)

저장소를 올리고 싶지 않다면 로컬 파일을 그대로 업로드해도 된다.

```bash
npm i -g vercel
vercel login
vercel --prod
```

---

## 4. 환경변수

Vercel 프로젝트 설정 > Environment Variables. 값은 Supabase 콘솔 > Project Settings > API에서 가져온다.

| 변수 | 값 | 비고 |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | 배포 도메인 | 예: `https://elbe-crm.vercel.app` |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public | |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role | **절대 `NEXT_PUBLIC_` 붙이지 않는다** |
| `PUBLIC_DATA_SERVICE_KEY_DECODED` | 공공데이터포털 인증키 | 없으면 자동수집만 멈춘다 |
| `CRON_SECRET` | 임의의 긴 문자열 | 없으면 cron이 503을 반환한다 |
| `NAVER_MAP_CLIENT_ID` / `_SECRET` | NCP Maps 키 | 없으면 좌표변환만 멈춘다 |

**필수는 위 네 개뿐이다.** 나머지가 없어도 앱은 뜨고, 해당 기능만 비활성으로 보고된다.

`CRON_SECRET` 생성 예:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

> `NEXT_PUBLIC_APP_URL`은 첫 배포 뒤에야 도메인이 정해진다. 일단 임의값으로 배포하고,
> 도메인이 나오면 값을 고친 뒤 재배포한다.

---

## 5. Supabase Auth 설정

콘솔 > Authentication > URL Configuration

- **Site URL**: 배포 도메인
- **Redirect URLs**: `https://<도메인>/auth/confirm` 추가

이걸 빠뜨리면 회원가입 확인 메일의 링크가 localhost로 가서 로그인이 안 된다.

---

## 6. 자동수집 스케줄

`vercel.json`의 cron이 자동 등록된다(매일 04:30 KST = 19:30 UTC).

> **Vercel cron은 Hobby 플랜에서 하루 1회로 제한된다.** 그래서 기본값을 1회로 맞춰 두었다.
> 명세 §7.1의 재시도 실행(05:30 KST)까지 쓰려면 Pro 플랜으로 올린 뒤
> `vercel.json`의 `crons` 배열에 `"schedule": "30 20 * * *"` 항목을 추가한다.

---

## 7. 계정과 데이터

### 관리자 계정

배포된 주소에서 `/signup`으로 가입하면 첫 사용자가 워크스페이스와 함께 ADMIN으로 만들어진다.

### 업체 데이터

로컬 DB의 122,617건은 자동으로 따라가지 않는다. 두 가지 방법이 있다.

**A. 공공데이터 자동수집만으로 시작 (권장)**
`/api/admin/collect`를 관리자로 호출하거나 cron을 기다리면 심평원 데이터가 채워진다.
QDB 업로드분 없이도 의료·약국은 매일 자동으로 들어온다.

**B. 로컬 데이터를 그대로 옮기기**
`qdb-samples/`의 xlsx를 배포 화면(`/imports`)에서 다시 업로드하거나,
`scripts/import-qdb-samples.mts`의 접속 정보를 클라우드로 바꿔 실행한다.

### 좌표

`businesses.latitude`가 없으면 동선 최적화가 동작하지 않는다.
데이터를 옮긴 뒤 `scripts/backfill-geocode.mts`를 클라우드 대상으로 한 번 돌린다.

---

## 8. 배포 후 확인

```
□ /login 이 열린다
□ 가입 → 확인메일 링크가 배포 도메인으로 온다
□ /dashboard 숫자가 표시된다
□ /ai 에서 "부천 원미구 5곳 추천해줘"가 동작한다
□ GET /api/admin/diagnostics/public-data 가 configured:true 를 반환한다 (관리자 로그인 필요)
□ 휴대폰 크롬에서 접속 → 메뉴 → "홈 화면에 추가"가 보인다
□ 설치 후 아이콘으로 실행하면 주소창 없이 전체화면으로 뜬다
```

---

## 9. 휴대폰 설치 (갤럭시 크롬)

1. 크롬으로 배포 주소 접속
2. 우측 상단 ⋮ → **홈 화면에 추가** (또는 하단에 뜨는 설치 배너)
3. 홈 화면 아이콘으로 실행

설치 항목이 안 보이면 대개 다음 중 하나다.

- HTTPS가 아니다 (배포 전 로컬 주소로 접속한 경우)
- 이미 설치되어 있다
- 크롬이 아닌 브라우저다 (삼성 인터넷은 `설치` 메뉴 위치가 다르다)
