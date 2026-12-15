// 원료 기준표(data/ingredients.json)를 읽고 이름으로 찾는다.
import data from "@/data/ingredients.json";

export const NUTRIENT_KEYS = [
  "kcal",
  "carbs",
  "sugars",
  "sugarAlcohol",
  "protein",
  "fat",
  "sodium",
] as const;

export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
export type Nutrients = Record<NutrientKey, number>;

/** 화면에 보여 줄 영양성분 이름과 단위 */
export const NUTRIENT_LABELS: Record<NutrientKey, { label: string; unit: string }> = {
  kcal: { label: "열량", unit: "kcal" },
  carbs: { label: "탄수화물", unit: "g" },
  sugars: { label: "당류", unit: "g" },
  sugarAlcohol: { label: "당알코올(대체감미료)", unit: "g" },
  protein: { label: "단백질", unit: "g" },
  fat: { label: "지방", unit: "g" },
  sodium: { label: "나트륨", unit: "mg" },
};

/** 영양값을 어디서 가져왔는지. 공식: 정부 자료, 참고값: 공식 자료에 없어 대표값 유지, 기본값: 물처럼 자명한 값 */
export type IngredientSource = {
  type: "공식" | "참고값" | "기본값" | "첨가물" | "예상값";
  name: string;
  /** 공식 자료의 식품명·식품코드·기준일 (공식일 때만) */
  foodName?: string;
  foodCode?: string;
  dataDate?: string;
};

export type Ingredient = {
  id: string;
  name: string;
  aliases: string[];
  isSweetener: boolean;
  /** 식품첨가물이면 용도 (예: "증점제", "산도조절제") */
  additive?: string;
  note?: string;
  /** 100g당 영양값. 공식 자료에 값이 없으면 null(데이터 없음) */
  per100g: Record<NutrientKey, number | null>;
  source: IngredientSource;
};

export const INGREDIENTS = data.items as Ingredient[];

/** 결과 화면 "영양값 출처" 칸에 쓸 짧은 설명 */
export function describeSource(item: Ingredient): string {
  if (item.source.type === "공식") return `공식: ${item.source.name.split(" ")[0]} (${item.source.foodName})`;
  if (item.source.type === "첨가물") return "첨가물 (규격서 값 필요)";
  if (item.source.type === "예상값") return `예상값: ${item.source.name}`;
  return item.source.type;
}

export const INGREDIENT_SOURCE = {
  description: data._출처,
  checkedAt: data._확인일,
  status: data._검증상태,
};

function normalize(name: string) {
  return name.replace(/\s+/g, "").toLowerCase();
}

/** 이름이나 다른 이름(별칭)으로 원료를 찾는다. 없으면 undefined. */
export function findIngredient(name: string): Ingredient | undefined {
  const key = normalize(name);
  if (!key) return undefined;
  return INGREDIENTS.find(
    (item) => normalize(item.name) === key || item.aliases.some((a) => normalize(a) === key),
  );
}
