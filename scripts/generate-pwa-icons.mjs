// PWA 아이콘/파비콘을 코드로 생성한다. PRODUCT_SPEC.md 17.1 톤앤매너(진한 네이비 기반)를 따르는
// 단순한 마크(상승 화살표 = 엘리베이터/광고 상승)라 디자인 리소스 없이도 재현 가능하다.
// 실제 브랜드 아이콘이 생기면 public/icon-*.png를 교체하고 이 스크립트는 지워도 된다.
import sharp from "sharp"
import { mkdirSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public")
mkdirSync(publicDir, { recursive: true })

const NAVY = "#0f1c33"

function markSvg({ size, padding }) {
  const inner = size - padding * 2
  const cx = size / 2
  // 상승하는 화살표 + 밑줄: "엘베타깃"의 광고 성과 상승을 단순한 기하형태로 표현한다.
  const arrowWidth = inner * 0.55
  const arrowHeight = inner * 0.55
  const top = padding + (inner - arrowHeight) / 2
  const bottom = top + arrowHeight
  const left = cx - arrowWidth / 2
  const right = cx + arrowWidth / 2
  const shaftWidth = inner * 0.12

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${NAVY}"/>
  <g fill="#ffffff">
    <polygon points="${cx},${top} ${right},${top + arrowHeight * 0.42} ${cx + shaftWidth},${top + arrowHeight * 0.42} ${cx + shaftWidth},${bottom} ${cx - shaftWidth},${bottom} ${cx - shaftWidth},${top + arrowHeight * 0.42} ${left},${top + arrowHeight * 0.42}"/>
  </g>
</svg>`
}

const targets = [
  { file: "icon-192.png", size: 192, padding: 192 * 0.18 },
  { file: "icon-512.png", size: 512, padding: 512 * 0.18 },
  { file: "icon-maskable-512.png", size: 512, padding: 512 * 0.28 },
  { file: "apple-touch-icon.png", size: 180, padding: 180 * 0.16 },
]

for (const t of targets) {
  const svg = markSvg(t)
  await sharp(Buffer.from(svg)).png().toFile(path.join(publicDir, t.file))
  console.log("wrote", t.file)
}

// favicon.ico는 32x32 PNG로 대체 생성한다(브라우저 대부분이 .ico 대신 png favicon도 인식).
await sharp(Buffer.from(markSvg({ size: 32, padding: 32 * 0.14 })))
  .png()
  .toFile(path.join(publicDir, "favicon-32.png"))
console.log("wrote favicon-32.png")
