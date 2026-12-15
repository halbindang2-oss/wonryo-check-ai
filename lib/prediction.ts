// AI 제형·맛 예측의 규칙, 응답 형식, 결과 검사 (PLAN 작업 7, PRD must 1)
// 이 파일은 AI를 직접 부르지 않는다. AI 호출은 lib/openai.server.ts에서 서버에서만 한다.
import { PRODUCT_TYPE_LABELS, type AnalysisResult } from "@/lib/calc";

export type Confidence = "상" | "중" | "하";
export type Severity = "높음" | "중간" | "낮음";

export type Prediction = {
  formulation: string;
  taste: string;
  confidence: Confidence;
  confidenceReason: string;
  basis: { ingredient: string; ratio: number; reason: string }[];
  problems: { title: string; severity: Severity; detail: string }[];
  sweetenerEffects: string[];
  needsCheck: string[];
};

export type PredictionNotice = string;

/** AI에게 주는 규칙. PRD 5번 must 1의 "AI가 지킬 규칙"을 그대로 옮겼다. */
export const SYSTEM_PROMPT = `당신은 식품회사 신제품 개발을 돕는 식품공학 보조자입니다.
사용자가 준 원료 배합을 보고, 완성품의 예상 제형과 맛, 생길 수 있는 문제점을 한국어로 예측합니다.

반드시 지킬 규칙:
1. 예측마다 근거가 된 원료와 배합 비율(%)을 basis에 적는다. 입력에 없는 원료를 근거로 쓰지 않는다.
2. 예측의 확신도를 상·중·하로 정하고, 그렇게 정한 이유를 한 문장으로 적는다. 확신하기 어려우면 "하"로 한다.
3. 예상 문제점(분리, 쓴맛, 덩어리짐, 침전, 식감, 보존성 등)은 심각한 순서대로 최대 3개까지만 적는다.
4. 당을 빼거나 대체감미료를 쓴 배합이면, 생길 수 있는 변화(단맛 부족, 뒷맛, 식감·보존성 변화)를 sweetenerEffects에 반드시 적는다. 해당하지 않으면 빈 배열로 둔다.
5. 점도, 수분, pH, 당도(Brix) 같은 수치는 근거 없이 지어내지 않는다. 수치가 필요하면 "측정 필요"라고 쓴다.
6. 영양성분과 당류 값은 이미 프로그램이 계산했다. 다시 계산하거나 다른 숫자를 말하지 않는다.
7. 사용 금지 원료, 첨가물 사용 한도처럼 법적 판단이 필요한데 확실하지 않은 내용은 단정하지 말고 needsCheck에 "확인 필요" 항목으로 적는다.
8. 질병 예방·치료 효과를 말하지 않는다.`;

/** AI 응답이 반드시 따라야 하는 형식(JSON Schema, strict 모드) */
export const PREDICTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "formulation",
    "taste",
    "confidence",
    "confidenceReason",
    "basis",
    "problems",
    "sweetenerEffects",
    "needsCheck",
  ],
  properties: {
    formulation: { type: "string", description: "예상 제형(질감, 상태)을 1~2문장으로" },
    taste: { type: "string", description: "예상 맛을 1~2문장으로" },
    confidence: { type: "string", enum: ["상", "중", "하"] },
    confidenceReason: { type: "string" },
    basis: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["ingredient", "ratio", "reason"],
        properties: {
          ingredient: { type: "string" },
          ratio: { type: "number" },
          reason: { type: "string" },
        },
      },
    },
    problems: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "severity", "detail"],
        properties: {
          title: { type: "string" },
          severity: { type: "string", enum: ["높음", "중간", "낮음"] },
          detail: { type: "string" },
        },
      },
    },
    sweetenerEffects: { type: "array", items: { type: "string" } },
    needsCheck: { type: "array", items: { type: "string" } },
  },
} as const;

