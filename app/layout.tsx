import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "원료체크 AI",
  description: "식품 원료와 배합 비율을 넣으면 완성품을 미리 점검해 주는 AI",
  // 아이폰 "홈 화면에 추가"로 열면 주소창 없이 앱처럼 보이게 한다. (아이콘은 app/apple-icon.png)
  appleWebApp: { capable: true, title: "원료체크", statusBarStyle: "default" },
};

// 핸드폰 화면 폭에 맞추고, 홈 화면 앱으로 열었을 때 위쪽 상태 표시줄 색을 앱 초록색으로 한다.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#047857",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
