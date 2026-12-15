// 배합 입력 화면 (PLAN 작업 4)
import { ProtectedShell } from "@/components/ProtectedShell";
import { RecipeForm } from "@/components/RecipeForm";

export const metadata = { title: "배합 입력 | 원료체크 AI" };

export default function CheckPage() {
  return (
    <ProtectedShell>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold text-zinc-900">배합 입력</h1>
        <p className="mt-2 mb-6 text-zinc-600">
          원료와 배합 비율(무게 %)을 넣고 &quot;점검하기&quot;를 누르면 무당·저당 판정과 원가가 나와요.
        </p>
        <RecipeForm />
      </main>
    </ProtectedShell>
  );
}
