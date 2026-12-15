// 로그인 후 화면(입력·결과) 위쪽에 보이는 상단바.
// 로그인한 이메일은 ProtectedShell이 이미 확인한 값을 받아서 쓴다. (같은 요청에서 다시 조회하지 않음)
import Link from "next/link";
import { signOut } from "@/app/auth/actions";

export function AppHeader({ email }: { email: string }) {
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
        <div className="flex items-center gap-3 text-sm">
          <span className="text-zinc-500">{email}</span>
          <form action={signOut}>
            <button
              type="submit"
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
            >
              로그아웃
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
