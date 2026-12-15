// 배합 입력 화면 (PLAN 작업 4)
import { ProtectedShell } from "@/components/ProtectedShell";
import { RecipeForm } from "@/components/RecipeForm";

export const metadata = { title: "배합 입력 | 원료체크 AI" };

export default function CheckPage() {
  return (
    <ProtectedShell>
      <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-6 sm:px-6 sm:py-10">
        <h1 className="text-2xl font-semibold text-zinc-900">배합 입력</h1>
        <p className="mt-2 mb-6 text-zinc-600">
          원료와 중량(g)을 넣으면 비율은 자동으로 계산돼요. &quot;점검하기&quot;를 누르면 무당·저당 판정과 원가가 나와요.
        </p>
        <RecipeForm />
      </main>
    </ProtectedShell>
  );
}
