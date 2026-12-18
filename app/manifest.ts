// 핸드폰 "홈 화면에 추가"와 PC 앱 설치에 쓰는 앱 정보.
// 홈 화면 아이콘으로 열면 주소창 없이 앱처럼 열리고, 바로 배합 입력 화면으로 간다. (로그인 안 됐으면 로그인 화면)
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "씨씨피헬스 연구일지",
    short_name: "씨씨피헬스",
    description: "식품 원료와 배합 비율을 넣으면 완성품을 미리 점검해 주는 AI",
    start_url: "/check",
    scope: "/",
    display: "standalone",
    background_color: "#fffaf3",
    theme_color: "#993c1d",
    lang: "ko",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
