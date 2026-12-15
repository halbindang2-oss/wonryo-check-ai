"use server";
// 배합 점검 요청을 서버에서 처리한다.
// 로그인 여부를 여기서도 다시 확인하고(화면만 믿지 않음), 받은 값을 검사한 뒤 계산한다.
import { requireAllowedUser } from "@/lib/auth";
import { analyze, checkRatios, type AnalysisResult, type ProductType, type RowInput } from "@/lib/calc";
import { NUTRIENT_KEYS } from "@/lib/ingredients";
import { checkLabeling, type LabelingResult } from "@/lib/labeling";

export type AnalyzeRequest = {
  productName: string;
  productType: ProductType;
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
    }
  | { ok: false; error: string };

const MAX_ROWS = 50;

function toNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** 브라우저에서 온 값은 믿지 않고 형태를 다시 맞춘다. */
function sanitize(request: AnalyzeRequest): AnalyzeRequest | null {
  if (!request || !Array.isArray(request.rows)) return null;
  const productType: ProductType = request.productType === "beverage" ? "beverage" : "food";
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
    labeling: checkLabeling(result, input.claims),
  };
}
