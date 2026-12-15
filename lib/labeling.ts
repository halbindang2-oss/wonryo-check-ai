// 표시사항 점검 (PLAN 작업 6, PRD must 3)
// - 원재료명을 많이 사용한 순서로 정렬한다.
// - 알레르기 유발물질 목록과 원료 이름을 대조한다.
// - 강조 문구(무당·저당·무가당 등)와 질병 관련 표현을 점검한다.
// 판단마다 근거(법령·고시 이름)를 붙이고, 기준표로 판단할 수 없으면 "확인 필요"로 남긴다.
import rules from "@/data/labeling.json";
import type { AnalysisResult } from "@/lib/calc";
import { findIngredient } from "@/lib/ingredients";

export type CheckLevel = "경고" | "안내" | "확인 필요";

export type LabelCheck = {
  level: CheckLevel;
  title: string;
  detail: string;
  basis: string;
};

export type AllergenHit = {
  name: string;
  effective: string;
  note?: string;
  ingredients: string[];
};

export type LabelingResult = {
  /** 원재료명 표시 순서 (많이 사용한 순) */
  order: { name: string; ratio: number }[];
  allergens: AllergenHit[];
  checks: LabelCheck[];
  basis: { order: string; allergen: string };
};

function normalize(text: string) {
  return text.replace(/\s+/g, "").toLowerCase();
}

function containsAny(text: string, words: string[]) {
  const t = normalize(text);
  return words.filter((w) => t.includes(normalize(w)));
}

/** 원료 이름 하나에 해당하는 알레르기 유발물질 이름 목록 */
export function matchAllergens(ingredientName: string): string[] {
  const name = normalize(ingredientName);
  return rules.allergens.items
    .filter((item) => {
      if (item.exclude.some((ex) => name.includes(normalize(ex)))) {
        // 제외 낱말을 빼고도 다른 낱말이 남아 있는지 본다. (예: "카카오버터와 우유" 같은 경우)
        let rest = name;
        for (const ex of item.exclude) rest = rest.split(normalize(ex)).join("");
        return item.keywords.some((k) => rest.includes(normalize(k)));
      }
      return item.keywords.some((k) => name.includes(normalize(k)));
    })
    .map((item) => item.name);
}

