// 배합 입력 화면 (PLAN 작업 4)
// 디자인 시안 C: 위에 따뜻한 소개 배너와 기능 카드 3개, 그 아래 배합 입력. 핸드폰에서는 배너를 줄이고 카드는 숨겨 입력칸이 바로 보이게 한다.
import { ProtectedShell } from "@/components/ProtectedShell";
import { RecipeForm } from "@/components/RecipeForm";

export const metadata = { title: "배합 입력 | 씨씨피헬스 연구일지" };

const FEATURES = [
  { icon: "☕", title: "액상차·청", text: "제품별 로스율을 기억해요" },
  { icon: "🌱", title: "한약재 당류", text: "숙지황·황기 예상값까지" },
  { icon: "📒", title: "연구일지", text: "배합 한 번에 PDF로 차곡차곡" },
];

export default function CheckPage() {
  return (
    <ProtectedShell>
      {/* 소개 배너 */}
      <section className="bg-cream-100">
        <div className="mx-auto max-w-5xl px-4 py-6 text-center sm:px-6 sm:pt-14 sm:pb-16">
          <p className="text-xs text-cream-700 sm:text-sm">원료부터 완성품까지, 미리 점검하는 연구실</p>
          <p className="mt-1 font-serif text-2xl font-bold text-cream-900 sm:mt-2 sm:text-4xl">건강을 설계하는 레시피</p>
          <p className="mt-2 text-sm text-cream-800 sm:mt-3 sm:text-base">
            배합만 넣으면 당류 판정 · 원가 · 로스율 · 표시사항 · AI 맛 예측까지 한 번에
          </p>
          <a
            href="#recipe"
            className="mt-4 hidden rounded-full bg-brand-700 px-6 py-3 text-sm font-medium text-white hover:bg-brand-800 sm:inline-block"
          >
            오늘의 배합 만들기
          </a>
        </div>
      </section>

      <main className="mx-auto w-full max-w-5xl flex-1 px-3 pb-6 sm:px-6 sm:pb-10">
        {/* 기능 카드: 배너에 살짝 걸치게 (핸드폰에서는 숨김) */}
        <div className="-mt-8 mb-8 hidden grid-cols-3 gap-4 sm:grid">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-3xl bg-brand-100 px-5 py-4 text-brand-800">
              <span className="text-xl" aria-hidden="true">
                {f.icon}
              </span>
              <p className="mt-1 font-semibold">{f.title}</p>
              <p className="text-sm">{f.text}</p>
            </div>
          ))}
        </div>

        <h1 id="recipe" className="mt-5 scroll-mt-4 font-serif text-2xl font-bold text-stone-900 sm:mt-0">
          배합 입력
        </h1>
        <p className="mt-2 mb-6 text-stone-600">
          원료와 중량(g)을 넣으면 비율은 자동으로 계산돼요. &quot;점검하기&quot;를 누르면 무당·저당 판정과 원가가 나와요.
        </p>
        <RecipeForm />
      </main>
    </ProtectedShell>
  );
}
