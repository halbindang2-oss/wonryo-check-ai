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

export type Ingredient = {
  id: string;
  name: string;
  aliases: string[];
  isSweetener: boolean;
  note?: string;
  per100g: Nutrients;
};

export const INGREDIENTS: Ingredient[] = data.items;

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
