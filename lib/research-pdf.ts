// 연구일지 PDF: "배합"을 누르면 연구일지 폴더에 저장할 PDF 한 부를 만든다. (2026-12-15 사용자 요청)
// 한글 글꼴은 나눔고딕 보통체(OFL, public/fonts)를 쓰고, PDF에는 실제로 쓴 글자만 넣어(subset) 파일을 작게 한다.
// 내용은 마크다운 연구일지(lib/research-log.ts)와 같은 항목을 표 모양으로 정리한 것이다.
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import type { AnalyzeResponse } from "@/app/check/actions";
import { PRODUCT_TYPE_LABELS } from "@/lib/product-type";
import { costText, stamp, type LogExtras } from "@/lib/research-log";

type OkResponse = Extract<AnalyzeResponse, { ok: true }>;

// 굵은 글씨는 보통 글꼴을 살짝 겹쳐 그려 만든다. (나눔고딕 Bold를 글자만 골라 넣으면 일부 글자가 빠지는 문제가 있어서)
export type PdfFonts = { regular: ArrayBuffer | Uint8Array };

// A4 (단위: pt)
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 44;
const CONTENT_W = PAGE_W - MARGIN * 2;

const COLOR = {
  text: rgb(0.1, 0.1, 0.12),
  muted: rgb(0.42, 0.42, 0.46),
  line: rgb(0.82, 0.83, 0.85),
  headBg: rgb(0.93, 0.97, 0.95),
  green: rgb(0.02, 0.4, 0.28),
  red: rgb(0.73, 0.11, 0.11),
  blue: rgb(0.12, 0.25, 0.69),
};

const r = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

type Cell = { text: string; color?: RGB; bold?: boolean };
type CellInput = string | Cell;
const cell = (c: CellInput): Cell => (typeof c === "string" ? { text: c } : c);

/** 글자를 페이지에 쓰고, 넘치면 다음 장으로 넘기는 도우미 */
class Writer {
  pages: PDFPage[] = [];
  page!: PDFPage;
  y = 0;
  private chars: Set<number>;

  constructor(
    private doc: PDFDocument,
    private regular: PDFFont,
  ) {
    this.chars = new Set(regular.getCharacterSet());
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.pages.push(this.page);
    this.y = PAGE_H - MARGIN;
  }

  /** 남은 높이가 모자라면 다음 장으로 */
  ensure(height: number) {
    if (this.y - height < MARGIN + 16) this.newPage();
  }

  /** 글꼴에 없는 글자(이모지 등)는 비슷한 글자로 바꾸거나 뺀다. */
  clean(text: string) {
    let out = "";
    for (const ch of text.replace(/\r/g, "")) {
      const code = ch.codePointAt(0)!;
      if (ch === "\n" || this.chars.has(code)) out += ch;
      else if (ch === "✕" || ch === "×") out += "x";
      else if (ch === "−" || ch === "–" || ch === "—") out += "-";
      else if (/\s/.test(ch)) out += " ";
    }
    return out;
  }

  font() {
    return this.regular;
  }

  /** 글자 그리기. bold면 0.3pt 옆에 한 번 더 그려 굵게 보이게 한다. */
  draw(page: PDFPage, text: string, o: { x: number; y: number; size: number; color: RGB; bold?: boolean }) {
    page.drawText(text, { x: o.x, y: o.y, size: o.size, font: this.regular, color: o.color });
    if (o.bold) page.drawText(text, { x: o.x + o.size * 0.035, y: o.y, size: o.size, font: this.regular, color: o.color });
  }

