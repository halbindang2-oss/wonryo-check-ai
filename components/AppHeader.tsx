// 로그인 후 화면(입력·결과) 위쪽에 보이는 상단바.
// 로그인한 이메일은 ProtectedShell이 이미 확인한 값을 받아서 쓴다. (같은 요청에서 다시 조회하지 않음)
import Link from "next/link";
import { LogoutButton } from "@/components/LogoutButton";

export function AppHeader({ email }: { email: string }) {
  return (
    <header className="border-b border-cream-200 bg-white">
      {/* 핸드폰처럼 좁은 화면에서는 글자가 한 글자씩 꺾이지 않게 줄바꿈을 막고, 이메일은 숨긴다. */}
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 whitespace-nowrap px-4 py-3 sm:px-6">
        <nav className="flex items-center gap-3 text-sm sm:gap-5">
          <Link href="/check" className="font-serif text-base font-bold text-brand-700 sm:text-lg">
            씨씨피헬스 연구일지
          </Link>
          <Link href="/check" className="text-stone-600 hover:text-stone-900">
            배합 입력
          </Link>
          <Link href="/result" className="text-stone-600 hover:text-stone-900">
            점검 결과
          </Link>
        </nav>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden text-stone-500 md:inline">{email}</span>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
