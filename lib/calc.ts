// 배합을 받아 영양성분, 무당·저당 판정, 원가를 계산한다.
// 숫자는 AI가 아니라 이 프로그램이 정해진 공식으로 계산한다. (PLAN 작업 5, PRD must 2)
import rules from "@/data/rules.json";
import {
  describeSource,
  findIngredient,
  NUTRIENT_KEYS,
  type NutrientKey,
  type Nutrients,
} from "@/lib/ingredients";
import { findOfficial } from "@/lib/nutrition-db";

import { PRODUCT_TYPE_LABELS, type ProductType } from "@/lib/product-type";

export { PRODUCT_TYPE_LABELS, type ProductType };

/** 당류 기준을 고를 때 쓰는 구분 (건강식품은 일반 식품 기준) */
function sugarBasis(productType: ProductType): "food" | "beverage" {
  return productType === "beverage" ? "beverage" : "food";
}

/** 입력 화면 한 줄 */
export type RowInput = {
  name: string;
  /** 배합 비율(무게 %) */
  ratio: number;
  /** 1kg당 단가(원). 모르면 null */
  pricePerKg: number | null;
  /** 기준표에 없는 원료일 때 직접 넣은 100g당 영양값. 빈칸은 null(데이터 없음) */
  manual?: Partial<Record<NutrientKey, number | null>>;
};

export type RowSource = "기준표" | "직접 입력" | "데이터 없음";

export type SugarLabel = "무당" | "저당" | "기준 미충족" | "판정 보류";

export type AnalysisResult = {
  productType: ProductType;
  ratioSum: number;
  rows: {
    name: string;
    ratio: number;
    source: RowSource;
    isSweetener: boolean;
    /** 기준표 원료일 때 값의 출처 (예: "공식: 농촌진흥청 (도라지_뿌리_생것)") */
    sourceDetail?: string;
    /** 원료 100g에 든 당류(g). 값이 없으면 null(데이터 없음) */
    sugarPer100: number | null;
    /** 이 원료가 제품 100g(ml)에 보태는 당류(g) = 원료 당류 × 비율. 값이 없으면 null */
    sugarContribution: number | null;
  }[];
  /** 제품 100g(음료는 100ml)당 영양성분 */
  nutrition: Nutrients;
  /** 영양성분별로 값이 없는 원료 이름 목록 */
  missing: Record<NutrientKey, string[]>;
  sugar: { label: SugarLabel; value: number; unit: "100g" | "100ml"; reason: string };
  cost: { perKg: number; missingPrice: string[] };
  sweeteners: string[];
};

export type RatioCheck = { ok: true; sum: number } | { ok: false; sum: number; message: string };

/** 소수점 계산 오차를 없애기 위해 반올림한다. */
function round(value: number, digits: number) {
  const p = 10 ** digits;
  return Math.round(value * p) / p;
}

/** 비율 합계가 100%(허용 오차 ±0.5%)인지 확인한다. */
export function checkRatios(rows: Pick<RowInput, "ratio">[]): RatioCheck {
  const sum = round(
    rows.reduce((acc, r) => acc + (Number.isFinite(r.ratio) ? r.ratio : 0), 0),
    4,
  );
  if (rows.some((r) => !Number.isFinite(r.ratio) || r.ratio <= 0)) {
    return { ok: false, sum, message: "비율은 0보다 큰 숫자로 모두 입력해 주세요." };
  }
  if (Math.abs(sum - 100) > rules.ratioTolerance) {
    return {
      ok: false,
      sum,
      message: `비율 합계가 ${sum}%예요. 100%(±${rules.ratioTolerance}%)가 되도록 다시 입력해 주세요.`,
    };
  }
  return { ok: true, sum };
}

/**
 * 당류 값으로 무당·저당을 판정한다. 판정은 반올림 전 값으로 한다.
 * 음료는 100ml 기준이며, 이 앱은 음료의 비중을 1(100g = 100ml)로 가정한다.
 */
