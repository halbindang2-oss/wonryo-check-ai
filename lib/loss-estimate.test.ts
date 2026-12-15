// 예상 로스율 규칙표 점검
import { describe, expect, it } from "vitest";
import { classifyLoss, defaultProcess, estimateLoss } from "@/lib/loss-estimate";

const kind = (name: string) => classifyLoss(name)?.id ?? null;

describe("원료 손실 분류", () => {
  it("원료 이름으로 특성을 나눈다", () => {
    expect(kind("정제수")).toBe("water");
    expect(kind("사과농축액")).toBe("soluble");
    expect(kind("홍삼농축액")).toBe("soluble");
    expect(kind("도라지분말")).toBe("soluble");
    expect(kind("매실청")).toBe("soluble");
    expect(kind("잔탄검")).toBe("soluble");
    expect(kind("사골")).toBe("bone");
    expect(kind("흑염소")).toBe("meat");
    expect(kind("숙지황")).toBe("dried");
    expect(kind("황기")).toBe("dried");
    expect(kind("건대추")).toBe("dried");
    expect(kind("말린 도라지")).toBe("dried");
    expect(kind("도라지")).toBe("fresh");
    expect(kind("배")).toBe("fresh");
    expect(kind("배_생것")).toBe("fresh");
    // "생"이 붙은 한약재 이름은 생 원물
    expect(kind("생지황")).toBe("fresh");
  });

  it("한 글자 원물이나 비슷한 이름을 잘못 잡지 않는다", () => {
    expect(kind("감초")).toBe("dried"); // "감"으로 잡히지 않음
    expect(kind("에리스리톨")).toBe("soluble");
    expect(kind("알수없는원료")).toBeNull();
  });
});

describe("예상 로스율", () => {
  it("말린 한약재는 물을 머금은 찌꺼기 + 증발 + 용기 잔량으로 계산한다", () => {
    // 물 900g + 황기 100g, 밀폐 추출기(증발 5%)
    const e = estimateLoss(
      [
        { name: "정제수", weight: 900 },
        { name: "황기", weight: 100 },
      ],
      { heat: "closed", keepSolids: false },
    )!;
    // 찌꺼기 300 + 증발 45 + 용기 20 = 365 → 36.5%
    expect(e.residue).toBe(300);
    expect(e.evaporation).toBe(45);
    expect(e.rate).toBe(36.5);
    expect(e.partial).toBe(false);
  });

  it("건더기를 남기면 찌꺼기 손실을 빼지 않지만, 뼈는 늘 건져 낸다", () => {
    const keep = estimateLoss(
      [
        { name: "정제수", weight: 800 },
        { name: "사골", weight: 100 },
        { name: "생강", weight: 100 },
      ],
      { heat: "none", keepSolids: true },
    )!;
    // 사골 85 + 용기 20 = 105 → 10.5%
    expect(keep.rate).toBe(10.5);
  });

  it("분류 못 한 원료가 있으면 '최소'로 표시하도록 알린다", () => {
    const e = estimateLoss(
      [
        { name: "정제수", weight: 990 },
        { name: "알수없는원료", weight: 10 },
      ],
      { heat: "none", keepSolids: false },
    )!;
    expect(e.partial).toBe(true);
    expect(e.unknown).toEqual(["알수없는원료"]);
  });

  it("중량이 없으면 계산하지 않는다", () => {
    expect(estimateLoss([{ name: "정제수", weight: 0 }], { heat: "none", keepSolids: false })).toBeNull();
  });

  it("식품유형·제품으로 기본 공정을 정한다", () => {
    expect(defaultProcess("액상차", "유자청")).toEqual({ heat: "none", keepSolids: true });
    expect(defaultProcess("식육추출가공품", "사골곰탕")).toEqual({ heat: "open", keepSolids: false });
    expect(defaultProcess("액상차", "도라지차")).toEqual({ heat: "closed", keepSolids: false });
    // 제품 버튼을 안 골라도 제품 이름이 "○○청"이면 청
    expect(defaultProcess("액상차", "", "무당 도라지청")).toEqual({ heat: "none", keepSolids: true });
    expect(defaultProcess("액상차", "", "청량 도라지차")).toEqual({ heat: "closed", keepSolids: false });
  });

  it("도라지청(건더기째)은 도라지가 많아도 찌꺼기 손실이 없다", () => {
    const e = estimateLoss(
      [
        { name: "정제수", weight: 300 },
        { name: "도라지", weight: 700 },
      ],
      defaultProcess("액상차", "도라지청"),
    )!;
    expect(e.residue).toBe(0);
    expect(e.rate).toBe(2);
  });
});
