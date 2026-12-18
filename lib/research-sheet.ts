// 연구일지 엑셀(연구일지_배합기록.xlsx)의 "배합 한 건 = 탭 하나"에 들어갈 내용을 만든다. (2026-12-18 사용자 요청)
// 원료별 중량·비율·kg당 단가·원료 금액·당류와, 결과(당류 판정·원가·로스·생산 개수·영양성분·표시사항·AI 예측)를 모두 담는다.
// 이 파일은 내용(표)만 만든다. 엑셀 파일로 쓰는 일은 lib/research-workbook.ts가 한다.
// 계산하지 못한 값은 0으로 적지 않고 "단가 없음", "데이터 없음", "계산 보류"처럼 빠진 사실을 적는다.
import type { AnalyzeResponse } from "@/app/check/actions";
import { PRODUCT_TYPE_LABELS } from "@/lib/product-type";
import { costText, stamp, type LogExtras } from "@/lib/research-log";

type OkResponse = Extract<AnalyzeResponse, { ok: true }>;

export type SheetCell = string | number | null;
/** 탭 안의 한 줄. kind는 모양(굵게·색)을 정할 때만 쓴다. */
export type SheetLine = { cells: SheetCell[]; kind?: "title" | "section" | "header" | "total" };

const r = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const pad = (n: number) => String(n).padStart(2, "0");

/** 엑셀 탭 이름: "1218_1530_제품명". 엑셀 규칙(31자 이하, []:*?/\ 금지)에 맞춘다. */
export function sheetTitle(productName: string, date: Date) {
  const head = `${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}_`;
  const name = productName.replace(/[[\]:*?/\\\r\n]+/g, "_").replace(/^'+|'+$/g, "").trim() || "이름없음";
  return (head + name).slice(0, 31);
}

