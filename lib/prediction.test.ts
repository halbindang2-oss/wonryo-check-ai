// AI 응답 검사(규칙 지키기)의 핵심 동작을 확인하는 가벼운 테스트. 실제 AI는 부르지 않는다.
import { describe, expect, it } from "vitest";
import { analyze } from "@/lib/calc";
import { buildUserPrompt, normalizePrediction } from "@/lib/prediction";

const analysis = analyze(
  [
    { name: "정제수", ratio: 90, pricePerKg: 0 },
    { name: "에리스리톨", ratio: 10, pricePerKg: 6000 },
  ],
  "beverage",
);

const base = {
  formulation: "맑은 액상",
  taste: "깔끔한 단맛",
  confidence: "중",
  confidenceReason: "단순한 배합",
  basis: [{ ingredient: "에리스리톨", ratio: 10, reason: "단맛" }],
  problems: [
    { title: "청량감", severity: "낮음", detail: "에리스리톨 특유의 시원한 느낌" },
    { title: "결정화", severity: "높음", detail: "저온에서 결정이 생길 수 있음" },
    { title: "단맛 부족", severity: "중간", detail: "설탕보다 단맛이 약함" },
    { title: "뒷맛", severity: "낮음", detail: "약한 뒷맛" },
  ],
  sweetenerEffects: ["단맛이 설탕의 약 70% 수준"],
  needsCheck: [],
};

describe("AI 응답 검사", () => {
  it("문제점은 심각한 순서로 최대 3개만 남긴다", () => {
    const result = normalizePrediction(base, analysis);
    expect(result?.prediction.problems.map((p) => p.severity)).toEqual(["높음", "중간", "낮음"]);
  });

  it("입력에 없는 원료를 근거로 들면 빼고 알린다", () => {
    const result = normalizePrediction(
      { ...base, basis: [...base.basis, { ingredient: "설탕", ratio: 5, reason: "단맛" }] },
      analysis,
    );
    expect(result?.prediction.basis.map((b) => b.ingredient)).toEqual(["에리스리톨"]);
    expect(result?.notices.length).toBeGreaterThan(0);
  });

  it("감미료를 썼는데 변화 설명이 없으면 알린다", () => {
    const result = normalizePrediction({ ...base, sweetenerEffects: [] }, analysis);
    expect(result?.notices.some((n) => n.includes("감미료"))).toBe(true);
  });

  it("근거 없는 수치(점도 등)가 있으면 알린다", () => {
    const result = normalizePrediction({ ...base, formulation: "점도 약 150 cP의 액상" }, analysis);
    expect(result?.notices.some((n) => n.includes("수치"))).toBe(true);
  });

  it("형식이 틀리면 null을 돌려준다", () => {
    expect(normalizePrediction({ ...base, confidence: "매우 높음" }, analysis)).toBeNull();
    expect(normalizePrediction("텍스트", analysis)).toBeNull();
  });

  it("AI에게 보내는 글에 계산값을 다시 계산하지 말라는 말과 배합이 들어간다", () => {
    const prompt = buildUserPrompt("테스트", analysis);
    expect(prompt).toContain("다시 계산하지 말 것");
    expect(prompt).toContain("에리스리톨: 10%");
  });
});
