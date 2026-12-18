"use client";
// 점검 결과 화면: 무당·저당 판정, 원가, 영양성분표, 원료 목록을 보여 준다.
// 결과는 입력 화면이 브라우저 탭에 잠시 넣어 둔 값을 읽는다. (서버에 저장하지 않음)
import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { AnalyzeResponse } from "@/app/check/actions";
import { LabelingView } from "@/components/LabelingView";
import { PredictionPanel } from "@/components/PredictionPanel";
import { SaveLogButton } from "@/components/SaveLogButton";
import type { SugarLabel } from "@/lib/calc";
import { PRODUCT_TYPE_LABELS } from "@/lib/product-type";
import { INGREDIENT_SOURCE, NUTRIENT_KEYS, NUTRIENT_LABELS } from "@/lib/ingredients";
import { readSession, RESULT_KEY, type SavedWeights, WEIGHTS_KEY } from "@/lib/session-store";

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

type OkResponse = Extract<AnalyzeResponse, { ok: true }>;

/** 결과 맨 위 "한눈에 보기": 먼저 봐야 할 것만 모아 10분 안에 훑을 수 있게 한다. */
const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;
// 배합 비율은 소수점 3자리까지 (감미료처럼 아주 적게 넣는 원료도 보이게)
const round3 = (v: number) => Math.round(v * 1000) / 1000;

function SummaryBar({ response }: { response: OkResponse }) {
  const { result, labeling } = response;
  const warnings = labeling?.checks.filter((c) => c.level === "경고").length ?? 0;
  const toCheck = labeling?.checks.filter((c) => c.level === "확인 필요").length ?? 0;
  const allergens = labeling?.allergens.filter((a) => a.effective === "현행").map((a) => a.name) ?? [];
  const noData = [...new Set(Object.values(result.missing).flat())];

  const items: { label: string; value: string; tone: string; href?: string }[] = [
    {
      label: "당류 판정",
      value: result.sugar.label,
      tone:
        result.sugar.label === "무당" || result.sugar.label === "저당"
          ? "text-emerald-700"
          : result.sugar.label === "판정 보류"
            ? "text-amber-700"
            : "text-red-700",
    },
    {
      label: "표시사항 경고",
      value: labeling ? `${warnings}건` : "-",
      tone: warnings > 0 ? "text-red-700" : "text-stone-800",
      href: "#labeling",
    },
    {
      label: "확인 필요",
      value: labeling ? `${toCheck}건` : "-",
      tone: toCheck > 0 ? "text-blue-700" : "text-stone-800",
      href: "#labeling",
    },
    {
      label: "알레르기",
      value: allergens.length > 0 ? allergens.join(", ") : "없음",
      tone: allergens.length > 0 ? "text-red-700" : "text-stone-800",
      href: "#labeling",
    },
  ];

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-4">
      <p className="text-xs font-medium text-stone-500">한눈에 보기</p>
      <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((item) => {
          const body = (
            <>
              <span className="block text-xs text-stone-500">{item.label}</span>
              <span className={`block truncate font-semibold ${item.tone}`}>{item.value}</span>
            </>
          );
          return item.href ? (
            <a key={item.label} href={item.href} className="rounded-lg bg-stone-50 px-3 py-2 hover:bg-stone-100">
              {body}
            </a>
          ) : (
            <div key={item.label} className="rounded-lg bg-stone-50 px-3 py-2">
              {body}
            </div>
          );
        })}
      </div>
      {noData.length > 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          영양 데이터가 없는 원료가 있어요: {noData.join(", ")}. 이 원료 값은 계산에서 빠졌으니, 배합 입력
          화면에서 영양값을 직접 넣으면 더 정확해져요.
        </p>
      )}
    </section>
  );
}

