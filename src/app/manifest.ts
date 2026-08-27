import type { MetadataRoute } from "next"

/**
 * PRODUCT_SPEC.md 16: 갤럭시 Chrome·PC Chrome/Edge 홈 화면 설치를 위한 Web App Manifest.
 * 17.1 톤앤매너(진한 네이비)를 테마색에 반영한다.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "엘베타깃 CRM",
    short_name: "엘베타깃",
    description: "QDB 신규사업자 DB 기반 아파트 엘리베이터 광고 영업 CRM",
    start_url: "/dashboard",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#0f1c33",
    theme_color: "#0f1c33",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
