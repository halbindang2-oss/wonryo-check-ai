import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// 보안 헤더: 브라우저가 지킬 규칙을 모든 응답에 붙인다.
// 화면(브라우저)은 우리 서버에만 요청하고, Supabase·OpenAI는 서버에서만 부르므로 'self'만 허용한다.
// Next.js가 넣는 인라인 스크립트 때문에 'unsafe-inline'은 남긴다. (nonce 방식은 모든 화면을 매번 새로 만들어야 해서 쓰지 않음)
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'", // 다른 사이트가 우리 화면을 틀(iframe) 안에 넣지 못하게 (클릭재킹 방지)
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" }, // 오래된 브라우저용 클릭재킹 방지
  { key: "X-Content-Type-Options", value: "nosniff" }, // 파일 종류를 멋대로 추측해 실행하지 않게
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, // 다른 사이트로 갈 때 주소 전체를 넘기지 않게
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" }, // 쓰지 않는 기기 권한 차단
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
