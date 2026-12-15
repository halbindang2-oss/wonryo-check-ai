// 제품 형태. 화면(브라우저)과 서버가 함께 쓰므로 큰 데이터 파일을 불러오지 않는 작은 파일로 둔다.

/**
 * 건강식품은 식약처가 기능성을 인정한 "건강기능식품"이 아니면 법적으로 일반식품이라,
 * 무당·저당 판정은 일반 식품과 같은 100g 기준을 쓴다.
 */
export type ProductType = "food" | "health" | "beverage";

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  food: "일반 식품",
  health: "건강식품",
  beverage: "음료",
};