export function buildSheetLines(response: OkResponse, extras: LogExtras, date = new Date()): SheetLine[] {
  const { result, labeling, productName, claims } = response;
  const { day, time } = stamp(date);
  const unit = result.sugar.unit;
  const costs = costText(response, extras);
  const prices = new Map((response.request?.rows ?? []).map((row) => [row.name, row.pricePerKg]));
  const weights = extras.weights ?? {};
  const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);
  const loss = extras.lossRate && extras.lossRate > 0 && extras.lossRate < 100 ? extras.lossRate : null;
  const finished = extras.yieldWeight && extras.yieldWeight > 0 ? extras.yieldWeight : totalWeight > 0 ? totalWeight * (1 - (loss ?? 0) / 100) : null;

  const lines: SheetLine[] = [];
  const add = (...cells: SheetCell[]) => lines.push({ cells });
  const section = (title: string) => {
    lines.push({ cells: [] });
    lines.push({ cells: [title], kind: "section" });
  };

  lines.push({ cells: [`연구일지: ${productName}`], kind: "title" });

  section("기본 정보");
  add("기록 일시", `${day} ${time}`);
  add("식품유형", [response.request?.foodCategory || "정하지 않음", response.request?.foodProduct].filter(Boolean).join(" · "));
  add("제품 형태", PRODUCT_TYPE_LABELS[result.productType] ?? "일반 식품");
  if (claims) add("강조 문구", claims);
  if (extras.memo?.trim()) add("메모", extras.memo.trim());

  // ── 원료별 표 ──
  section("배합 (원료별)");
  lines.push({
    cells: ["원료", "중량(g)", "비율(%)", "kg당 단가(원)", "원료 금액(원)", "원료 당류(g/100g)", `제품에 보태는 당류(g/${unit})`, "영양값 출처"],
    kind: "header",
  });
  let batchCost = 0;
  let missingCost = 0;
  for (const row of result.rows) {
    const w = weights[row.name];
    const price = prices.get(row.name);
    const hasPrice = price !== null && price !== undefined && Number.isFinite(price) && price >= 0;
    let amount: SheetCell = "계산 보류";
    if (!hasPrice) {
      amount = "단가 없음";
      missingCost++;
    } else if (w !== undefined) {
      amount = r((w * price) / 1000, 1);
      batchCost += amount;
    } else {
      missingCost++;
    }
    add(
      row.name,
      w ?? "중량 없음",
      r(row.ratio, 3),
      hasPrice ? price : "단가 없음",
      amount,
      row.sugarPer100 == null ? "데이터 없음" : r(row.sugarPer100, 2),
      row.sugarContribution == null ? "데이터 없음" : r(row.sugarContribution, 3),
      row.sourceDetail ?? row.source,
    );
  }
  const allMissing = missingCost === result.rows.length;
  lines.push({
    cells: [
      "합계",
      totalWeight > 0 ? r(totalWeight, 3) : "중량 없음",
      r(result.rows.reduce((a, row) => a + row.ratio, 0), 3),
      "",
      allMissing ? "계산 보류" : missingCost > 0 ? `최소 ${Math.round(batchCost).toLocaleString("ko-KR")}` : r(batchCost, 1),
      "",
      r(result.sugar.value, 3),
      missingCost > 0 && !allMissing ? "단가 없는 원료는 빼고 더한 값(실제는 더 높음)" : "",
    ],
    kind: "total",
  });

  // ── 결과 요약 ──
  section("결과");
  add("당류 판정", result.sugar.label, result.sugar.reason);
  add("당류", `${result.sugar.label === "판정 보류" ? "최소 " : ""}${r(result.sugar.value, 2)} g / ${unit}`);
  add("투입 중량(g)", totalWeight > 0 ? r(totalWeight, 3) : "중량 없음");
  add("로스율", costs.loss);
  add("로스 중량(g)", finished !== null && totalWeight > 0 ? r(totalWeight - finished, 1) : "계산 보류");
  add("완성량(g)", finished !== null ? r(finished, 1) : "계산 보류");
  add("1개 중량(g)", extras.unitWeight && extras.unitWeight > 0 ? extras.unitWeight : "미입력");
  add("생산 개수", costs.units);
  add("배치 원가(투입 기준)", allMissing ? "계산 보류 (단가 없음)" : `${missingCost > 0 ? "최소 " : ""}${Math.round(batchCost).toLocaleString("ko-KR")}원`);
  add("1kg당 원가", costs.perKg);
  add("1개당 원가", costs.perUnit);

  // ── 영양성분 ──
  section(`영양성분 (${unit}당)`);
  lines.push({ cells: ["항목", "값", "단위", "데이터 없는 원료 (있으면 최소값)"], kind: "header" });
  const n = result.nutrition;
  const miss = (k: keyof typeof result.missing) => result.missing[k].join(", ");
  add("열량", r(n.kcal, 1), "kcal", miss("kcal"));
  add("탄수화물", r(n.carbs, 2), "g", miss("carbs"));
  add("당류", r(n.sugars, 2), "g", miss("sugars"));
  add("당알코올", r(n.sugarAlcohol, 2), "g", miss("sugarAlcohol"));
  add("단백질", r(n.protein, 2), "g", miss("protein"));
  add("지방", r(n.fat, 2), "g", miss("fat"));
  add("나트륨", r(n.sodium, 1), "mg", miss("sodium"));

  // ── 표시사항 ──
  if (labeling) {
    section("표시사항 점검");
    add("원재료명 순서", labeling.order.map((o) => o.name).join(", "));
    const allergens = labeling.allergens.filter((a) => a.effective === "현행");
    add("알레르기", allergens.length > 0 ? allergens.map((a) => `${a.name}(${a.ingredients.join(", ")})`).join(", ") : "없음");
    for (const c of labeling.checks) add(c.level, c.title, c.detail);
  }

  // ── AI 예측 ──
  section("AI 제형·맛 예측");
  const p = extras.prediction;
  if (!p) {
    add("기록 시점에 AI 예측이 아직 없었어요.");
  } else {
    add("확신도", p.confidence, p.confidenceReason);
    add("예상 제형", p.formulation);
    add("예상 맛", p.taste);
    for (const pr of p.problems) add(`예상 문제 (${pr.severity})`, pr.title, pr.detail);
    for (const s of p.sweetenerEffects) add("감미료 영향", s);
    for (const s of p.needsCheck) add("확인 필요", s);
  }

  section("시제품 결과 (직접 적기)");
  add("실제 맛·식감", "");
  add("실제 당도(Brix)·pH", "");
  add("다음에 바꿀 점", "");

  lines.push({ cells: [] });
  add("씨씨피헬스 연구일지 계산값이에요. 참고값·예상값 원료는 실제 규격서와 다를 수 있어요. 최종 판단은 시제품과 사람이 해요.");
  return lines;
}