export function ResultView() {
  const raw = useSyncExternalStore(
    noopSubscribe,
    () => readSession(RESULT_KEY) ?? "",
    () => undefined,
  );

  if (raw === undefined) {
    return <p className="text-sm text-stone-400">결과를 불러오는 중…</p>;
  }

  let response: AnalyzeResponse | null = null;
  try {
    response = raw ? (JSON.parse(raw) as AnalyzeResponse) : null;
  } catch {
    response = null;
  }

  if (!response || !response.ok) {
    return (
      <div className="rounded-3xl border border-stone-200 bg-white p-8 text-center">
        <p className="text-stone-600">아직 점검한 배합이 없어요.</p>
        <Link
          href="/check"
          className="mt-4 inline-block rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white"
        >
          배합 입력하러 가기
        </Link>
      </div>
    );
  }

  const { productName, result } = response;
  const { sugar, cost, nutrition, missing } = result;
  const unitLabel = result.productType === "beverage" ? "100ml" : "100g";
  // 입력 화면에서 점검할 때 남겨 둔 로스율 (없으면 null)
  let lossRate: number | null = null;
  let lossLabel = "";
  try {
    const saved = JSON.parse(readSession(WEIGHTS_KEY) ?? "null") as SavedWeights | null;
    lossRate = saved?.lossRate && saved.lossRate > 0 && saved.lossRate < 100 ? saved.lossRate : null;
    // 로스율 출처: 실측 완성량 / 직접 입력 / 규칙표 예상 ("최소"면 분류 못 한 원료가 있음)
    lossLabel =
      saved?.lossSource === "예상" ? (saved.lossPartial ? "최소, 예상" : "예상") : saved?.lossSource === "완성량" ? "실측" : "";
  } catch {
    lossRate = null;
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <p className="text-sm text-stone-500">
        {response.request?.foodCategory ? `${response.request.foodCategory}${response.request.foodProduct ? ` (${response.request.foodProduct})` : ""} · ` : ""}
        {productName} · {PRODUCT_TYPE_LABELS[result.productType] ?? "일반 식품"} · 원료{" "}
        {result.rows.length}개 · 비율 합계 {round3(result.ratioSum)}%
      </p>

      <SummaryBar response={response} />

      {/* 맨 위: 판정 배지와 원가 */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4">
        <div className="rounded-3xl border border-stone-200 bg-white p-4 sm:p-5">
          <p className="text-sm text-stone-500">당류 판정</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={`rounded-full px-3 py-1 font-semibold sm:px-4 sm:py-1.5 sm:text-lg ${BADGE[sugar.label]}`}>
              {sugar.label}
            </span>
            <span className="text-sm text-stone-700 sm:text-base">
              당류 {sugar.label === "판정 보류" ? "최소 " : ""}
              {formatNumber(sugar.value)}g / {sugar.unit}
            </span>
          </div>
          <p className="mt-2 text-xs text-stone-600 sm:text-sm">{sugar.reason}</p>
          {result.productType === "beverage" && (
            <p className="mt-1 text-xs text-stone-400">음료는 비중을 1(100g = 100ml)로 가정해 계산했어요.</p>
          )}
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 sm:p-5">
          <p className="text-xs text-stone-500 sm:text-sm">원가 (제품 1kg당{lossRate ? `, 로스율 ${formatNumber(lossRate, 1)}%${lossLabel ? `(${lossLabel})` : ""} 반영` : ""})</p>
          {cost.missingPrice.length === result.rows.length ? (
            <p className="mt-2 text-sm text-stone-500 sm:text-lg">단가를 넣은 원료가 없어 계산하지 않았어요.</p>
          ) : (
            <>
              <p className="mt-2 text-xl font-semibold text-stone-900 sm:text-2xl">
                {cost.missingPrice.length > 0 ? "최소 " : ""}
                {formatNumber(lossRate ? cost.perKg / (1 - lossRate / 100) : cost.perKg, 0)}원
              </p>
              {lossRate ? (
                <p className="mt-1 text-xs text-stone-400">투입 기준 1kg당 {formatNumber(cost.perKg, 0)}원</p>
              ) : null}
            </>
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
        <div className="rounded-3xl border border-stone-200 bg-white p-4 sm:p-5">
          <h2 className="font-semibold text-stone-900">영양성분 ({unitLabel}당)</h2>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {NUTRIENT_KEYS.map((key) => (
                <tr key={key} className="border-t border-stone-100">
                  <td className="py-2 text-stone-600">{NUTRIENT_LABELS[key].label}</td>
                  <td className="py-2 text-right text-stone-900">
                    {/* 빠진 원료가 있으면 실제 값은 이보다 클 수 있으므로 "최소"로 표시한다. */}
                    {missing[key].length > 0 && <span className="text-amber-700">최소 </span>}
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

        <div className="rounded-3xl border border-stone-200 bg-white p-4 sm:p-5">
          <h2 className="font-semibold text-stone-900">원료 목록</h2>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-stone-500">
                <th className="pb-2 font-medium">원료</th>
                <th className="pb-2 text-right font-medium">비율</th>
                <th className="hidden pb-2 text-right font-medium sm:table-cell">원료 당류 (100g당)</th>
                <th className="pb-2 text-right font-medium">제품에 보태는 당류</th>
                <th className="hidden pb-2 text-right font-medium sm:table-cell">영양값 출처</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={`${row.name}-${i}`} className="border-t border-stone-100">
                  <td className="py-2 text-stone-800">
                    {row.name}
                    {row.isSweetener && <span className="ml-1 text-xs text-sky-700">감미료</span>}
                  </td>
                  <td className="py-2 text-right text-stone-700">{round3(row.ratio)}%</td>
                  {/* 당류 값이 없으면 0이 아니라 "데이터 없음"으로 보여 준다 */}
                  <td className="hidden py-2 text-right text-stone-700 sm:table-cell">
                    {row.sugarPer100 == null ? <span className="text-xs text-amber-700">데이터 없음</span> : `${round1(row.sugarPer100)} g`}
                  </td>
                  <td className="py-2 text-right font-medium text-stone-900">
                    {row.sugarContribution == null ? (
                      <span className="text-xs font-normal text-amber-700">데이터 없음</span>
                    ) : (
                      `${round2(row.sugarContribution)} g`
                    )}
                  </td>
                  <td
                    className={`hidden py-2 text-right text-xs sm:table-cell ${
                      row.source === "데이터 없음" ? "text-amber-700" : "text-stone-500"
                    }`}
                  >
                    {row.sourceDetail ?? row.source}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-stone-500">
            &quot;제품에 보태는 당류&quot;는 원료 당류 × 비율이에요. 모두 더하면 제품 {result.sugar.unit}당 당류가 돼요.
            예상값·참고값 원료는 실제 규격서 값으로 바꿔 넣으면 더 정확해요.
          </p>
        </div>
        </div>

        {/* 오른쪽: AI 제형·맛 예측 */}
        {response.request ? (
          <PredictionPanel request={response.request} />
        ) : (
          <p className="rounded-3xl border border-stone-200 bg-white p-5 text-sm text-amber-700">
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

      <p className="text-xs text-stone-400">
        기준표 영양값: {INGREDIENT_SOURCE.status} ({INGREDIENT_SOURCE.checkedAt}). 원물은 공공데이터포털
        통합식품영양성분정보(농촌진흥청·식약처) 값이고, 감미료·가공 원료는 참고값이라 원료 규격서로 확인하세요.
        같은 원물도 품종·산지에 따라 값이 달라요. AI가 아닌 프로그램 계산 결과이며, 최종 판단은 사람이 합니다.
      </p>

      <Link
        href="/check"
        className="self-start rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700 hover:bg-stone-100"
      >
        ← 배합 수정하기
      </Link>

      {/* 맨 아래: 이 배합으로 만들기로 하면 연구일지에 기록 */}
      <SaveLogButton response={response} />
    </div>
  );
}
