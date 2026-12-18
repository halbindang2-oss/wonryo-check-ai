// 모든 요청 전에 실행되어 로그인 상태를 확인한다.
// - 로그인 정보(쿠키)가 만료되기 전에 새로 고친다.
// - 로그인하지 않았거나 허용되지 않은 이메일이면 입력·결과 화면 대신 로그인 화면으로 보낸다.
// - 이미 로그인한 사람이 로그인·회원가입 화면에 오면 입력 화면으로 보낸다.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isEmailAllowed } from "@/lib/allowlist";

const PROTECTED_PATHS = ["/check", "/result", "/logs"];
const AUTH_PATHS = ["/login", "/signup"];

function matches(pathname: string, paths: string[]) {
  return paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers ?? {}).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const allowed = isEmailAllowed(user?.email);

  // 쿠키 변경 내용을 유지한 채 다른 주소로 보낸다.
  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  if (matches(pathname, PROTECTED_PATHS) && !allowed) {
    // 허용 목록에 없는 계정으로 로그인되어 있으면 로그아웃시킨다.
    if (user) await supabase.auth.signOut();
    return redirectTo("/login");
  }

  if (matches(pathname, AUTH_PATHS) && allowed) {
    return redirectTo("/check");
  }

  return response;
}

export const config = {
  // 이미지·정적 파일에는 실행하지 않는다.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|ttf)$).*)"],
};
