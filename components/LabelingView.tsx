// 결과 화면 아래쪽: 표시사항 점검 (원재료명 순서, 알레르기, 경고·안내·확인 필요 항목)
import type { CheckLevel, LabelingResult } from "@/lib/labeling";

// 글씨 색: 경고는 빨간색, 확인 필요는 파란색 (2026-12-15 사용자 요청)
const LEVEL_STYLE: Record<CheckLevel, { box: string; badge: string; title: string; detail: string }> = {
  경고: { box: "border-red-200 bg-red-50", badge: "bg-red-600 text-white", title: "text-red-700", detail: "text-red-600" },
  안내: { box: "border-stone-200 bg-stone-50", badge: "bg-stone-500 text-white", title: "text-stone-900", detail: "text-stone-700" },
  "확인 필요": { box: "border-blue-200 bg-blue-50", badge: "bg-blue-600 text-white", title: "text-blue-800", detail: "text-blue-700" },
};

const LEVEL_ORDER: CheckLevel[] = ["경고", "안내", "확인 필요"];

export function LabelingView({ labeling, claims }: { labeling: LabelingResult; claims: string }) {
  const checks = [...labeling.checks].sort(
    (a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level),
  );
  const current = labeling.allergens.filter((a) => a.effective === "현행");
  const upcoming = labeling.allergens.filter((a) => a.effective !== "현행");

  return (
    <section id="labeling" className="scroll-mt-4 rounded-3xl border border-stone-200 bg-white p-4 sm:p-5">
      <h2 className="font-semibold text-stone-900">표시사항 점검</h2>
      {claims && <p className="mt-1 text-sm text-stone-500">점검한 강조 문구: &quot;{claims}&quot;</p>}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-medium text-stone-700">원재료명 표시 순서 (많이 사용한 순)</h3>
          <p className="mt-2 rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-800">
            {labeling.order.map((o) => o.name).join(", ")}
          </p>
          <p className="mt-1 text-xs text-stone-400">근거: {labeling.basis.order}</p>
        </div>

        <div>
          <h3 className="text-sm font-medium text-stone-700">알레르기 유발물질</h3>
          {current.length === 0 && upcoming.length === 0 ? (
            <p className="mt-2 text-sm text-stone-600">원료 이름으로 찾은 알레르기 유발물질이 없어요.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {current.map((a) => (
                <li key={a.name} className="text-stone-800">
                  <strong className="text-red-700">{a.name}</strong> 함유 ({a.ingredients.join(", ")})
                  {a.note && <span className="block text-xs text-stone-500">{a.note}</span>}
                </li>
              ))}
              {upcoming.map((a) => (
                <li key={a.name} className="text-stone-600">
                  <strong>{a.name}</strong> 함유 ({a.ingredients.join(", ")}) ·{" "}
                  <span className="text-xs text-amber-700">{a.effective}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-xs text-stone-400">근거: {labeling.basis.allergen}</p>
        </div>
      </div>

      <ul className="mt-5 flex flex-col gap-2">
        {checks.map((check, i) => (
          <li key={i} className={`rounded-lg border px-4 py-3 ${LEVEL_STYLE[check.level].box}`}>
            <div className="flex items-start gap-2">
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${LEVEL_STYLE[check.level].badge}`}
              >
                {check.level}
              </span>
              <div>
                <p className={`text-sm font-medium ${LEVEL_STYLE[check.level].title}`}>{check.title}</p>
                <p className={`mt-0.5 text-sm ${LEVEL_STYLE[check.level].detail}`}>{check.detail}</p>
                <p className="mt-1 text-xs text-stone-500">근거: {check.basis}</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
