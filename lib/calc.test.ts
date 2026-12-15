// 핵심 계산(비율 확인, 무당·저당 판정, 원가)이 맞는지 확인하는 가벼운 테스트
import { describe, expect, it } from "vitest";
import { analyze, checkRatios, judgeSugar } from "@/lib/calc";

describe("비율 합계 확인", () => {
  it("100%면 통과한다", () => {
    expect(checkRatios([{ ratio: 60 }, { ratio: 40 }]).ok).toBe(true);
  });
  it("허용 오차(±0.5%) 안이면 통과한다", () => {
    expect(checkRatios([{ ratio: 60 }, { ratio: 39.5 }]).ok).toBe(true);
    expect(checkRatios([{ ratio: 60 }, { ratio: 40.5 }]).ok).toBe(true);
  });
  it("허용 오차를 넘으면 계산하지 않는다", () => {
    const result = checkRatios([{ ratio: 60 }, { ratio: 39 }]);
    expect(result.ok).toBe(false);
    expect(result.sum).toBe(99);
  });
  it("0 이하 비율은 거절한다", () => {
    expect(checkRatios([{ ratio: 100 }, { ratio: 0 }]).ok).toBe(false);
  });
});

describe("무당·저당 판정 경계값", () => {
  it("일반 식품: 0.49g 무당, 0.5g 저당, 4.9g 저당, 5g 기준 미충족", () => {
    expect(judgeSugar(0.49, "food")).toBe("무당");
    expect(judgeSugar(0.5, "food")).toBe("저당");
    expect(judgeSugar(4.9, "food")).toBe("저당");
    expect(judgeSugar(5, "food")).toBe("기준 미충족");
  });

  it("건강식품은 일반 식품과 같은 100g 기준으로 판정한다", () => {
    expect(judgeSugar(4.9, "health")).toBe("저당");
    expect(judgeSugar(5, "health")).toBe("기준 미충족");
    expect(analyze([{ name: "도라지", ratio: 100, pricePerKg: null }], "health").sugar.unit).toBe("100g");
  });
  it("음료: 2.4g 저당, 2.5g 기준 미충족", () => {
    expect(judgeSugar(2.4, "beverage")).toBe("저당");
    expect(judgeSugar(2.5, "beverage")).toBe("기준 미충족");
  });
});

describe("배합 계산", () => {
  it("당이 없는 배합은 무당, 설탕을 넣으면 기준 미충족", () => {
    const sugarFree = analyze(
      [
        { name: "정제수", ratio: 90, pricePerKg: 0 },
        { name: "에리스리톨", ratio: 10, pricePerKg: 5000 },
      ],
      "beverage",
    );
    expect(sugarFree.sugar.label).toBe("무당");
    expect(sugarFree.sweeteners).toEqual(["에리스리톨"]);
    expect(sugarFree.nutrition.sugarAlcohol).toBe(10);

    const withSugar = analyze(
      [
        { name: "정제수", ratio: 85, pricePerKg: 0 },
        { name: "에리스리톨", ratio: 10, pricePerKg: 5000 },
        { name: "설탕", ratio: 5, pricePerKg: 1500 },
      ],
      "beverage",
    );
    expect(withSugar.sugar.label).toBe("기준 미충족");
  });

  it("원가는 비율만큼 더하고, 단가가 없는 원료는 따로 알려 준다", () => {
    const result = analyze(
      [
        { name: "설탕", ratio: 50, pricePerKg: 1000 },
        { name: "밀가루", ratio: 50, pricePerKg: null },
      ],
      "food",
    );
    expect(result.cost.perKg).toBe(500);
    expect(result.cost.missingPrice).toEqual(["밀가루"]);
  });

  it("기준표에 없고 값도 없는 원료가 있으면 지어내지 않고 판정을 보류한다", () => {
    const result = analyze(
      [
        { name: "정제수", ratio: 95, pricePerKg: 0 },
        { name: "비밀원료", ratio: 5, pricePerKg: 10000 },
      ],
      "food",
    );
    expect(result.sugar.label).toBe("판정 보류");
    expect(result.missing.sugars).toEqual(["비밀원료"]);
    expect(result.rows[1].source).toBe("데이터 없음");
  });

  it("직접 입력한 영양값은 계산에 쓴다", () => {
    const result = analyze(
      [
        { name: "정제수", ratio: 80, pricePerKg: 0 },
        { name: "비밀원료", ratio: 20, pricePerKg: 10000, manual: { sugars: 1, kcal: 100 } },
      ],
      "food",
    );
    expect(result.rows[1].source).toBe("직접 입력");
    expect(result.nutrition.sugars).toBe(0.2);
    expect(result.sugar.label).toBe("무당");
    expect(result.missing.protein).toEqual(["비밀원료"]);
  });

  it("별칭(달걀 → 전란)으로도 원료를 찾는다", () => {
    const result = analyze([{ name: "달걀", ratio: 100, pricePerKg: 3000 }], "food");
    expect(result.rows[0].name).toBe("전란");
    expect(result.rows[0].source).toBe("기준표");
  });

  it("원물은 공식 값을 쓰고 출처를 알려 준다", () => {
    const result = analyze([{ name: "도라지", ratio: 100, pricePerKg: null }], "food");
    expect(result.rows[0].source).toBe("기준표");
    expect(result.rows[0].sourceDetail).toContain("공식");
    expect(result.nutrition.sugars).toBe(1.15); // 농촌진흥청 도라지_뿌리_생것
  });

  it("공식 자료에 빈 값이 있으면 지어내지 않고 데이터 없음으로 남긴다", () => {
    const result = analyze(
      [
        { name: "정제수", ratio: 99, pricePerKg: 0 },
        { name: "녹차분말", ratio: 1, pricePerKg: null },
      ],
      "beverage",
    );
    expect(result.missing.sugars).toEqual(["녹차분말"]);
    expect(result.sugar.label).toBe("판정 보류");
  });
});
