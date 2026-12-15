// 공식 원재료성식품(농·축산물) 영양성분 전체 목록(data/nutrition-db.json)에서 공식 식품명으로 원료를 찾는다.
// 값이 큰 파일이라 서버 계산(lib/calc.ts)에서만 쓴다. 입력 화면은 이름 목록(data/nutrition-names.json)만 쓴다.
import db from "@/data/nutrition-db.json";
import type { Ingredient } from "@/lib/ingredients";

type Row = [
  name: string,
  code: string,
  kcal: number | null,
  carbs: number | null,
  sugars: number | null,
  protein: number | null,
  fat: number | null,
  sodium: number | null,
  source: string,
  dataDate: string,
  basis: string,
];

function normalize(name: string) {
  return name.replace(/\s+/g, "").toLowerCase();
}

let index: Map<string, Row> | null = null;
function getIndex() {
  if (!index) index = new Map((db.items as Row[]).map((row) => [normalize(row[0]), row]));
  return index;
}

/** 공식 식품명(예: "배_신고_생것")으로 찾는다. 없으면 undefined. */
export function findOfficial(name: string): Ingredient | undefined {
  const row = getIndex().get(normalize(name));
  if (!row) return undefined;
  const [foodName, code, kcal, carbs, sugars, protein, fat, sodium, source, dataDate, basis] = row;
  return {
    id: `official-${code}`,
    name: foodName,
    aliases: [],
    isSweetener: false,
    per100g: { kcal, carbs, sugars, sugarAlcohol: 0, protein, fat, sodium },
    source: {
      type: "공식",
      name: source === "농촌진흥청" ? "농촌진흥청 국가표준식품성분표" : "식품의약품안전처 식품영양성분DB",
      foodName: basis === "100ml" ? `${foodName}, 100ml 값을 100g으로 봄` : foodName,
      foodCode: code,
      dataDate,
    },
  };
}
