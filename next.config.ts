import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 로컬 Supabase 이메일 링크가 127.0.0.1을 가리킬 때도 개발 서버 정적 자원을 받을 수 있게 한다.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // PRODUCT_SPEC.md 16: 오프라인일 때 상단에 명확한 배너를 표시하고, 방문완료·메모 저장 같은
  // Server Action이 연결 끊김 중에도 에러로 끝나지 않고 재연결 시 자동 재시도되게 한다.
  experimental: {
    useOffline: true,
  },
};

export default nextConfig;
