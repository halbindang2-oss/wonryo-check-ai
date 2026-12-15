// 표시사항 점검의 핵심 동작을 확인하는 가벼운 테스트
import { describe, expect, it } from "vitest";
import { analyze } from "@/lib/calc";
import { checkLabeling, matchAllergens } from "@/lib/labeling";

describe("알레르기 대조", () => {
  it("원료 이름으로 알레르기 유발물질을 찾는다", () => {
    expect(matchAllergens("탈지분유")).toEqual(["우유"]);
    expect(matchAllergens("분리대두단백")).toEqual(["대두"]);
    expect(matchAllergens("전란")).toEqual(["알류(가금류)"]);
  });
  it("비슷한 낱말은 잘못 잡지 않는다", () => {
    expect(matchAllergens("코코넛밀크")).toEqual([]);
    expect(matchAllergens("밀크초콜릿향")).not.toContain("밀");
    expect(matchAllergens("메밀가루")).toEqual(["메밀"]);
    expect(matchAllergens("땅콩")).toEqual(["땅콩"]); // "콩"이 들어 있어도 대두가 아니다
  });
  it("콩 품종 이름도 대두로 찾는다", () => {
    expect(matchAllergens("서리태")).toEqual(["대두"]);
  });
  it("2028년 시행 예정 항목도 찾는다", () => {
    expect(matchAllergens("아몬드")).toEqual(["아몬드"]);
  });
});

describe("식품첨가물", () => {
  it("잔탄검은 기준표 원료로 인식하고 당류는 0, 나머지 값은 데이터 없음으로 둔다", () => {
    const result = analyze(
      [
        { name: "정제수", ratio: 99.7, pricePerKg: 0 },
        { name: "잔탄검", ratio: 0.3, pricePerKg: null },
      ],
      "beverage",
    );
    expect(result.rows[1].source).toBe("기준표");
    expect(result.missing.sugars).toEqual([]);
    expect(result.missing.kcal).toEqual(["잔탄검"]);
    expect(result.sugar.label).toBe("무당");
    const labeling = checkLabeling(result, "");
    expect(labeling.checks.some((c) => c.detail.includes("증점제(잔탄검)"))).toBe(true);
  });
});

describe("공식 전체 목록·당 기여·알레르기 오판", () => {
  it("공식 식품명으로 넣은 원물도 계산하고, 원료별 당 기여를 보여 준다", () => {
    const result = analyze(
      [
        { name: "배_신고_생것", ratio: 10, pricePerKg: null },
        { name: "배", ratio: 10, pricePerKg: null },
        { name: "정제수", ratio: 80, pricePerKg: 0 },
      ],
      "beverage",
    );
    expect(result.rows[0].source).toBe("기준표");
    expect(result.rows[0].sugarPer100).toBeCloseTo(9.81);
    expect(result.rows[0].sugarContribution).toBeCloseTo(0.981);
    expect(result.rows[1].sugarPer100).toBeCloseTo(8.3);
    const sum = result.rows.reduce((a, r) => a + (r.sugarContribution ?? 0), 0);
    expect(sum).toBeCloseTo(result.nutrition.sugars, 3);
  });

  it("농축액은 예상값으로 계산하고 출처에 예상값이라고 적는다", () => {
    const result = analyze([{ name: "사과농축액", ratio: 100, pricePerKg: null }], "food");
    expect(result.rows[0].sourceDetail).toMatch(/^예상값/);
    expect(result.nutrition.sugars).toBeGreaterThan(40);
  });

  it("한약재는 논문 기반 당류 예상값으로 계산하고, 다른 영양값은 데이터 없음으로 둔다", () => {
    const result = analyze(
      [
        { name: "정제수", ratio: 95, pricePerKg: null },
        { name: "숙지황", ratio: 3, pricePerKg: null },
        { name: "황기", ratio: 2, pricePerKg: null },
      ],
      "beverage",
    );
    const sjh = result.rows.find((r) => r.name === "숙지황")!;
    expect(sjh.sugarPer100).toBe(6.1);
    expect(sjh.sourceDetail).toMatch(/^예상값/);
    // 숙지황 6.1×3% + 황기 14×2% = 0.183 + 0.28 = 0.463
    expect(result.nutrition.sugars).toBeCloseTo(0.463, 3);
    expect(result.missing.kcal).toContain("숙지황");
    // 오미자는 공식 영양값 + 당류만 논문값
    const omija = analyze([{ name: "오미자", ratio: 100, pricePerKg: null }], "food");
    expect(omija.rows[0].sugarPer100).toBe(6.3);
  });

  it("이름이 비슷한 원물을 알레르기로 잘못 잡지 않는다", () => {
    for (const name of ["둥굴레차_추출", "돼지감자_생것", "귤_온주밀감_생것", "병아리콩_수입산(인도산)_말린것", "호두유", "염소고기_생것", "상추_버터헤드_청쌍추_생것"]) {
      const hits = matchAllergens(name).filter((a) => a !== "호두");
      expect(hits, name).toEqual([]);
    }
  });
});

