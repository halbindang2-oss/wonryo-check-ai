// 배합 입력 화면 (작업 4에서 내용을 채운다. 지금은 로그인 확인용 빈 틀)
import Link from "next/link";
import { ProtectedShell } from "@/components/ProtectedShell";

export const metadata = { title: "배합 입력 | 원료체크 AI" };

export default function CheckPage() {
  return (
    <ProtectedShell>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold text-zinc-900">배합 입력</h1>
        <p className="mt-2 text-zinc-600">
          로그인에 성공했어요. 원료와 배합 비율을 입력하는 칸은 다음 단계에서 만들어요.
        </p>
        <Link
          href="/result"
          className="mt-6 inline-block rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100"
        >
          점검 결과 화면 보기 →
        </Link>
      </main>
    </ProtectedShell>
  );
}
