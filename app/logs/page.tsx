// 연구일지 화면 (상단 메뉴 "점검 결과" 옆, 2026-12-18 사용자 요청)
// 결과 화면에서 "배합"을 누를 때마다 계정에 쌓인 기록을 최신순으로 보여 준다. 줄을 누르면 원료·단가·결과 전체가 펼쳐진다.
import { Suspense } from "react";
import { ProtectedShell } from "@/components/ProtectedShell";
import { CSV_HEADER } from "@/lib/research-log";
import type { SheetCell, SheetLine } from "@/lib/research-sheet";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "연구일지 | 씨씨피헬스 연구일지" };

type LogRow = { id: string; created_at: string; product_name: string; summary: SheetCell[]; sheet: SheetLine[] };

const show = (v: SheetCell | undefined) => (v === null || v === undefined ? "" : typeof v === "number" ? v.toLocaleString("ko-KR", { maximumFractionDigits: 3 }) : v);
const pick = (summary: SheetCell[], name: string) => show(summary[CSV_HEADER.indexOf(name)]);

const BADGE: Record<string, string> = {
  무당: "bg-emerald-600 text-white",
  저당: "bg-sky-600 text-white",
  "기준 미충족": "bg-red-600 text-white",
  "판정 보류": "bg-amber-500 text-white",
};

/** 상세 내용(엑셀 배합 탭과 같은 표)을 그린다. 구역마다 표를 나눈다. */
function SheetView({ lines }: { lines: SheetLine[] }) {
  const blocks: { title: string; lines: SheetLine[] }[] = [];
  for (const line of lines) {
    if (line.kind === "title") continue;
    if (line.kind === "section") blocks.push({ title: show(line.cells[0]), lines: [] });
    else if (line.cells.length > 0 && blocks.length > 0) blocks[blocks.length - 1].lines.push(line);
  }
  return (
    <div className="flex flex-col gap-5">
      {blocks.map((b, i) => (
        <div key={i}>
          <h3 className="mb-2 font-serif text-base font-bold text-cream-800">{b.title}</h3>
          <div className="overflow-x-auto">
            {/* 칸이 좁으면 글자가 한 글자씩 꺾이지 않게 표 전체를 옆으로 밀어 보게 한다. */}
            <table className="min-w-full text-sm">
              <tbody>
                {b.lines.map((line, j) => {
                  const Cell = line.kind === "header" ? "th" : "td";
                  return (
                    <tr
                      key={j}
                      className={
                        line.kind === "header"
                          ? "bg-brand-100 text-left text-brand-900"
                          : line.kind === "total"
                            ? "border-t border-stone-300 font-semibold"
                            : "border-t border-cream-200"
                      }
                    >
                      {line.cells.map((c, k) => (
                        <Cell
                          key={k}
                          className={`px-2 py-1.5 align-top ${typeof c === "number" ? "text-right tabular-nums" : ""} ${k === 0 ? "font-medium" : ""} ${
                            typeof c === "string" && c.length > 24 ? "min-w-[14rem] max-w-[28rem] whitespace-normal" : "whitespace-nowrap"
                          }`}
                        >
                          {show(c)}
                        </Cell>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

async function LogList() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("research_logs")
    .select("id, created_at, product_name, summary, sheet")
    .order("created_at", { ascending: false })
    .limit(300);

  if (error) {
    return <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">기록을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</p>;
  }
  const rows = (data ?? []) as LogRow[];
  if (rows.length === 0) {
    return (
      <div className="rounded-3xl border border-cream-200 bg-white p-6 text-center text-stone-600">
        아직 기록이 없어요. 점검 결과 화면에서 &quot;배합&quot;을 누르면 여기에 차곡차곡 쌓여요.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-stone-500">모두 {rows.length}건 · 최신순 · 줄을 누르면 원료·단가·결과가 펼쳐져요</p>
      {rows.map((row) => {
        const label = pick(row.summary, "당류 판정");
        const when = new Date(row.created_at).toLocaleString("ko-KR", {
          timeZone: "Asia/Seoul",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        });
        return (
          <details key={row.id} className="group min-w-0 overflow-hidden rounded-3xl border border-cream-200 bg-white">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 sm:px-5">
              <span className="text-xs text-stone-500 tabular-nums">{when}</span>
              <span className="font-semibold text-stone-900">{row.product_name}</span>
              {label && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${BADGE[label] ?? "bg-stone-200 text-stone-800"}`}>{label}</span>}
              <span className="text-sm text-stone-600">1kg당 {pick(row.summary, "1kg당 원가") || "계산 보류"}</span>
              <span className="hidden text-sm text-stone-500 sm:inline">로스 {pick(row.summary, "로스율") || "미입력"}</span>
              <span className="ml-auto text-sm text-brand-700 group-open:hidden">펼치기 ▾</span>
              <span className="ml-auto hidden text-sm text-brand-700 group-open:inline">접기 ▴</span>
            </summary>
            <div className="border-t border-cream-200 px-4 py-4 sm:px-5">
              {pick(row.summary, "메모") && <p className="mb-3 rounded-xl bg-cream-50 px-3 py-2 text-sm text-stone-700">메모: {pick(row.summary, "메모")}</p>}
              <SheetView lines={row.sheet} />
            </div>
          </details>
        );
      })}
    </div>
  );
}

export default function LogsPage() {
  return (
    <ProtectedShell>
      <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-6 sm:px-6 sm:py-10">
        <h1 className="mb-1 font-serif text-2xl font-bold text-stone-900">연구일지</h1>
        <p className="mb-5 text-stone-600">&quot;배합&quot;을 누른 기록이 계정에 쌓여요. PC·핸드폰 어디서 열어도 같은 기록이 보여요.</p>
        <Suspense fallback={<p className="text-sm text-stone-400">기록을 불러오는 중…</p>}>
          <LogList />
        </Suspense>
      </main>
    </ProtectedShell>
  );
}
