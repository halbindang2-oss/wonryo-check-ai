"use server";
// 배합 점검 요청을 서버에서 처리한다.
// 로그인 여부를 여기서도 다시 확인하고(화면만 믿지 않음), 받은 값을 검사한 뒤 계산한다.
import { requireAllowedUser } from "@/lib/auth";
import { analyze, checkRatios, type AnalysisResult, type ProductType, type RowInput } from "@/lib/calc";
import { NUTRIENT_KEYS } from "@/lib/ingredients";
import { checkLabeling, type LabelingResult } from "@/lib/labeling";
import { predictWithAI, type PredictOutcome } from "@/lib/openai.server";
import { type FoodCategory, isFoodCategory } from "@/lib/product-type";

export type AnalyzeRequest = {
  productName: string;
  productType: ProductType;
  /** 식품유형 (선택, 예: "액상차", "식육추출가공품"). 고르지 않으면 빈 문자열 */
  foodCategory?: FoodCategory | "";
  /** 그 유형으로 만들 제품 (선택, 예: "사골곰탕") */
  foodProduct?: string;
  /** 포장에 쓸 강조 문구 (선택, 예: "무당, 제로슈거") */
  claims: string;
  rows: RowInput[];
};

export type AnalyzeResponse =
  | {
      ok: true;
      productName: string;
      claims: string;
      result: AnalysisResult;
      labeling: LabelingResult;
      /** AI 예측을 따로 요청할 때 다시 보낼 입력값 (서버가 다시 검사·계산함) */
      request: AnalyzeRequest;
    }
  | { ok: false; error: string };

const MAX_ROWS = 50;

function toNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** 브라우저에서 온 값은 믿지 않고 형태를 다시 맞춘다. */
function sanitize(request: AnalyzeRequest): AnalyzeRequest | null {
  if (!request || !Array.isArray(request.rows)) return null;
  const productType: ProductType =
    request.productType === "beverage" || request.productType === "health" ? request.productType : "food";
  const rows: RowInput[] = request.rows.slice(0, MAX_ROWS).map((row) => {
    const manual: RowInput["manual"] = {};
    for (const key of NUTRIENT_KEYS) manual[key] = toNumberOrNull(row?.manual?.[key]);
    return {
      name: String(row?.name ?? "").trim().slice(0, 100),
      ratio: toNumberOrNull(row?.ratio) ?? NaN,
      pricePerKg: toNumberOrNull(row?.pricePerKg),
      manual,
    };
  });
  return {
    productName: String(request.productName ?? "").trim().slice(0, 100),
    productType,
    foodCategory: isFoodCategory(request.foodCategory) ? request.foodCategory : "",
    foodProduct: isFoodCategory(request.foodCategory) ? String(request.foodProduct ?? "").trim().slice(0, 30) : "",
    claims: String(request.claims ?? "").trim().slice(0, 300),
    rows,
  };
}

export async function analyzeRecipe(request: AnalyzeRequest): Promise<AnalyzeResponse> {
  await requireAllowedUser();

  const input = sanitize(request);
  if (!input || input.rows.length === 0) {
    return { ok: false, error: "원료를 한 줄 이상 입력해 주세요." };
  }
  if (input.rows.some((r) => !r.name)) {
    return { ok: false, error: "원료 이름이 비어 있는 줄이 있어요." };
  }

  const ratio = checkRatios(input.rows);
  if (!ratio.ok) {
    return { ok: false, error: ratio.message };
  }

  const result = analyze(input.rows, input.productType);
  return {
    ok: true,
    productName: input.productName || "이름 없는 제품",
    claims: input.claims,
    result,
    labeling: checkLabeling(result, input.claims, input.foodCategory),
    request: input,
  };
}

export type PredictResponse = PredictOutcome;

/**
 * AI 제형·맛 예측. 계산 결과는 먼저 보여 주고, 시간이 걸리는 AI 예측은 결과 화면에서 따로 부른다.
 * 브라우저가 보낸 계산 결과는 믿지 않고, 입력값으로 서버에서 다시 계산한 뒤 AI에 보낸다.
 */
export async function predictFormulation(request: AnalyzeRequest): Promise<PredictResponse> {
  await requireAllowedUser();

  const input = sanitize(request);
  if (!input || input.rows.length === 0 || input.rows.some((r) => !r.name)) {
    return { ok: false, error: "예측할 배합이 올바르지 않아요. 배합 입력 화면에서 다시 점검해 주세요." };
  }
  if (!checkRatios(input.rows).ok) {
    return { ok: false, error: "비율 합계가 맞지 않아 예측할 수 없어요." };
  }

  const analysis = analyze(input.rows, input.productType);
  return predictWithAI(input.productName || "이름 없는 제품", analysis, [input.foodCategory, input.foodProduct].filter(Boolean).join(" / "));
}
