// 서버(페이지, 서버 액션)에서 쓰는 Supabase 연결을 만든다.
// 요청마다 새로 만들어야 하며, 로그인 정보는 쿠키로 주고받는다.
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();
  // Supabase는 로그인 만료 시간을 확인하려고 현재 시각을 읽는다.
  // 미리 그려 두는 화면(정적 HTML)에 시각이 고정되지 않도록, 요청 때 실행된다고 알린다.
  await io();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // 페이지를 그리는 중에는 쿠키를 쓸 수 없다.
            // 이때는 proxy.ts가 로그인 정보를 새로 고쳐 주므로 무시해도 된다.
          }
        },
      },
    },
  );
}
