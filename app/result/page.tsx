// 점검 결과 화면 (PLAN 작업 5까지의 결과를 보여 줌. 제형·맛 예측과 표시사항 점검은 다음 단계)
import { ProtectedShell } from "@/components/ProtectedShell";
import { ResultView } from "@/components/ResultView";

export const metadata = { title: "점검 결과 | 원료체크 AI" };

export default function ResultPage() {
  return (
    <ProtectedShell>
      <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-6 sm:px-6 sm:py-10">
        <h1 className="mb-4 text-2xl font-semibold text-zinc-900">점검 결과</h1>
        <ResultView />
      </main>
    </ProtectedShell>
  );
}
