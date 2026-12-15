// 로그인 후 화면(입력·결과) 위쪽에 보이는 상단바.
// 로그인한 이메일은 요청마다 읽어야 하므로 Suspense 안에서 따로 불러온다.
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/auth/actions";
import { createClient } from "@/lib/supabase/server";

async function UserMenu() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-zinc-500">{user?.email}</span>
      <form action={signOut}>
        <button
          type="submit"
          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
        >
          로그아웃
        </button>
      </form>
    </div>
  );
}

export function AppHeader() {
  return (
    <header className="border-b border-zinc-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3">
        <nav className="flex items-center gap-5 text-sm">
          <Link href="/check" className="font-semibold text-emerald-700">
            원료체크 AI
          </Link>
          <Link href="/check" className="text-zinc-600 hover:text-zinc-900">
            배합 입력
          </Link>
          <Link href="/result" className="text-zinc-600 hover:text-zinc-900">
            점검 결과
          </Link>
        </nav>
        <Suspense fallback={<span className="text-sm text-zinc-400">불러오는 중…</span>}>
          <UserMenu />
        </Suspense>
      </div>
    </header>
  );
}
