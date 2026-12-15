// 연구일지 PDF 만들기 점검
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { analyze } from "@/lib/calc";
import { checkLabeling } from "@/lib/labeling";
import { buildLogPdf } from "@/lib/research-pdf";

const fonts = {
  regular: readFileSync(join(process.cwd(), "public/fonts/NanumGothic-Regular.ttf")),
};

function makeResponse() {
  const rows = [
    { name: "정제수", ratio: 97.7, pricePerKg: 0 },
    { name: "잔탄검", ratio: 0.3, pricePerKg: 15000 },
    { name: "사과농축액", ratio: 2, pricePerKg: null },
  ];
  const result = analyze(rows, "beverage");
  return {
    ok: true as const,
    productName: "무당 도라지청",
    claims: "무당, 당뇨 개선",
    result,
    labeling: checkLabeling(result, "무당, 당뇨 개선", "액상차"),
    request: { productName: "무당 도라지청", productType: "beverage" as const, claims: "무당", rows, foodCategory: "액상차" as const, foodProduct: "도라지청" },
  };
}

describe("연구일지 PDF", () => {
  it("한글 글꼴로 PDF를 만들고, 글꼴은 쓴 글자만 넣어 작게 만든다", async () => {
    const bytes = await buildLogPdf(
      makeResponse(),
      {
        weights: { 정제수: 977, 잔탄검: 3, 사과농축액: 20 },
        unitWeight: 250,
        lossRate: 25,
        yieldWeight: 750,
        memo: "1차 시제품 ✕ 단맛 보강 필요 🙂",
        prediction: {
          confidence: "중",
          confidenceReason: "참고값 원료가 섞여 있어요",
          basis: [{ ingredient: "잔탄검", ratio: 0.3, reason: "점도를 높이는 증점제" }],
          formulation: "잔탄검 0.3%로 약간 걸쭉한 시럽 질감이 예상돼요.",
          taste: "사과 향이 은은하고 단맛은 약해요.",
          problems: [{ severity: "중간", title: "침전", detail: "잔탄검이 덜 풀리면 덩어리가 생길 수 있어요." }],
          sweetenerEffects: [],
          needsCheck: ["사과농축액 실제 Brix"],
        },
      },
      fonts,
      new Date(2026, 11, 15, 9, 5),
    );
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    // 글꼴(약 2MB)을 통째로 넣지 않았는지
    expect(bytes.length).toBeLessThan(600_000);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(doc.getTitle()).toContain("무당 도라지청");
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, bytes);
  });
});
