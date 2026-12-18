// 연구일지: 결과 화면에서 "배합"을 누르면 그 배합과 점검 결과를 기록으로 남긴다. (2026-12-15 사용자 요청, PRD 6번 변경)
// 이 파일은 기록 내용(글)만 만든다. 폴더에 쓰는 일은 lib/research-folder.ts가 한다.
import type { AnalyzeResponse } from "@/app/check/actions";
import type { Prediction } from "@/lib/prediction";
import { PRODUCT_TYPE_LABELS } from "@/lib/product-type";

type OkResponse = Extract<AnalyzeResponse, { ok: true }>;

export type LogExtras = {
  /** 원료 이름 → 넣은 중량(g). 입력 화면에서 점검할 때 함께 남겨 둔 값 */
  weights?: Record<string, number>;
  /** 제품 1개 중량(g) */
  unitWeight?: number | null;
  /** 로스율(%) */
  lossRate?: number | null;
  /** 로스율 출처: 완성량(실측) / 직접 입력 / 예상(원료 규칙표) */
  lossSource?: "완성량" | "직접 입력" | "예상" | null;
  /** 예상값인데 분류 못 한 원료가 있어 실제보다 작을 수 있음 */
  lossPartial?: boolean;
  /** 완성량(g) */
  yieldWeight?: number | null;
  /** AI 제형·맛 예측 (아직 안 나왔으면 없음) */
  prediction?: Prediction | null;
  /** 연구자가 덧붙인 메모 */
  memo?: string;
};