describe("식품유형", () => {
  const rows = (names: string[]) => names.map((name, i) => ({ name, ratio: i === 0 ? 100 - (names.length - 1) : 1, pricePerKg: null }));

  it("식품유형을 고르면 기준·규격 확인 안내가 나온다", () => {
    const result = analyze(rows(["정제수", "도라지"]), "beverage");
    const checks = checkLabeling(result, "", "액상차").checks;
    expect(checks.some((c) => c.level === "확인 필요" && c.title.includes('"액상차"'))).toBe(true);
    expect(checks.some((c) => c.title.includes("식육 원료"))).toBe(false);
  });

  it("식육추출가공품인데 식육 원료가 없으면 확인 필요", () => {
    const result = analyze(rows(["정제수", "도라지"]), "beverage");
    expect(checkLabeling(result, "", "식육추출가공품").checks.some((c) => c.title === "식육 원료가 보이지 않아요")).toBe(true);
    const meat = analyze(rows(["정제수", "흑염소 추출물", "사골"]), "beverage");
    expect(checkLabeling(meat, "", "식육추출가공품").checks.some((c) => c.title === "식육 원료가 보이지 않아요")).toBe(false);
    // 녹용(사슴)도 식육 원료로 본다.
    const antler = analyze(rows(["정제수", "녹용"]), "beverage");
    expect(checkLabeling(antler, "", "식육추출가공품").checks.some((c) => c.title === "식육 원료가 보이지 않아요")).toBe(false);
  });

  it("액상차에 식육 원료가 들어가면 확인 필요", () => {
    const result = analyze(rows(["정제수", "돼지고기_등심_생것"]), "beverage");
    expect(checkLabeling(result, "", "액상차").checks.some((c) => c.title.includes("액상차에 식육 원료"))).toBe(true);
  });

  it("식품유형을 고르지 않으면 유형 안내가 없다", () => {
    const result = analyze(rows(["정제수", "도라지"]), "beverage");
    expect(checkLabeling(result, "").checks.some((c) => c.title.includes("식품유형"))).toBe(false);
  });
});

describe("건강식품 안내", () => {
  const healthFood = analyze([{ name: "홍삼", ratio: 100, pricePerKg: null }], "health");
  it("건강식품을 고르면 건강기능식품 오인 주의 안내가 나온다", () => {
    const result = checkLabeling(healthFood, "");
    expect(result.checks.some((c) => c.title.includes("건강기능식품으로 오해"))).toBe(true);
  });
  it("기능성으로 보일 수 있는 문구는 확인 필요로 표시한다", () => {
    const result = checkLabeling(healthFood, "면역력 강화");
    expect(result.checks.some((c) => c.level === "확인 필요" && c.title.includes("기능성"))).toBe(true);
  });
});

describe("표시사항 점검", () => {
  const sugarFreeDrink = analyze(
    [
      { name: "정제수", ratio: 85, pricePerKg: 0 },
      { name: "에리스리톨", ratio: 10, pricePerKg: 6000 },
      { name: "탈지분유", ratio: 0.5, pricePerKg: 9000 },
      { name: "분리대두단백", ratio: 4.5, pricePerKg: 15000 },
    ],
    "beverage",
  );

  it("원재료명을 많이 사용한 순서로 정렬한다", () => {
    const result = checkLabeling(sugarFreeDrink, "");
    expect(result.order.map((o) => o.name)).toEqual(["정제수", "에리스리톨", "분리대두단백", "탈지분유"]);
  });

  it("감미료를 넣은 무당 제품에는 감미료·열량 표시 안내가 나온다", () => {
    const result = checkLabeling(sugarFreeDrink, "제로슈거");
    expect(result.checks.some((c) => c.title.includes("감미료 함유"))).toBe(true);
    expect(result.allergens.map((a) => a.name)).toEqual(["우유", "대두"]);
  });

  it("무당·저당 기준은 표시사항 경고로 띄우지 않는다 (당류 판정에서 보여 줌)", () => {
    const sweet = analyze(
      [
        { name: "정제수", ratio: 95, pricePerKg: 0 },
        { name: "설탕", ratio: 5, pricePerKg: 1500 },
      ],
      "beverage",
    );
    const result = checkLabeling(sweet, "무당 저당 음료");
    expect(result.checks.some((c) => c.level === "경고" && /무당|저당/.test(c.title))).toBe(false);
  });

  it("무가당 표시에 감미료가 들어가면 경고한다", () => {
    const result = checkLabeling(sugarFreeDrink, "무가당");
    expect(result.checks.some((c) => c.level === "경고" && c.title.includes("무가당"))).toBe(true);
  });

  it("질병 관련 표현을 경고하고 근거 법령을 붙인다", () => {
    const result = checkLabeling(sugarFreeDrink, "당뇨 개선에 좋은 음료");
    const warning = result.checks.find((c) => c.title.includes("질병"));
    expect(warning?.level).toBe("경고");
    expect(warning?.basis).toContain("제8조");
  });

  it("금지 원료·첨가물 한도는 항상 확인 필요로 남긴다", () => {
    const result = checkLabeling(sugarFreeDrink, "");
    expect(result.checks.some((c) => c.level === "확인 필요" && c.title.includes("첨가물"))).toBe(true);
  });
});
