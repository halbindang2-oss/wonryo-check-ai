"use client";
// 점검 결과 화면: 무당·저당 판정, 원가, 영양성분표, 원료 목록을 보여 준다.
// 결과는 입력 화면이 브라우저 탭에 잠시 넣어 둔 값을 읽는다. (서버에 저장하지 않음)
import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { AnalyzeResponse } from "@/app/check/actions";
import { LabelingView } from "@/components/LabelingView";
import { PredictionPanel } from "@/components/PredictionPanel";
import type { SugarLabel } from "@/lib/calc";
import { INGREDIENT_SOURCE, NUTRIENT_KEYS, NUTRIENT_LABELS } from "@/lib/ingredients";
import { readSession, RESULT_KEY } from "@/lib/session-store";

const noopSubscribe = () => () => {};

const BADGE: Record<SugarLabel, string> = {
  무당: "bg-emerald-600 text-white",
  저당: "bg-sky-600 text-white",
  "기준 미충족": "bg-red-600 text-white",
  "판정 보류": "bg-amber-500 text-white",
};

function formatNumber(value: number, digits = 1) {
  return value.toLocaleString("ko-KR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function ResultView() {
  const raw = useSyncExternalStore(
    noopSubscribe,
    () => readSession(RESULT_KEY) ?? "",
    () => undefined,
  );

  if (raw === undefined) {
    return <p className="text-sm text-zinc-400">결과를 불러오는 중…</p>;
  }

  let response: AnalyzeResponse | null = null;
  try {
    response = raw ? (JSON.parse(raw) as AnalyzeResponse) : null;
  } catch {
    response = null;
  }

  if (!response || !response.ok) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
        <p className="text-zinc-600">아직 점검한 배합이 없어요.</p>
        <Link
          href="/check"
          className="mt-4 inline-block rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white"
        >
          배합 입력하러 가기
        </Link>
      </div>
    );
  }

  const { productName, result } = response;
  const { sugar, cost, nutrition, missing } = result;
  const unitLabel = result.productType === "beverage" ? "100ml" : "100g";

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-zinc-500">
        {productName} · {result.productType === "beverage" ? "음료" : "일반 식품"} · 원료{" "}
        {result.rows.length}개 · 비율 합계 {result.ratioSum}%
      </p>

      {/* 맨 위: 판정 배지와 원가 */}
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <p className="text-sm text-zinc-500">당류 판정</p>
          <div className="mt-2 flex items-center gap-3">
            <span className={`rounded-full px-4 py-1.5 text-lg font-semibold ${BADGE[sugar.label]}`}>
              {sugar.label}
            </span>
            <span className="text-zinc-700">
              당류 {formatNumber(sugar.value)}g / {sugar.unit}
            </span>
          </div>
          <p className="mt-2 text-sm text-zinc-600">{sugar.reason}</p>
          {result.productType === "beverage" && (
            <p className="mt-1 text-xs text-zinc-400">음료는 비중을 1(100g = 100ml)로 가정해 계산했어요.</p>
          )}
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <p className="text-sm text-zinc-500">원가 (제품 1kg당)</p>
          {cost.missingPrice.length === result.rows.length ? (
            <p className="mt-2 text-lg text-zinc-500">단가를 넣은 원료가 없어 계산하지 않았어요.</p>
          ) : (
            <p className="mt-2 text-2xl font-semibold text-zinc-900">
              {formatNumber(cost.perKg, 0)}원
            </p>
          )}
          {cost.missingPrice.length > 0 && cost.missingPrice.length < result.rows.length && (
            <p className="mt-2 text-sm text-amber-700">
              단가가 없는 원료는 빼고 계산했어요: {cost.missingPrice.join(", ")}
            </p>
          )}
        </div>
      </section>

      <section className="grid items-start gap-4 lg:grid-cols-2">
        {/* 왼쪽: 영양성분표와 원료 목록 */}
        <div className="flex flex-col gap-4">
        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <h2 className="font-semibold text-zinc-900">영양성분 ({unitLabel}당)</h2>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {NUTRIENT_KEYS.map((key) => (
                <tr key={key} className="border-t border-zinc-100">
                  <td className="py-2 text-zinc-600">{NUTRIENT_LABELS[key].label}</td>
                  <td className="py-2 text-right text-zinc-900">
                    {formatNumber(nutrition[key])} {NUTRIENT_LABELS[key].unit}
                    {missing[key].length > 0 && (
                      <span className="block text-xs text-amber-700">
                        데이터 없음: {missing[key].join(", ")} (이 원료 값은 빠짐)
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.sweeteners.length > 0 && (
            <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
              대체감미료 사용: {result.sweeteners.join(", ")}. 당알코올은 당류와 따로 표시했어요.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <h2 className="font-semibold text-zinc-900">원료 목록</h2>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-zinc-500">
                <th className="pb-2 font-medium">원료</th>
                <th className="pb-2 text-right font-medium">비율</th>
                <th className="pb-2 text-right font-medium">영양값 출처</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={`${row.name}-${i}`} className="border-t border-zinc-100">
                  <td className="py-2 text-zinc-800">
                    {row.name}
                    {row.isSweetener && <span className="ml-1 text-xs text-sky-700">감미료</span>}
                  </td>
                  <td className="py-2 text-right text-zinc-700">{row.ratio}%</td>
                  <td
                    className={`py-2 text-right text-xs ${
                      row.source === "데이터 없음" ? "text-amber-700" : "text-zinc-500"
                    }`}
                  >
                    {row.source}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>

        {/* 오른쪽: AI 제형·맛 예측 */}
        {response.request ? (
          <PredictionPanel request={response.request} />
        ) : (
          <p className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm text-amber-700">
            AI 예측을 하려면 배합 입력 화면에서 다시 점검해 주세요.
          </p>
        )}
      </section>

      {/* 아래: 표시사항 점검 */}
      {response.labeling ? (
        <LabelingView labeling={response.labeling} claims={response.claims ?? ""} />
      ) : (
        <p className="text-sm text-amber-700">
          표시사항 점검 결과가 없어요. 배합 입력 화면에서 다시 점검해 주세요.
        </p>
      )}

      <p className="text-xs text-zinc-400">
        기준표 영양값: {INGREDIENT_SOURCE.status} ({INGREDIENT_SOURCE.checkedAt}). 실제 제품 판정 전에
        식약처 식품영양성분 DB나 원료 규격서 값으로 확인하세요. AI가 아닌 프로그램 계산 결과이며, 최종
        판단은 사람이 합니다.
      </p>

      <Link
        href="/check"
        className="self-start rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100"
      >
        ← 배합 수정하기
      </Link>
    </div>
  );
}