  /** 주어진 폭에 맞게 줄을 나눈다. 띄어쓰기에서 먼저 끊고, 긴 낱말은 글자 단위로 끊는다. */
  wrap(text: string, size: number, width: number, bold?: boolean): string[] {
    const font = this.font();
    const extra = bold ? size * 0.035 : 0;
    const lines: string[] = [];
    for (const para of this.clean(text).split("\n")) {
      let line = "";
      for (const token of para.split(/(\s+)/)) {
        if (!token) continue;
        const next = line + token;
        if (font.widthOfTextAtSize(next, size) + extra <= width) {
          line = next;
          continue;
        }
        if (line.trim()) lines.push(line.trimEnd());
        line = /^\s+$/.test(token) ? "" : "";
        if (/^\s+$/.test(token)) continue;
        // 토큰 자체가 너무 길면 글자 단위로 끊는다.
        for (const ch of token) {
          if (font.widthOfTextAtSize(line + ch, size) + extra > width && line) {
            lines.push(line);
            line = "";
          }
          line += ch;
        }
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  /** 문단 하나 */
  text(text: string, opts: { size?: number; bold?: boolean; color?: RGB; indent?: number; gap?: number } = {}) {
    const size = opts.size ?? 10;
    const indent = opts.indent ?? 0;
    const lineH = size * 1.45;
    for (const line of this.wrap(text, size, CONTENT_W - indent, opts.bold)) {
      this.ensure(lineH);
      this.draw(this.page, line, {
        x: MARGIN + indent,
        y: this.y - size,
        size,
        bold: opts.bold,
        color: opts.color ?? COLOR.text,
      });
      this.y -= lineH;
    }
    this.y -= opts.gap ?? 2;
  }

  /** 소제목 (밑줄 포함) */
  heading(text: string) {
    this.y -= 8;
    this.ensure(40);
    this.text(text, { size: 13, bold: true, color: COLOR.green, gap: 0 });
    this.page.drawLine({
      start: { x: MARGIN, y: this.y - 1 },
      end: { x: MARGIN + CONTENT_W, y: this.y - 1 },
      thickness: 0.8,
      color: COLOR.green,
    });
    this.y -= 8;
  }

  /** 표. widths는 비율(합 1), header가 있으면 머리줄을 칠하고 다음 장에서도 다시 그린다. */
  table(widths: number[], rows: CellInput[][], opts: { header?: string[]; size?: number; align?: ("left" | "right")[] } = {}) {
    const size = opts.size ?? 9;
    const pad = 4;
    const lineH = size * 1.4;
    const colW = widths.map((w) => w * CONTENT_W);

    const measure = (cells: Cell[]) =>
      cells.map((c, i) => this.wrap(c.text || "-", size, colW[i] - pad * 2, c.bold));

    const drawRow = (cells: Cell[], wrapped: string[][], fill?: RGB) => {
      const h = Math.max(...wrapped.map((l) => l.length)) * lineH + pad * 2;
      const top = this.y;
      let x = MARGIN;
      cells.forEach((c, i) => {
        if (fill) this.page.drawRectangle({ x, y: top - h, width: colW[i], height: h, color: fill });
        this.page.drawRectangle({ x, y: top - h, width: colW[i], height: h, borderColor: COLOR.line, borderWidth: 0.6 });
        wrapped[i].forEach((line, li) => {
          const tw = this.regular.widthOfTextAtSize(line, size);
          const right = opts.align?.[i] === "right";
          this.draw(this.page, line, {
            x: right ? x + colW[i] - pad - tw : x + pad,
            y: top - pad - size - li * lineH + 1,
            size,
            bold: c.bold,
            color: c.color ?? COLOR.text,
          });
        });
        x += colW[i];
      });
      this.y -= h;
    };

    const header = opts.header?.map((t) => ({ text: t, bold: true }));
    const headerWrapped = header ? measure(header) : null;
    const headerH = headerWrapped ? Math.max(...headerWrapped.map((l) => l.length)) * lineH + pad * 2 : 0;
    const drawHeader = () => {
      if (header && headerWrapped) drawRow(header, headerWrapped, COLOR.headBg);
    };

    this.ensure(headerH + lineH + pad * 2);
    drawHeader();
    for (const raw of rows) {
      const cells = raw.map(cell);
      const wrapped = measure(cells);
      const h = Math.max(...wrapped.map((l) => l.length)) * lineH + pad * 2;
      if (this.y - h < MARGIN + 16) {
        this.newPage();
        drawHeader();
      }
      drawRow(cells, wrapped);
    }
    this.y -= 6;
  }

  /** 손으로 적을 빈칸 (시제품 결과) */
  writeBox(label: string, height: number) {
    this.ensure(height + 18);
    this.text(label, { size: 10, bold: true, gap: 1 });
    this.page.drawRectangle({
      x: MARGIN,
      y: this.y - height,
      width: CONTENT_W,
      height,
      borderColor: COLOR.line,
      borderWidth: 0.8,
    });
    this.y -= height + 8;
  }

  /** 모든 장 아래에 쪽 번호를 적는다. */
  footer(left: string) {
    const total = this.pages.length;
    this.pages.forEach((page, i) => {
      const size = 8;
      const right = `${i + 1} / ${total}`;
      page.drawText(this.clean(left), { x: MARGIN, y: MARGIN - 18, size, font: this.regular, color: COLOR.muted });
      page.drawText(right, {
        x: PAGE_W - MARGIN - this.regular.widthOfTextAtSize(right, size),
        y: MARGIN - 18,
        size,
        font: this.regular,
        color: COLOR.muted,
      });
    });
  }
}

const LEVEL_COLOR: Record<string, RGB> = { 경고: COLOR.red, "확인 필요": COLOR.blue };

/** 연구일지 PDF 한 부를 만든다. 결과는 PDF 파일 내용(바이트)이다. */
export async function buildLogPdf(response: OkResponse, extras: LogExtras, fonts: PdfFonts, date = new Date()) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(fonts.regular, { subset: true });
  const w = new Writer(doc, regular);

  const { result, labeling, productName, claims } = response;
  const { day, time } = stamp(date);
  const unit = result.sugar.unit;
  const costs = costText(response, extras);
  const category = [response.request?.foodCategory, response.request?.foodProduct].filter(Boolean).join(" · ");

  doc.setTitle(`연구일지 ${productName} ${day}`);
  doc.setCreator("씨씨피헬스 연구일지");
  doc.setProducer("씨씨피헬스 연구일지");

  // ── 제목 ──
  w.text("연구일지", { size: 11, bold: true, color: COLOR.green, gap: 0 });
  w.text(productName || "이름 없는 제품", { size: 20, bold: true, gap: 2 });
  w.text(`기록 일시 ${day} ${time}`, { size: 9, color: COLOR.muted, gap: 6 });

  // ── 요약 ──
  const sugarColor = result.sugar.label === "무당" ? COLOR.green : result.sugar.label === "판정 보류" ? COLOR.blue : COLOR.text;
  const summary: CellInput[][] = [
    [{ text: "식품유형", bold: true }, category || "정하지 않음"],
    [{ text: "제품 형태", bold: true }, PRODUCT_TYPE_LABELS[result.productType] ?? "일반 식품"],
  ];
  if (claims) summary.push([{ text: "강조 문구", bold: true }, claims]);
  summary.push(
    [
      { text: "당류 판정", bold: true },
      {
        text: `${result.sugar.label} (당류 ${result.sugar.label === "판정 보류" ? "최소 " : ""}${r(result.sugar.value, 2)}g / ${unit})`,
        bold: true,
        color: sugarColor,
      },
    ],
    [{ text: "로스율", bold: true }, `${costs.loss}${extras.yieldWeight ? ` (완성량 ${extras.yieldWeight}g)` : ""}`],
    [{ text: "원가 (1kg당)", bold: true }, costs.perKg],
    [{ text: "원가 (1개당)", bold: true }, costs.perUnit],
    [{ text: "생산 개수", bold: true }, { text: costs.units, bold: true, color: COLOR.green }],
  );
  if (extras.memo?.trim()) summary.push([{ text: "메모", bold: true }, extras.memo.trim()]);
  w.table([0.22, 0.78], summary, { size: 10 });

  // ── 배합 ──
  w.heading("배합");
  const totalWeight = extras.weights ? Object.values(extras.weights).reduce((a, b) => a + b, 0) : null;
  w.table(
    [0.24, 0.11, 0.1, 0.13, 0.14, 0.28],
    result.rows.map((row) => [
      { text: row.name, bold: true },
      extras.weights?.[row.name] !== undefined ? String(extras.weights[row.name]) : "-",
      String(r(row.ratio, 3)),
      row.sugarPer100 == null ? "데이터 없음" : String(r(row.sugarPer100, 2)),
      row.sugarContribution == null ? "데이터 없음" : String(r(row.sugarContribution, 3)),
      { text: row.sourceDetail ?? row.source, color: COLOR.muted },
    ]),
    {
      header: ["원료", "중량(g)", "비율(%)", "원료 당류 (g/100g)", `보태는 당류 (g/${unit})`, "영양값 출처"],
      align: ["left", "right", "right", "right", "right", "left"],
    },
  );
  if (totalWeight) w.text(`전체 중량 ${r(totalWeight, 3)} g`, { size: 10, bold: true });

  // ── 영양성분 ──
  w.heading(`영양성분 (${unit}당)`);
  const n = result.nutrition;
  const miss = (k: keyof typeof result.missing) =>
    result.missing[k].length > 0 ? { text: `데이터 없음: ${result.missing[k].join(", ")} → 최소값`, color: COLOR.blue } : "";
  w.table(
    [0.22, 0.2, 0.58],
    [
      ["열량", `${r(n.kcal, 1)} kcal`, miss("kcal")],
      ["탄수화물", `${r(n.carbs, 2)} g`, miss("carbs")],
      [{ text: "당류", bold: true }, { text: `${r(n.sugars, 2)} g`, bold: true }, miss("sugars")],
      ["당알코올", `${r(n.sugarAlcohol, 2)} g`, miss("sugarAlcohol")],
      ["단백질", `${r(n.protein, 2)} g`, miss("protein")],
      ["지방", `${r(n.fat, 2)} g`, miss("fat")],
      ["나트륨", `${r(n.sodium, 1)} mg`, miss("sodium")],
    ],
    { header: ["항목", "값", "비고"], align: ["left", "right", "left"] },
  );

  // ── 표시사항 ──
  if (labeling) {
    w.heading("표시사항 점검");
    const allergens = labeling.allergens.filter((a) => a.effective === "현행");
    const rows: CellInput[][] = [
      [{ text: "원재료명 순서", bold: true }, labeling.order.map((o) => o.name).join(", ")],
      [
        { text: "알레르기", bold: true },
        allergens.length > 0 ? allergens.map((a) => `${a.name}(${a.ingredients.join(", ")})`).join(", ") : "없음",
      ],
    ];
    for (const c of labeling.checks) {
      rows.push([
        { text: c.level, bold: true, color: LEVEL_COLOR[c.level] ?? COLOR.muted },
        { text: `${c.title}\n${c.detail}`, color: LEVEL_COLOR[c.level] ?? COLOR.text },
      ]);
    }
    w.table([0.18, 0.82], rows);
  }

  // ── AI 예측 ──
  w.heading("AI 제형·맛 예측");
  const p = extras.prediction;
  if (!p) {
    w.text("기록 시점에 AI 예측이 아직 없었어요.", { color: COLOR.muted });
  } else {
    const rows: CellInput[][] = [
      [{ text: "확신도", bold: true }, `${p.confidence} (${p.confidenceReason})`],
      [{ text: "예상 제형", bold: true }, p.formulation],
      [{ text: "예상 맛", bold: true }, p.taste],
    ];
    for (const pr of p.problems) {
      rows.push([
        { text: `예상 문제 (${pr.severity})`, bold: true, color: COLOR.red },
        { text: `${pr.title}\n${pr.detail}` },
      ]);
    }
    for (const b of p.basis) rows.push([{ text: "근거", bold: true }, `${b.ingredient} (${b.ratio}%): ${b.reason}`]);
    for (const s of p.sweetenerEffects) rows.push([{ text: "감미료 영향", bold: true }, s]);
    for (const s of p.needsCheck) rows.push([{ text: "확인 필요", bold: true, color: COLOR.blue }, s]);
    w.table([0.18, 0.82], rows);
  }

  // ── 시제품 결과 (손으로 적는 칸) ──
  w.heading("시제품 결과 (직접 적기)");
  w.writeBox("실제 맛·식감", 54);
  w.writeBox("실제 당도(Brix)·pH", 36);
  w.writeBox("다음에 바꿀 점", 54);
  w.table([0.25, 0.25, 0.25, 0.25], [["작성자", " ", "확인자", " "]], { size: 10 });

  w.text("씨씨피헬스 연구일지 계산값이에요. 참고값·예상값 원료는 실제 규격서와 다를 수 있어요. 최종 판단은 시제품과 사람이 해요.", {
    size: 8,
    color: COLOR.muted,
  });

  w.footer(`씨씨피헬스 연구일지 · ${productName} · ${day} ${time}`);
  return doc.save();
}

// ── 브라우저: 글꼴을 한 번만 받아 둔다 ──
let fontCache: Promise<PdfFonts> | null = null;

/** public/fonts의 나눔고딕을 받아 온다. 실패하면 다음에 다시 시도한다. */
export function loadPdfFonts(): Promise<PdfFonts> {
  if (!fontCache) {
    const get = async (name: string) => {
      const res = await fetch(`/fonts/${name}`);
      if (!res.ok) throw new Error(`글꼴을 받지 못했어요 (${res.status})`);
      return res.arrayBuffer();
    };
    fontCache = get("NanumGothic-Regular.ttf").then((regular) => ({ regular }));
    fontCache.catch(() => {
      fontCache = null;
    });
  }
  return fontCache;
}
