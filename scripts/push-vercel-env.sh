#!/usr/bin/env bash
#
# .env.local의 값을 Vercel 프로덕션 환경변수로 옮긴다.
#
# 사용법:
#   npx vercel login && npx vercel link      # 먼저 프로젝트를 연결한다
#   bash scripts/push-vercel-env.sh
#
# 값은 절대 화면에 출력하지 않는다. 이름과 성공 여부만 보고한다.
#
# Supabase 3개(URL/anon/service_role)는 옮기지 않는다. 로컬 .env.local에 들어 있는 값은
# 로컬 Supabase(포트 54721)를 가리켜서 배포 환경에서 동작하지 않는다.
# 클라우드 프로젝트 값을 Vercel 콘솔에서 직접 넣거나, .env.cloud를 만들어 이 스크립트에 넘긴다.

set -euo pipefail

ENV_FILE="${1:-.env.local}"
TARGET="${2:-production}"

if [ ! -f "$ENV_FILE" ]; then
  echo "❌ $ENV_FILE 이 없다." >&2
  exit 1
fi

# 로컬 전용이라 옮기면 안 되는 변수.
SKIP="NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY NEXT_PUBLIC_APP_URL"

pushed=0
skipped=0

while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in \#*|"") continue;; esac
  case "$line" in *=*) ;; *) continue;; esac

  name="${line%%=*}"
  value="${line#*=}"

  # 앞뒤 공백과 따옴표를 제거한다.
  name="$(printf '%s' "$name" | tr -d '[:space:]')"
  value="${value%\"}"; value="${value#\"}"
  value="${value%\'}"; value="${value#\'}"

  [ -z "$name" ] && continue

  if [ -z "$value" ]; then
    echo "  ⬜ $name — 값이 비어 건너뜀"
    skipped=$((skipped+1))
    continue
  fi

  case " $SKIP " in
    *" $name "*)
      echo "  ⏭️  $name — 로컬 전용이라 건너뜀 (콘솔에서 클라우드 값으로 직접 설정)"
      skipped=$((skipped+1))
      continue
      ;;
  esac

  # 이미 있으면 지우고 다시 넣는다. vercel env add는 중복을 거부한다.
  npx vercel env rm "$name" "$TARGET" --yes >/dev/null 2>&1 || true

  if printf '%s' "$value" | npx vercel env add "$name" "$TARGET" >/dev/null 2>&1; then
    echo "  ✅ $name"
    pushed=$((pushed+1))
  else
    echo "  ❌ $name — 실패 (vercel link 를 먼저 했는지 확인한다)"
  fi
done < "$ENV_FILE"

echo
echo "옮김 $pushed개 / 건너뜀 $skipped개"
echo
echo "다음으로 Vercel 콘솔에서 아래 4개를 클라우드 값으로 직접 넣는다:"
echo "  NEXT_PUBLIC_SUPABASE_URL       (Supabase 콘솔 > Project Settings > API)"
echo "  NEXT_PUBLIC_SUPABASE_ANON_KEY"
echo "  SUPABASE_SERVICE_ROLE_KEY"
echo "  NEXT_PUBLIC_APP_URL            (첫 배포 후 확정되는 도메인)"
