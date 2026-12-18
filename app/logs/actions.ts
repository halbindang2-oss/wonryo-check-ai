"use server";
// 연구일지 기록을 로그인한 계정(Supabase research_logs 표)에 저장한다. (2026-12-18 사용자 요청)
// 본인 기록만 쓰고 볼 수 있게 표에 행 단위 보안(RLS)이 걸려 있고, 로그인한 사람의 연결로 저장한다.
import { requireAllowedUser } from "@/lib/auth";
import type { SheetCell, SheetLine } from "@/lib/research-sheet";
import { createClient } from "@/lib/supabase/server";

export type SaveLogInput = { productName: string; summary: SheetCell[]; lines: SheetLine[] };
export type SaveLogResponse = { ok: true } | { ok: false; error: string };

const KINDS = new Set(["title", "section", "header", "total"]);

/** 브라우저에서 온 값은 믿지 않고 형태·크기를 다시 맞춘다. */
function cleanCell(v: unknown): SheetCell {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") return v.slice(0, 4000);
  return null;
}

function clean(input: SaveLogInput): SaveLogInput | null {
  if (!input || !Array.isArray(input.summary) || !Array.isArray(input.lines)) return null;
  const productName = String(input.productName ?? "").trim().slice(0, 100) || "이름 없는 제품";
  const summary = input.summary.slice(0, 30).map(cleanCell);
  const lines: SheetLine[] = input.lines.slice(0, 500).map((line) => {
    const cells = Array.isArray(line?.cells) ? line.cells.slice(0, 12).map(cleanCell) : [];
    return line?.kind && KINDS.has(line.kind) ? { cells, kind: line.kind } : { cells };
  });
  return { productName, summary, lines };
}

export async function saveResearchLog(input: SaveLogInput): Promise<SaveLogResponse> {
  await requireAllowedUser();
  const data = clean(input);
  if (!data) return { ok: false, error: "기록할 내용이 올바르지 않아요." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("research_logs")
    .insert({ product_name: data.productName, summary: data.summary, sheet: data.lines });
  if (error) return { ok: false, error: "계정에 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요." };
  return { ok: true };
}
