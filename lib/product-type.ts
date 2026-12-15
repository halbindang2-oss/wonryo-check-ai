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

/**
 * 식품유형(식품공전의 유형 이름). 지금 만들 수 있는 제품 2가지만 둔다. (2026-12-15 사용자 요청)
 * 기준·규격 숫자는 이 앱이 갖고 있지 않으므로, 점검 화면에서는 "확인 필요"로 안내만 한다.
 */
export const FOOD_CATEGORIES = [
  {
    name: "액상차",
    hint: "식물성 원료(잎·뿌리·열매 등)를 추출·농축하거나 당에 절여 만든 액상 차. 청은 물에 타 마시는 차로 만들 때 액상차로 보고하는 경우가 많아요",
    liquid: true,
    // 이 유형으로 흔히 만드는 제품 (예시). 실제 유형 분류는 품목제조보고 기준으로 확인한다.
    // 홍삼 진액은 액상차가 아니라 인삼제품류(홍삼농축액 등)라서 넣지 않는다.
    // 청은 물에 타 마시는 차로 만들 때 액상차로 보고하는 경우가 많다 (유자차·모과차 등).
    products: [
      "도라지차", "생강차", "대추차", "쌍화차", "오미자차", "헛개차", "칡차", "둥굴레차", "결명자차", "보리차", "옥수수수염차",
      "유자청", "생강청", "모과청", "대추청", "레몬청", "자몽청", "도라지청", "배도라지청", "매실청",
    ],
  },
  {
    name: "식육추출가공품",
    hint: "고기·뼈 같은 식육을 추출해 만든 제품",
    liquid: true,
    products: ["사골곰탕", "도가니탕", "우족탕", "소꼬리곰탕", "갈비탕 육수", "삼계탕 육수", "흑염소 진액", "녹용 진액", "닭 육수"],
  },
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number]["name"];

export function isFoodCategory(value: unknown): value is FoodCategory {
  return FOOD_CATEGORIES.some((c) => c.name === value);
}