const r = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const won = (v: number) => `${Math.round(v).toLocaleString("ko-KR")}원`;

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** 파일 이름에 쓸 수 없는 글자를 바꾼다. */
export function safeFileName(text: string) {
  return text.replace(/[\\/:*?"<>|\r\n]+/g, "_").trim().slice(0, 60) || "이름없음";
}

export function stamp(date: Date) {
  return {
    day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
    fileTime: `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`,
  };
}

/** 원가 요약. 단가가 빠진 원료가 있으면 0원으로 치지 않고 "최소"로 쓴다. */
export function costText(response: OkResponse, extras: LogExtras) {
  const { cost, rows } = response.result;
  const loss = extras.lossRate && extras.lossRate > 0 && extras.lossRate < 100 ? extras.lossRate : null;
  const source =
    extras.lossSource === "예상" ? " (예상, 원료 규칙표)" : extras.lossSource === "완성량" ? " (실측)" : extras.lossSource === "직접 입력" ? " (직접 입력)" : "";
  const lossText = loss === null ? "미입력" : `${extras.lossSource === "예상" && extras.lossPartial ? "최소 " : ""}${r(loss, 1)}%${source}`;
  // 만들어질 개수 = 완성량 ÷ 1개 중량 (완성량 = 실측값, 없으면 투입 중량 × (1 − 로스율)). 끝수는 버린다.
  const totalWeight = extras.weights ? Object.values(extras.weights).reduce((a, b) => a + b, 0) : 0;
  const finished = extras.yieldWeight && extras.yieldWeight > 0 ? extras.yieldWeight : totalWeight * (1 - (loss ?? 0) / 100);
  const count = extras.unitWeight && extras.unitWeight > 0 && finished > 0 ? Math.floor(finished / extras.unitWeight + 1e-9) : null;
  const units =
    count === null
      ? "1개 중량 미입력"
      : `${count === 0 ? "1개도 안 나옴" : `약 ${count.toLocaleString("ko-KR")}개`} (완성량 ${Math.round(finished)}g ÷ 1개 ${extras.unitWeight}g${loss === null ? ", 로스율 없이 투입 기준" : ""})`;
  if (cost.missingPrice.length === rows.length) return { perKg: "계산 보류 (단가 없음)", perUnit: "계산 보류", loss: lossText, units };
  const prefix = cost.missingPrice.length > 0 ? "최소 " : "";
  // 완성품 원가 = 투입 원가 ÷ (1 − 로스율)
  const finishedPerKg = loss === null ? cost.perKg : cost.perKg / (1 - loss / 100);
  const perUnit =
    extras.unitWeight && extras.unitWeight > 0
      ? `${prefix}${won((finishedPerKg * extras.unitWeight) / 1000)} (1개 ${extras.unitWeight}g)`
      : "1개 중량 미입력";
  const perKg = loss === null ? `${prefix}${won(cost.perKg)}` : `${prefix}${won(finishedPerKg)} (로스 반영, 투입 기준 ${won(cost.perKg)})`;
  return { perKg, perUnit, loss: lossText, units };
}

/** 연구일지 한 건 (사람이 읽는 글, 마크다운) */
export function buildLogMarkdown(response: OkResponse, extras: LogExtras, date = new Date()) {
  const { result, labeling, productName, claims } = response;
  const { day, time } = stamp(date);
  const unit = result.sugar.unit;
  const costs = costText(response, extras);
  const lines: string[] = [];

  lines.push(`# 연구일지: ${productName}`, "");
  lines.push(`- 기록 일시: ${day} ${time}`);
  lines.push(`- 식품유형: ${response.request?.foodCategory || "정하지 않음"}${response.request?.foodProduct ? ` · 제품: ${response.request.foodProduct}` : ""}`);
  lines.push(`- 제품 형태: ${PRODUCT_TYPE_LABELS[result.productType] ?? "일반 식품"}`);
  if (claims) lines.push(`- 강조 문구: ${claims}`);
  lines.push(`- 로스율: ${costs.loss}${extras.yieldWeight ? ` (완성량 ${extras.yieldWeight}g)` : ""}`);
  lines.push(`- 당류 판정: **${result.sugar.label}** (당류 ${result.sugar.label === "판정 보류" ? "최소 " : ""}${r(result.sugar.value, 2)}g / ${unit})`);
  lines.push(`- 원가: 1kg당 ${costs.perKg} · 1개당 ${costs.perUnit}`);
  lines.push(`- 생산 개수: ${costs.units}`);
  if (extras.memo?.trim()) lines.push(`- 메모: ${extras.memo.trim()}`);
  lines.push("");

  lines.push("## 배합", "");
  lines.push(`| 원료 | 중량(g) | 비율(%) | 원료 당류(g/100g) | 제품에 보태는 당류(g/${unit}) | 영양값 출처 |`);
  lines.push("|---|---|---|---|---|---|");
  for (const row of result.rows) {
    const w = extras.weights?.[row.name];
    lines.push(
      `| ${row.name} | ${w ?? "-"} | ${r(row.ratio, 3)} | ${row.sugarPer100 == null ? "데이터 없음" : r(row.sugarPer100, 2)} | ${
        row.sugarContribution == null ? "데이터 없음" : r(row.sugarContribution, 3)
      } | ${row.sourceDetail ?? row.source} |`,
    );
  }
  const totalWeight = extras.weights ? Object.values(extras.weights).reduce((a, b) => a + b, 0) : null;
  if (totalWeight) lines.push("", `전체 중량: ${r(totalWeight, 3)} g`);
  lines.push("");

  lines.push(`## 영양성분 (${unit}당)`, "");
  const n = result.nutrition;
  const miss = (k: keyof typeof result.missing) => (result.missing[k].length > 0 ? ` (데이터 없음: ${result.missing[k].join(", ")} → 최소값)` : "");
  lines.push(`- 열량 ${r(n.kcal, 1)} kcal${miss("kcal")}`);
  lines.push(`- 탄수화물 ${r(n.carbs, 2)} g${miss("carbs")}`);
  lines.push(`- 당류 ${r(n.sugars, 2)} g${miss("sugars")}`);
  lines.push(`- 당알코올 ${r(n.sugarAlcohol, 2)} g${miss("sugarAlcohol")}`);
  lines.push(`- 단백질 ${r(n.protein, 2)} g${miss("protein")}`);
  lines.push(`- 지방 ${r(n.fat, 2)} g${miss("fat")}`);
  lines.push(`- 나트륨 ${r(n.sodium, 1)} mg${miss("sodium")}`);
  lines.push("");

  if (labeling) {
    lines.push("## 표시사항 점검", "");
    lines.push(`- 원재료명 순서: ${labeling.order.map((o) => o.name).join(", ")}`);
    const allergens = labeling.allergens.filter((a) => a.effective === "현행");
    lines.push(`- 알레르기: ${allergens.length > 0 ? allergens.map((a) => `${a.name}(${a.ingredients.join(", ")})`).join(", ") : "없음"}`);
    for (const c of labeling.checks) lines.push(`- [${c.level}] ${c.title}: ${c.detail}`);
    lines.push("");
  }

  lines.push("## AI 제형·맛 예측", "");
  const p = extras.prediction;
  if (!p) {
    lines.push("기록 시점에 AI 예측이 아직 없었어요.");
  } else {
    lines.push(`- 확신도: ${p.confidence} (${p.confidenceReason})`);
    lines.push(`- 예상 제형: ${p.formulation}`);
    lines.push(`- 예상 맛: ${p.taste}`);
    for (const pr of p.problems) lines.push(`- 예상 문제 [${pr.severity}] ${pr.title}: ${pr.detail}`);
    for (const s of p.sweetenerEffects) lines.push(`- 감미료 영향: ${s}`);
    for (const s of p.needsCheck) lines.push(`- 확인 필요: ${s}`);
  }
  lines.push("");

  lines.push("## 시제품 결과 (직접 적기)", "", "- 실제 맛·식감:", "- 실제 당도(Brix)·pH:", "- 다음에 바꿀 점:", "");
  lines.push("---", "씨씨피헬스 연구일지 계산값이에요. 참고값·예상값 원료는 실제 규격서와 다를 수 있어요. 최종 판단은 시제품과 사람이 해요.");
  return lines.join("\n");
}

/** 연구일지_목록.csv의 머리줄 */
export const CSV_HEADER = ["기록일", "시각", "식품유형", "제품 이름", "제품 형태", "원료(중량g)", "당류 판정", "당류(g)", "기준", "1kg당 원가", "로스율", "1개당 원가", "표시사항 경고", "확인 필요", "알레르기", "메모", "상세 파일"];

function csvCell(v: string) {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** 연구일지_목록.csv에 붙일 한 줄 */
export function buildCsvRow(response: OkResponse, extras: LogExtras, detailFile: string, date = new Date()) {
  return buildSummaryCells(response, extras, detailFile, date).map(csvCell).join(",");
}

/** 목록 한 줄의 칸들 (CSV 목록과 엑셀 "목록" 탭이 같이 쓴다) */
export function buildSummaryCells(response: OkResponse, extras: LogExtras, detailFile: string, date = new Date()) {
  const { result, labeling, productName } = response;
  const { day, time } = stamp(date);
  const costs = costText(response, extras);
  const ingredients = result.rows
    .map((row) => `${row.name} ${extras.weights?.[row.name] ?? r(row.ratio, 3) + "%"}${extras.weights?.[row.name] !== undefined ? "g" : ""}`)
    .join(" / ");
  const cells = [
    day,
    time,
    [response.request?.foodCategory, response.request?.foodProduct].filter(Boolean).join(" / "),
    productName,
    PRODUCT_TYPE_LABELS[result.productType] ?? "일반 식품",
    ingredients,
    result.sugar.label,
    String(r(result.sugar.value, 2)),
    result.sugar.unit,
    costs.perKg,
    costs.loss,
    `${costs.perUnit} · 생산 ${costs.units}`,
    String(labeling?.checks.filter((c) => c.level === "경고").length ?? 0),
    String(labeling?.checks.filter((c) => c.level === "확인 필요").length ?? 0),
    labeling?.allergens.filter((a) => a.effective === "현행").map((a) => a.name).join(", ") || "없음",
    extras.memo?.trim() ?? "",
    detailFile,
  ];
  return cells;
}