export function checkLabeling(analysis: AnalysisResult, claimText: string, foodCategory = ""): LabelingResult {
  const b = rules.basis;

  // 1. 원재료명 순서: 비율이 큰 순서, 같으면 입력 순서
  const order = analysis.rows
    .map((row, index) => ({ name: row.name, ratio: row.ratio, index }))
    .sort((a, b2) => b2.ratio - a.ratio || a.index - b2.index)
    .map(({ name, ratio }) => ({ name, ratio }));

  // 2. 알레르기 유발물질
  const allergens: AllergenHit[] = [];
  for (const item of rules.allergens.items) {
    const ingredients = analysis.rows
      .filter((row) => matchAllergens(row.name).includes(item.name))
      .map((row) => row.name);
    if (ingredients.length > 0) {
      allergens.push({
        name: item.name,
        effective: item.effective,
        note: "note" in item ? (item.note as string) : undefined,
        ingredients,
      });
    }
  }

  // 3. 강조 문구와 표현 점검
  const checks: LabelCheck[] = [];
  const hasSweetener = analysis.sweeteners.length > 0;
  const sugarLabel = analysis.sugar.label;
  const claimsSugarFree = containsAny(claimText, rules.claims.sugarFree);
  const claimsNoAdded = containsAny(claimText, rules.claims.noAddedSugar);
  const diseaseWords = containsAny(claimText, rules.claims.disease);
  const addedSugarRows = analysis.rows
    .filter((row) => containsAny(row.name, rules.addedSugarKeywords).length > 0)
    .map((row) => row.name);

  // 무당·저당 기준 충족 여부는 결과 화면 위쪽 "당류 판정"에서 보여 주므로, 표시사항 경고로는 다시 띄우지 않는다. (2026-12-15 사용자 요청)
  if (claimsNoAdded.length > 0 && (hasSweetener || addedSugarRows.length > 0)) {
    const used = [...analysis.sweeteners, ...addedSugarRows];
    checks.push({
      level: "경고",
      title: '"무가당" 표시를 쓸 수 없을 수 있어요',
      detail: `무가당은 당류나 당을 대신하는 원재료를 넣지 않았을 때 쓰는 표시예요. 넣은 원료: ${used.join(", ")}`,
      basis: b.emphasis,
    });
  }

  const sugarClaimUsed =
    claimsSugarFree.length > 0 || claimsNoAdded.length > 0 || sugarLabel === "무당";
  if (hasSweetener && sugarClaimUsed) {
    // 열량 데이터가 빠진 원료가 있으면 숫자를 지어내지 않고 "계산 보류"로 적는다.
    const kcalText =
      analysis.missing.kcal.length > 0
        ? "열량(데이터 없는 원료가 있어 계산 보류)"
        : `열량(${analysis.sugar.unit}당 ${Math.round(analysis.nutrition.kcal * 10) / 10}kcal)`;
    checks.push({
      level: "안내",
      title: "감미료 함유 사실과 열량을 함께 표시해야 해요",
      detail: `감미료(${analysis.sweeteners.join(", ")})를 넣은 제품에 무당·무가당·제로슈거 같은 표시를 하면, 그 표시 주변에 감미료 함유 사실과 ${kcalText}을 함께 적어야 해요.`,
      basis: b.sweetenerNotice,
    });
  }

  if (diseaseWords.length > 0) {
    checks.push({
      level: "경고",
      title: "질병과 관련된 표현이 있어요",
      detail: `"${diseaseWords.join('", "')}" 같은 표현은 일반 식품에 쓰면 질병 예방·치료 효능으로 오해할 수 있어 금지될 수 있어요.`,
      basis: b.disease,
    });
  }
  if (
    containsAny(claimText, ["혈당"]).length > 0 &&
    hasSweetener &&
    (sugarLabel === "저당" || sugarLabel === "무당")
  ) {
    checks.push({
      level: "확인 필요",
      title: "감미료를 넣은 저당 식품의 혈당 관련 표시는 제한될 예정이에요",
      detail: "2028-01-01부터 감미료를 넣은 저당 식품에 식후 혈당 관련 기능성 표시를 하는 것이 제한될 예정이에요.",
      basis: b.glucoseClaim,
    });
  }

  // 식품첨가물: 증점제처럼 원재료명에 용도를 함께 적어야 할 수 있는 첨가물을 안내한다.
  const additiveRows = analysis.rows
    .map((row) => ({ name: row.name, use: findIngredient(row.name)?.additive }))
    .filter((r): r is { name: string; use: string } => Boolean(r.use));
  if (additiveRows.length > 0) {
    const examples = additiveRows.map((r) => `${r.use}(${r.name})`).join(", ");
    checks.push({
      level: "확인 필요",
      title: "식품첨가물은 용도와 이름을 함께 적어야 할 수 있어요",
      detail: `넣은 첨가물: ${examples}. 증점제처럼 원재료명에 용도를 함께 적어야 하는 첨가물인지, 사용량 기준은 맞는지 표시기준과 식품첨가물 기준 원문으로 확인하세요.`,
      basis: b.additiveUse,
    });
  }

  // 식품유형: 기준·규격 숫자는 이 앱에 없으므로 확인할 곳만 안내하고, 주원료가 유형과 맞아 보이는지만 본다.
  if (foodCategory) {
    checks.push({
      level: "확인 필요",
      title: `식품유형 "${foodCategory}"의 기준·규격을 확인하세요`,
      detail: `포장에 식품유형을 "${foodCategory}"(으)로 적어야 해요. 이 유형의 정의(주원료 조건)와 기준·규격(성분·미생물 등)은 식품공전 원문으로 확인하세요. 이 앱은 유형별 기준 숫자를 갖고 있지 않아요.`,
      basis: b.foodCategory,
    });
    const names = analysis.rows.map((row) => row.name);
    const meatRows = names.filter(
      (name) =>
        matchAllergens(name).some((a) => ["쇠고기", "돼지고기", "닭고기"].includes(a)) ||
        containsAny(name, rules.meatKeywords).length > 0,
    );
    if (foodCategory === "식육추출가공품" && meatRows.length === 0) {
      checks.push({
        level: "확인 필요",
        title: "식육 원료가 보이지 않아요",
        detail: "식육추출가공품은 고기·뼈 같은 식육을 추출한 제품이에요. 배합에서 식육 원료(예: 사골, 소고기, 흑염소)를 찾지 못했어요. 원료 이름을 확인하거나 식품유형을 다시 골라 주세요.",
        basis: b.foodCategory,
      });
    }
    if (foodCategory === "액상차" && meatRows.length > 0) {
      checks.push({
        level: "확인 필요",
        title: "액상차에 식육 원료가 들어 있어요",
        detail: `액상차는 식물성 원료로 만드는 차예요. 들어간 식육 원료: ${meatRows.join(", ")}. 식육추출가공품 같은 다른 유형이 맞는지 확인하세요.`,
        basis: b.foodCategory,
      });
    }
  }

  // 건강식품: 건강기능식품 인정을 받지 않았다면 법적으로 일반식품이다.
  if (analysis.productType === "health") {
    checks.push({
      level: "안내",
      title: "건강식품은 건강기능식품으로 오해받지 않게 표시해야 해요",
      detail:
        '식약처 인정을 받은 건강기능식품이 아니면 "건강기능식품"이라는 말, 인정 마크, 기능성 효과 표현을 쓸 수 없어요. 인정을 받을 계획이라면 기능성 원료와 표시 기준을 따로 확인하세요.',
      basis: b.healthFood,
    });
  }
  const functionalWords = containsAny(claimText, rules.claims.healthFunctional);
  if (functionalWords.length > 0) {
    checks.push({
      level: "확인 필요",
      title: "기능성으로 보일 수 있는 표현이 있어요",
      detail: `"${functionalWords.join('", "')}" 같은 표현은 기능성 표시로 볼 수 있어요. 건강기능식품 인정이나 일반식품 기능성 표시 요건(인정된 기능성 원료 사용, "본 제품은 건강기능식품이 아닙니다" 같은 문구 등)을 갖췄는지 확인하세요.`,
      basis: b.functionalClaim,
    });
  }

  const unknownRows = analysis.rows.filter((row) => row.source !== "기준표").map((r) => r.name);
  if (unknownRows.length > 0) {
    checks.push({
      level: "확인 필요",
      title: "기준표에 없는 원료의 알레르기 성분을 확인해 주세요",
      detail: `이름만으로는 알레르기 성분을 다 알 수 없어요. 원료 규격서로 확인하세요: ${unknownRows.join(", ")}`,
      basis: b.allergen,
    });
  }
  if (allergens.some((a) => a.ingredients.length > 0)) {
    checks.push({
      level: "확인 필요",
      title: "복합원재료의 하위 원료도 확인해 주세요",
      detail: "여러 원료가 섞인 원료는 그 안의 원료까지 알레르기 대상인지 확인해야 해요. 이 앱은 원료 이름만으로 대조했어요.",
      basis: b.allergen,
    });
  }
  checks.push({
    level: "확인 필요",
    title: "사용 금지 원료와 첨가물 사용 한도는 아직 점검하지 않았어요",
    detail: "이 앱의 기준표에는 금지 원료 목록과 첨가물 사용 한도가 없어요. 식품의 기준 및 규격과 식품첨가물 기준으로 따로 확인하세요.",
    basis: "기준표 없음",
  });

  return { order, allergens, checks, basis: { order: b.order, allergen: b.allergen } };
}