/** AI에게 보낼 배합 설명. 계산된 숫자는 참고로만 주고 다시 계산하지 말라고 한다. */
export function buildUserPrompt(productName: string, analysis: AnalysisResult, foodCategory = ""): string {
  const kind =
    analysis.productType === "health"
      ? "건강식품(건강기능식품 인정은 받지 않은 일반식품)"
      : PRODUCT_TYPE_LABELS[analysis.productType];
  const rows = analysis.rows
    .map((r) => `- ${r.name}: ${r.ratio}%${r.isSweetener ? " (대체감미료)" : ""}`)
    .join("\n");
  const n = analysis.nutrition;
  return `제품 이름: ${productName}
제품 형태: ${kind}
식품유형: ${foodCategory || "정하지 않음"}
배합 (무게 %):
${rows}

프로그램이 이미 계산한 값 (다시 계산하지 말 것, ${analysis.sugar.unit}당):
- 당류 ${n.sugars}g, 당알코올 ${n.sugarAlcohol}g, 단백질 ${n.protein}g, 지방 ${n.fat}g
- 당류 판정: ${analysis.sugar.label}
- 대체감미료: ${analysis.sweeteners.length > 0 ? analysis.sweeteners.join(", ") : "없음"}

이 배합으로 만든 완성품의 제형과 맛, 예상 문제점을 규칙에 맞게 예측해 주세요.`;
}

const SEVERITY_ORDER: Severity[] = ["높음", "중간", "낮음"];
const NUMBER_CLAIM = /\d+(\.\d+)?\s*(cP|cps|mPa|%\s*수분|Brix|°Bx|pH)/i;

/**
 * AI 응답을 검사하고 규칙에 맞게 정리한다.
 * 규칙을 어긴 부분은 고치거나 화면에 알릴 안내(notices)로 남긴다.
 */
export function normalizePrediction(
  raw: unknown,
  analysis: AnalysisResult,
): { prediction: Prediction; notices: PredictionNotice[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<Prediction>;
  if (
    typeof p.formulation !== "string" ||
    typeof p.taste !== "string" ||
    !["상", "중", "하"].includes(p.confidence as string) ||
    !Array.isArray(p.basis) ||
    !Array.isArray(p.problems)
  ) {
    return null;
  }

  const notices: PredictionNotice[] = [];
  const names = new Set(analysis.rows.map((r) => r.name));

  // 규칙 1: 입력에 없는 원료를 근거로 쓰면 뺀다.
  const basis = p.basis.filter((b) => b && names.has(b.ingredient));
  if (basis.length < p.basis.length) {
    notices.push("입력에 없는 원료를 근거로 든 부분은 뺐어요.");
  }

  // 규칙 3: 심각한 순서, 최대 3개
  const problems = [...p.problems]
    .filter((x) => x && typeof x.title === "string")
    .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))
    .slice(0, 3);

  // 규칙 4: 감미료를 쓰거나 당을 뺐는데 변화 설명이 없으면 알린다.
  const sweetenerEffects = Array.isArray(p.sweetenerEffects) ? p.sweetenerEffects : [];
  const sugarRemoved = analysis.sugar.label === "무당" || analysis.sugar.label === "저당";
  if ((analysis.sweeteners.length > 0 || sugarRemoved) && sweetenerEffects.length === 0) {
    notices.push("AI가 감미료·당 감소에 따른 변화를 설명하지 않았어요. 단맛 부족, 뒷맛, 식감·보존성 변화를 시제품으로 확인하세요.");
  }

  // 규칙 5: 근거 없는 수치가 보이면 알린다.
  const allText = [p.formulation, p.taste, ...problems.map((x) => x.detail)].join(" ");
  if (NUMBER_CLAIM.test(allText)) {
    notices.push("AI 답에 점도·수분·당도 같은 수치가 들어 있어요. 측정값이 아니므로 참고만 하세요.");
  }

  const confidence = p.confidence as Confidence;
  return {
    prediction: {
      formulation: p.formulation,
      taste: p.taste,
      confidence,
      confidenceReason: typeof p.confidenceReason === "string" ? p.confidenceReason : "",
      basis,
      problems,
      sweetenerEffects,
      needsCheck: Array.isArray(p.needsCheck) ? p.needsCheck : [],
    },
    notices,
  };
}
