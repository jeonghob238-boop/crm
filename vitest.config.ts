import fs from "node:fs"
import path from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

/**
 * .env.local을 테스트 프로세스에 주입한다. Next.js는 자동으로 읽지만 vitest는 읽지 않는다.
 * 로컬 Supabase나 공공데이터 키가 필요한 통합 테스트가 이 값들을 본다.
 * 값이 없으면 해당 테스트는 스스로 skip하므로, 파일이 없어도(신규 clone·CI) 문제되지 않는다.
 */
function loadEnvLocal(): void {
  const envPath = path.resolve(__dirname, ".env.local")
  if (!fs.existsSync(envPath)) return

  const lines = fs.readFileSync(envPath, "utf8").split("\n")

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (trimmed === "" || trimmed.startsWith("#")) continue

    const eq = trimmed.indexOf("=")
    if (eq === -1) continue

    const name = trimmed.slice(0, eq).trim()
    // 이미 설정된 값을 덮어쓰지 않는다. CI가 지정한 값이 우선이다.
    if (process.env[name] !== undefined) continue

    process.env[name] = trimmed.slice(eq + 1).trim()
  }
}

loadEnvLocal()

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/unit/**/*.test.{ts,tsx}", "tests/integration/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/features/**", "src/lib/**"],
    },
  },
})
