// 연구일지 내용 만들기 점검
import { describe, expect, it } from "vitest";
import { analyze } from "@/lib/calc";
import { checkLabeling } from "@/lib/labeling";
import { buildCsvRow, buildLogMarkdown, CSV_HEADER, safeFileName } from "@/lib/research-log";

function makeResponse() {
  const rows = [
    { name: "정제수", ratio: 97.7, pricePerKg: 0 },
    { name: "잔탄검", ratio: 0.3, pricePerKg: 15000 },
    { name: "사과농축액", ratio: 2, pricePerKg: null },
  ];
  const result = analyze(rows, "health");
  return {
    ok: true as const,
    productName: "무당 사과, 음료 \"1차\"",
    claims: "무당",
    result,
    labeling: checkLabeling(result, "무당"),
    request: { productName: "무당 사과", productType: "health" as const, claims: "무당", rows },
  };
}

describe("연구일지", () => {
  it("상세 기록에 중량·당 기여·원가(최소)·예측 없음이 들어간다", () => {
    const text = buildLogMarkdown(
      makeResponse(),
      { weights: { 정제수: 977, 잔탄검: 3, 사과농축액: 20 }, unitWeight: 250, prediction: null, memo: "1차 시제품" },
      new Date(2026, 11, 15, 9, 5),
    );
    expect(text).toContain("기록 일시: 2026-12-15 09:05");
    expect(text).toContain("| 사과농축액 | 20 | 2 |");
    expect(text).toContain("전체 중량: 1000 g");
    expect(text).toContain("1kg당 최소 45원");
    expect(text).toContain("1개당 최소 11원 (1개 250g)");
    expect(text).toContain("메모: 1차 시제품");
    expect(text).toContain("AI 예측이 아직 없었어요");
  });

  it("목록 CSV 한 줄은 머리줄과 칸 수가 같고, 쉼표·따옴표를 감싼다", () => {
    const row = buildCsvRow(makeResponse(), { weights: { 정제수: 977, 잔탄검: 3, 사과농축액: 20 } }, "a.md", new Date(2026, 11, 15));
    expect(row).toContain('"무당 사과, 음료 ""1차"""');
    // 따옴표 안 쉼표를 빼고 세면 칸 수가 맞아야 한다.
    const cells = row.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.filter((c) => c !== "");
    expect(cells.length).toBe(CSV_HEADER.length);
  });

  it("로스율을 넣으면 완성품 원가 = 투입 원가 ÷ (1 − 로스율)로 적는다", () => {
    const text = buildLogMarkdown(
      makeResponse(),
      { weights: { 정제수: 977, 잔탄검: 3, 사과농축액: 20 }, unitWeight: 250, lossRate: 25, yieldWeight: 750 },
      new Date(2026, 11, 15),
    );
    // 투입 1kg당 최소 45원 → 로스 25% 반영 60원, 1개(250g) 15원
    expect(text).toContain("로스율: 25% (완성량 750g)");
    expect(text).toContain("최소 60원 (로스 반영, 투입 기준 45원)");
    expect(text).toContain("1개당 최소 15원 (1개 250g)");
    // 완성량 750g ÷ 1개 250g = 3개
    expect(text).toContain("생산 개수: 약 3개 (완성량 750g ÷ 1개 250g)");
  });

  it("단가가 없어도 로스율로 생산 개수를 적는다", () => {
    const res = makeResponse();
    res.result.cost.missingPrice = res.result.rows.map((r) => r.name);
    const text = buildLogMarkdown(res, { weights: { 정제수: 977, 잔탄검: 3, 사과농축액: 20 }, unitWeight: 300, lossRate: 26, lossSource: "예상" }, new Date(2026, 11, 15));
    // 1000g × (1 − 0.26) = 740g ÷ 300g = 2.47 → 2개
    expect(text).toContain("생산 개수: 약 2개 (완성량 740g ÷ 1개 300g)");
  });

  it("로스율이 규칙표 예상값이면 '예상'이라고 적는다", () => {
    const text = buildLogMarkdown(
      makeResponse(),
      { weights: { 정제수: 977, 잔탄검: 3, 사과농축액: 20 }, lossRate: 12.5, lossSource: "예상", lossPartial: true },
      new Date(2026, 11, 15),
    );
    expect(text).toContain("로스율: 최소 12.5% (예상, 원료 규칙표)");
  });

  it("파일 이름에 쓸 수 없는 글자를 바꾼다", () => {
    expect(safeFileName('a/b:c*?"d')).toBe("a_b_c_d");
    expect(safeFileName("   ")).toBe("이름없음");
  });
});
