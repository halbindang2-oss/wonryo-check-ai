// 연구일지 엑셀 파일(연구일지_배합기록.xlsx): "배합"을 누를 때마다 새 탭을 하나 붙인다. (2026-12-18 사용자 요청)
// 첫 탭 "목록"에는 한 줄 요약을 쌓고(줄을 누르면 그 배합 탭으로 이동), 배합마다 탭 하나에 원료·단가·결과를 모두 적는다.
// 기존 PDF·메모·CSV 저장은 그대로 두고, 이 파일은 따로 쓴다.
// 엑셀에 파일이 열려 있어 못 쓰면 이번 탭 내용을 이 브라우저에 기억했다가 다음 "배합" 때 함께 붙인다.
// 엑셀 도구(exceljs)는 크기가 커서 "배합"을 누를 때만 불러온다.
import type { SheetCell, SheetLine } from "@/lib/research-sheet";

export const LOG_WORKBOOK_FILE = "연구일지_배합기록.xlsx";
export const LIST_SHEET = "목록";

export type WorkbookEntry = { title: string; summary: SheetCell[]; lines: SheetLine[] };

const PENDING_KEY = "wonryo:pendingSheets";

function readPending(): WorkbookEntry[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(PENDING_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((e) => e && typeof e.title === "string" && Array.isArray(e.lines)) : [];
  } catch {
    return [];
  }
}

function writePending(entries: WorkbookEntry[]) {
  try {
    if (entries.length > 0) window.localStorage.setItem(PENDING_KEY, JSON.stringify(entries));
    else window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // 기억하지 못해도 화면 안내로 알린다.
  }
}

// 색: 앱 디자인(크림·테라코타)과 맞춘다.
const FILL_SECTION = "FFFAEEDA";
const FILL_HEADER = "FFFAECE7";
const FILL_TOTAL = "FFF5F5F4";
const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });

/** 같은 이름 탭이 있으면 (2), (3)… 을 붙인다. */
function uniqueName(taken: (name: string) => boolean, title: string) {
  if (!taken(title)) return title;
  for (let i = 2; ; i++) {
    const tail = `(${i})`;
    const name = title.slice(0, 31 - tail.length) + tail;
    if (!taken(name)) return name;
  }
}

/**
 * 기존 엑셀 내용(없으면 null)에 탭들을 붙여 새 엑셀 내용을 만든다. 실제 파일 쓰기와 떼어 놓아 검사하기 쉽게 한다.
 * 돌려주는 names는 실제로 붙은 탭 이름(같은 이름이 있으면 바뀜)이다.
 */
export async function appendSheets(old: ArrayBuffer | null, entries: WorkbookEntry[], header: string[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  if (old && old.byteLength > 0) await wb.xlsx.load(old);
  wb.creator = "씨씨피헬스 연구일지";

  let list = wb.getWorksheet(LIST_SHEET);
  if (!list) {
    list = wb.addWorksheet(LIST_SHEET, { views: [{ state: "frozen", ySplit: 1 }] });
    const head = list.addRow([...header, "배합 탭"]);
    head.font = { bold: true };
    head.eachCell((c) => (c.fill = solid(FILL_HEADER)));
    list.columns.forEach((col, i) => (col.width = [11, 7, 14, 20, 12, 40][i] ?? 14));
  }

  const names: string[] = [];
  for (const entry of entries) {
    const name = uniqueName((n) => Boolean(wb.getWorksheet(n)), entry.title);
    names.push(name);

    // 목록 탭에 요약 한 줄 + 그 배합 탭으로 가는 링크
    const row = list.addRow([...entry.summary, null]);
    const link = row.getCell(entry.summary.length + 1);
    link.value = { text: name, hyperlink: `#'${name.replace(/'/g, "''")}'!A1` };
    link.font = { color: { argb: "FF993C1D" }, underline: true };

    // 배합 탭
    const ws = wb.addWorksheet(name);
    for (const line of entry.lines) {
      const r = ws.addRow(line.cells);
      if (line.kind === "title") r.font = { bold: true, size: 14, color: { argb: "FF712B13" } };
      if (line.kind === "section") {
        r.font = { bold: true, color: { argb: "FF633806" } };
        for (let i = 1; i <= 8; i++) r.getCell(i).fill = solid(FILL_SECTION);
      }
      if (line.kind === "header") {
        r.font = { bold: true };
        r.eachCell((c) => (c.fill = solid(FILL_HEADER)));
      }
      if (line.kind === "total") {
        r.font = { bold: true };
        for (let i = 1; i <= 8; i++) r.getCell(i).fill = solid(FILL_TOTAL);
      }
      r.eachCell((c) => {
        if (typeof c.value === "number") c.numFmt = "#,##0.###";
        c.alignment = { vertical: "top", wrapText: typeof c.value === "string" && c.value.length > 30 };
      });
    }
    ws.columns.forEach((col, i) => (col.width = [22, 14, 12, 14, 14, 16, 20, 40][i] ?? 14));
  }

  const buffer = await wb.xlsx.writeBuffer();
  return { buffer: buffer as ArrayBuffer, names };
}

type Dir = Pick<FileSystemDirectoryHandle, "getFileHandle">;

async function readBytes(dir: Dir, name: string): Promise<ArrayBuffer | null> {
  try {
    return await (await (await dir.getFileHandle(name)).getFile()).arrayBuffer();
  } catch {
    return null;
  }
}

/**
 * 연구일지 폴더의 엑셀 파일에 이번 배합 탭(과 전에 못 붙인 탭)을 붙인다.
 * explain은 실패 이유를 쉬운 말로 바꾸는 함수다. (research-folder.ts의 explainWriteError)
 */
export async function saveToWorkbook(
  dir: Dir,
  entry: WorkbookEntry,
  header: string[],
  explain: (e: unknown) => string,
): Promise<{ error: string | null; pending: number; names: string[] }> {
  const entries = [...readPending(), entry];
  try {
    const old = await readBytes(dir, LOG_WORKBOOK_FILE);
    const { buffer, names } = await appendSheets(old, entries, header);
    const file = await dir.getFileHandle(LOG_WORKBOOK_FILE, { create: true });
    const writable = await file.createWritable();
    await writable.write(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    await writable.close();
    writePending([]);
    return { error: null, pending: 0, names };
  } catch (e) {
    writePending(entries);
    return { error: explain(e), pending: entries.length, names: [] };
  }
}
