// 점검 결과 화면 (작업 8에서 내용을 채운다. 지금은 빈 틀)
import Link from "next/link";
import { ProtectedShell } from "@/components/ProtectedShell";

export const metadata = { title: "점검 결과 | 원료체크 AI" };

export default function ResultPage() {
  return (
    <ProtectedShell>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold text-zinc-900">점검 결과</h1>
        <p className="mt-2 text-zinc-600">
          무당·저당 판정, 영양성분, 제형·맛 예측, 표시사항 점검 결과가 여기에 나올 예정이에요.
        </p>
        <Link
          href="/check"
          className="mt-6 inline-block rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100"
        >
          ← 배합 입력으로 돌아가기
        </Link>
      </main>
    </ProtectedShell>
  );
}
