// 연구일지 엑셀: 배합마다 새 탭이 붙고, 원료별 단가·금액과 결과가 모두 들어가며, 엑셀이 열려 있어도 탭이 빠지지 않는지 확인한다.
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import type { AnalyzeRequest } from "@/app/check/actions";
import { analyze } from "@/lib/calc";
import { checkLabeling } from "@/lib/labeling";
import { buildSummaryCells, CSV_HEADER } from "@/lib/research-log";
import { buildSheetLines, sheetTitle } from "@/lib/research-sheet";
import { appendSheets, LIST_SHEET, LOG_WORKBOOK_FILE, saveToWorkbook } from "@/lib/research-workbook";

const store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
};

function makeResponse(productName: string) {
  const request: AnalyzeRequest = {
    productName,
    productType: "beverage",
    foodCategory: "액상차",
    claims: "",
    rows: [
      { name: "정제수", ratio: 99, pricePerKg: 0 },
      { name: "에리스리톨", ratio: 0.9, pricePerKg: 5000 },
      { name: "잔탄검", ratio: 0.1, pricePerKg: null },
    ],
  };
  const result = analyze(request.rows, "beverage");
  return { ok: true as const, productName, claims: "", result, labeling: checkLabeling(result, "", "액상차"), request };
}

const extras = { weights: { 정제수: 990, 에리스리톨: 9, 잔탄검: 1 }, unitWeight: 100, lossRate: 10, lossSource: "직접 입력" as const };

function entry(name: string, date: Date) {
  const response = makeResponse(name);
  return {
    title: sheetTitle(name, date),
    summary: buildSummaryCells(response, extras, "a.pdf", date),
    lines: buildSheetLines(response, extras, date),
  };
}

const flat = (ws: ExcelJS.Worksheet) => {
  const out: string[] = [];
  ws.eachRow((row) => out.push((row.values as unknown[]).slice(1).map((v) => (v == null ? "" : String(v))).join("|")));
  return out;
};

describe("연구일지 엑셀 탭", () => {
  beforeEach(() => store.clear());

  it("탭 이름은 엑셀 규칙에 맞게 31자 이하, 금지 글자 없이", () => {
    const t = sheetTitle("무당/도라지:청 [시제품] 아주아주아주 긴 이름입니다", new Date(2026, 11, 18, 15, 30));
    expect(t.startsWith("1218_1530_")).toBe(true);
    expect(t.length).toBeLessThanOrEqual(31);
    expect(t).not.toMatch(/[[\]:*?/\\]/);
  });

  it("배합마다 새 탭이 붙고, 목록 탭에 한 줄씩 쌓인다", async () => {
    const d = new Date(2026, 11, 18, 15, 30);
    const first = await appendSheets(null, [entry("도라지청", d)], CSV_HEADER);
    // 같은 시각·같은 이름이어도 덮어쓰지 않고 (2)를 붙인다.
    const second = await appendSheets(first.buffer, [entry("도라지청", d)], CSV_HEADER);
    expect(second.names).toEqual(["1218_1530_도라지청(2)"]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(second.buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([LIST_SHEET, "1218_1530_도라지청", "1218_1530_도라지청(2)"]);
    expect(wb.getWorksheet(LIST_SHEET)!.rowCount).toBe(3);
  });

  it("탭에 원료별 중량·비율·kg당 단가·원료 금액과 결과가 모두 들어간다", async () => {
    const { buffer } = await appendSheets(null, [entry("쌍화차", new Date(2026, 11, 18, 9, 5))], CSV_HEADER);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const text = flat(wb.getWorksheet("1218_0905_쌍화차")!);
    // 원료: 이름|중량|비율|단가|금액
    expect(text.some((l) => l.startsWith("에리스리톨|9|0.9|5000|45|"))).toBe(true);
    // 단가 없는 원료는 0이 아니라 "단가 없음"
    expect(text.some((l) => l.startsWith("잔탄검|1|0.1|단가 없음|단가 없음|"))).toBe(true);
    // 합계: 단가 빠진 원료가 있으면 "최소"
    expect(text.some((l) => l.startsWith("합계|1000|100||최소 45|"))).toBe(true);
    expect(text.some((l) => l.startsWith("당류 판정|"))).toBe(true);
    expect(text.some((l) => l === "로스 중량(g)|100")).toBe(true);
    expect(text.some((l) => l === "완성량(g)|900")).toBe(true);
    expect(text.some((l) => l.startsWith("생산 개수|약 9개"))).toBe(true);
    expect(text.some((l) => l.startsWith("열량|"))).toBe(true);
  });

  it("엑셀에 파일이 열려 있어 못 쓰면 탭을 기억했다가 다음에 함께 붙인다", async () => {
    let saved: ArrayBuffer | null = null;
    let locked = true;
    const dir = {
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        expect(name).toBe(LOG_WORKBOOK_FILE);
        if (!saved && !opts?.create) throw new DOMException("없음", "NotFoundError");
        return {
          async getFile() {
            return { arrayBuffer: async () => saved! };
          },
          async createWritable() {
            let data: Blob | null = null;
            return {
              async write(v: Blob) {
                data = v;
              },
              async close() {
                if (locked) throw new DOMException("in use", "NoModificationAllowedError");
                saved = await data!.arrayBuffer();
              },
            };
          },
        };
      },
    } as unknown as FileSystemDirectoryHandle;
    const explain = () => "엑셀에 열려 있어요";

    const a = await saveToWorkbook(dir, entry("A제품", new Date(2026, 11, 18, 10, 0)), CSV_HEADER, explain);
    expect(a.error).toBe("엑셀에 열려 있어요");
    expect(a.pending).toBe(1);

    locked = false;
    const b = await saveToWorkbook(dir, entry("B제품", new Date(2026, 11, 18, 11, 0)), CSV_HEADER, explain);
    expect(b.error).toBeNull();
    expect(b.names).toEqual(["1218_1000_A제품", "1218_1100_B제품"]);
    expect(store.size).toBe(0);
  });
});