export function judgeSugar(sugarPer100: number, productType: ProductType): SugarLabel {
  if (sugarPer100 < rules.sugar.sugarFreeBelow) return "무당";
  if (sugarPer100 < rules.sugar.lowSugarBelow[sugarBasis(productType)]) return "저당";
  return "기준 미충족";
}

/** 배합 전체를 계산한다. 비율 확인을 통과한 입력만 넣어야 한다. */
export function analyze(rows: RowInput[], productType: ProductType): AnalysisResult {
  const nutrition = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Nutrients;
  const missing = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, [] as string[]])) as Record<
    NutrientKey,
    string[]
  >;
  const resultRows: AnalysisResult["rows"] = [];
  const sweeteners: string[] = [];
  let costPerKg = 0;
  const missingPrice: string[] = [];

  for (const row of rows) {
    const share = row.ratio / 100;
    // 짧은 이름 기준표에서 먼저 찾고, 없으면 공식 전체 목록에서 공식 식품명으로 찾는다.
    const found = findIngredient(row.name) ?? findOfficial(row.name);
    const manualValues = row.manual ?? {};
    const hasManual = NUTRIENT_KEYS.some((k) => typeof manualValues[k] === "number");

    let source: RowSource = "데이터 없음";
    if (found) source = "기준표";
    else if (hasManual) source = "직접 입력";

    for (const key of NUTRIENT_KEYS) {
      const value = found ? found.per100g[key] : manualValues[key];
      if (typeof value === "number" && Number.isFinite(value)) {
        nutrition[key] += value * share;
      } else {
        // 값이 없으면 지어내지 않고 "데이터 없음"으로 남긴다.
        missing[key].push(row.name);
      }
    }

    if (found?.isSweetener) sweeteners.push(found.name);

    if (row.pricePerKg !== null && Number.isFinite(row.pricePerKg) && row.pricePerKg >= 0) {
      costPerKg += row.pricePerKg * share;
    } else {
      missingPrice.push(row.name);
    }

    const rowSugar = found ? found.per100g.sugars : manualValues.sugars;
    const sugarPer100 = typeof rowSugar === "number" && Number.isFinite(rowSugar) ? rowSugar : null;
    resultRows.push({
      sugarPer100,
      sugarContribution: sugarPer100 === null ? null : round(sugarPer100 * share, 4),
      name: found?.name ?? row.name,
      ratio: row.ratio,
      source,
      isSweetener: found?.isSweetener ?? false,
      sourceDetail: found ? describeSource(found) : undefined,
    });
  }

  for (const key of NUTRIENT_KEYS) nutrition[key] = round(nutrition[key], 4);

  const unit = productType === "beverage" ? "100ml" : "100g";
  let sugar: AnalysisResult["sugar"];
  if (missing.sugars.length > 0) {
    sugar = {
      label: "판정 보류",
      value: nutrition.sugars,
      unit,
      reason: `당류 데이터가 없는 원료가 있어요: ${missing.sugars.join(", ")}`,
    };
  } else {
    const label = judgeSugar(nutrition.sugars, productType);
    const limit = rules.sugar.lowSugarBelow[sugarBasis(productType)];
    const reason =
      label === "무당"
        ? `당류가 ${unit}당 ${rules.sugar.sugarFreeBelow}g 미만이에요.`
        : label === "저당"
          ? `당류가 ${unit}당 ${limit}g 미만이에요. (무당 기준 ${rules.sugar.sugarFreeBelow}g 미만은 넘어요)`
          : `당류가 ${unit}당 ${limit}g 이상이에요.`;
    sugar = { label, value: nutrition.sugars, unit, reason };
  }

  return {
    productType,
    ratioSum: round(rows.reduce((a, r) => a + r.ratio, 0), 4),
    rows: resultRows,
    nutrition,
    missing,
    sugar,
    cost: { perKg: round(costPerKg, 2), missingPrice },
    sweeteners,
  };
}
