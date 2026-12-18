"use client";
// 결과 화면의 "배합" 버튼: 이 배합으로 만들기로 하면 연구일지 폴더에 기록한다.
import { useEffect, useState } from "react";
import type { AnalyzeResponse, PredictResponse } from "@/app/check/actions";
import { buildCsvRow, buildLogMarkdown, buildSummaryCells, CSV_HEADER, safeFileName, stamp } from "@/lib/research-log";
import { saveResearchLog, type SaveLogResponse } from "@/app/logs/actions";
import { buildSheetLines, sheetTitle } from "@/lib/research-sheet";
import { LOG_WORKBOOK_FILE, saveToWorkbook } from "@/lib/research-workbook";
import {
  canUseFolder,
  downloadText,
  explainWriteError,
  LOG_FOLDER,
  LOG_INDEX_FILE,
  SUGGESTED_PARENT,
  folderReadyWithoutPrompt,
  openLogFolder,
  rememberedFolderName,
  saveToLogFolder,
  writeLogFile,
} from "@/lib/research-folder";
import { buildLogPdf, loadPdfFonts } from "@/lib/research-pdf";
import { PREDICTION_KEY, readSession, type SavedWeights, WEIGHTS_KEY } from "@/lib/session-store";

type OkResponse = Extract<AnalyzeResponse, { ok: true }>;

function readJson<T>(key: string): T | null {
  try {
    const raw = readSession(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function SaveLogButton({ response }: { response: OkResponse }) {
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [folderSupported, setFolderSupported] = useState(true);
  // 방금 저장한 PDF (새 창으로 다시 열기용)
  const [lastPdf, setLastPdf] = useState<{ url: string; name: string } | null>(null);

  useEffect(() => {
    // 화면이 뜬 뒤에 브라우저 기능과 기억해 둔 폴더를 확인한다.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저에서만 알 수 있는 값을 한 번 읽는다
    setFolderSupported(canUseFolder());
    rememberedFolderName().then(setFolder);
  }, []);

  /** 저장한 PDF를 새 창에 연다. 웹 페이지는 보안상 내 컴퓨터 폴더(탐색기)를 열 수 없어서 PDF를 바로 보여 준다. */
  const showPdf = (blob: Blob, name: string, win: Window | null) => {
    if (lastPdf) URL.revokeObjectURL(lastPdf.url);
    const url = URL.createObjectURL(blob);
    setLastPdf({ url, name });
    if (win && !win.closed) win.location.href = url;
  };

  const save = async (pick: boolean) => {
    // 저장한 PDF를 바로 보여 주려고, 누른 순간 빈 창을 먼저 열어 두고 PDF가 다 되면 그 창에 띄운다. (팝업 차단 피하기)
    // 단, 폴더 고르기·권한 묻기 창이 떠야 하면 새 창이 그 창을 막을 수 있어서 열지 않고 "PDF 열기" 버튼만 보여 준다.
    const ready = canUseFolder() && !pick && (await folderReadyWithoutPrompt());
    const win = ready ? window.open("", "_blank") : null;
    if (win) {
      win.document.title = "연구일지 PDF";
      win.document.body.innerHTML = '<p style="font-family:sans-serif;padding:24px;color:#555">연구일지 PDF를 만들고 있어요…</p>';
    }
    setBusy(true);
    setMessage(null);
    const now = new Date();
    const saved = readJson<SavedWeights>(WEIGHTS_KEY);
    const cached = readJson<{ outcome: PredictResponse }>(PREDICTION_KEY);
    const prediction = cached?.outcome.ok ? cached.outcome.prediction : null;
    const extras = {
      weights: saved?.weights,
      unitWeight: saved?.unitWeight ?? null,
      lossRate: saved?.lossRate ?? null,
      lossSource: saved?.lossSource ?? null,
      lossPartial: saved?.lossPartial ?? false,
      yieldWeight: saved?.yieldWeight ?? null,
      prediction,
      memo,
    };
    const { day, fileTime } = stamp(now);
    const baseName = `${day}_${fileTime}_${safeFileName(response.productName)}`;
    const detailName = `${baseName}.md`;
    const pdfName = `${baseName}.pdf`;
    const detailText = buildLogMarkdown(response, extras, now);
    // 앱 계정(상단 "연구일지" 탭)에 기록: 폴더 저장과 상관없이 어느 브라우저·핸드폰에서도 한다. 폴더 고르기 창을 막지 않게 기다리지 않고 먼저 보낸다.
    const cloudPromise: Promise<SaveLogResponse> = saveResearchLog({
      productName: response.productName,
      summary: buildSummaryCells(response, extras, pdfName, now),
      lines: buildSheetLines(response, extras, now),
    }).catch(() => ({ ok: false as const, error: "계정에 저장하지 못했어요. 인터넷 연결을 확인해 주세요." }));
    const cloudText = (r: SaveLogResponse) => (r.ok ? "연구일지 탭에 기록" : `연구일지 탭 (${r.error})`);
    // 글꼴은 미리 받기 시작한다. (폴더 고르기 창과 동시에 진행)
    const fontsPromise = loadPdfFonts();
    fontsPromise.catch(() => {});
    const makePdf = async () =>
      new Blob([(await buildLogPdf(response, extras, await fontsPromise, now)) as BlobPart], { type: "application/pdf" });
    try {
      if (!canUseFolder()) {
        downloadText(pdfName, await makePdf());
        const cloud = await cloudPromise;
        setMessage({
          tone: cloud.ok ? "ok" : "error",
          text: `${cloud.ok ? "상단 연구일지 탭에 기록했어요. " : `${cloudText(cloud)}. `}이 브라우저는 폴더에 바로 쓸 수 없어 PDF(${pdfName})로 내려받았어요. ${LOG_FOLDER} 폴더로 옮겨 주세요.`,
        });
        if (cloud.ok) setMemo("");
        return;
      }
      // 폴더 고르기·권한 묻기는 버튼을 누른 직후에 해야 해서, PDF 만들기보다 먼저 연다.
      const dir = await openLogFolder(pick);
      let pdfError: string | null = null;
      let pdf: Blob | null = null;
      try {
        pdf = await makePdf();
        await writeLogFile(dir, pdfName, pdf);
      } catch (e) {
        pdfError = explainWriteError(e);
      }
      const result = await saveToLogFolder({
        detailName,
        detailText,
        csvHeader: CSV_HEADER.join(","),
        csvRow: buildCsvRow(response, extras, pdfError ? detailName : pdfName, now),
        dir,
      });
      // 엑셀 파일: 배합마다 새 탭 (원료·단가·결과 전부). 위 저장과 따로 쓴다.
      const book = await saveToWorkbook(
        dir,
        {
          title: sheetTitle(response.productName, now),
          summary: buildSummaryCells(response, extras, pdfError ? detailName : pdfName, now),
          lines: buildSheetLines(response, extras, now),
        },
        CSV_HEADER,
        explainWriteError,
      );
      setFolder(result.folder);
      if (pdf && !pdfError) showPdf(pdf, pdfName, win);
      else win?.close();
      // 무엇이 저장됐고 무엇이 안 됐는지 하나씩 알려 준다.
      const done: string[] = [];
      const failed: string[] = [];
      const cloud = await cloudPromise;
      (cloud.ok ? done : failed).push(cloudText(cloud));
      if (pdfError) failed.push(`PDF (${pdfError})`);
      else done.push(pdfName);
      if (result.detailError) failed.push(`메모 파일 (${result.detailError})`);
      else done.push("메모 파일");
      if (result.indexError) {
        failed.push(
          `${LOG_INDEX_FILE} (${result.indexError}). 이번 줄은 기억해 두었다가 다음에 "배합"을 누를 때 함께 붙여요 (지금 ${result.pending}줄 대기). 엑셀을 닫고 다시 눌러도 돼요`,
        );
      } else {
        done.push(`${LOG_INDEX_FILE}에 ${result.added}줄 추가${result.added > 1 ? " (전에 못 붙인 줄 포함)" : ""}`);
      }
      if (book.error) {
        failed.push(
          `${LOG_WORKBOOK_FILE} (${book.error}). 이번 탭은 기억해 두었다가 다음에 "배합"을 누를 때 함께 붙여요 (지금 ${book.pending}개 대기). 엑셀을 닫고 다시 눌러도 돼요`,
        );
      } else {
        done.push(`${LOG_WORKBOOK_FILE}에 새 탭 "${book.names.join('", "')}" 추가`);
      }
      setMessage(
        failed.length === 0
          ? { tone: "ok", text: `${result.folder} 폴더에 기록했어요: ${done.join(" · ")}` }
          : { tone: "error", text: `${result.folder} 폴더에 저장: ${done.join(" · ") || "없음"}. 저장 못 함: ${failed.join(" / ")}` },
      );
      setMemo("");
    } catch (e) {
      win?.close();
      // 계정(연구일지 탭) 기록은 폴더와 따로 되므로 결과를 함께 알린다.
      const cloud = await cloudPromise;
      const cloudNote = cloud.ok ? " (상단 연구일지 탭에는 기록했어요)" : "";
      // 폴더 고르기 창에서 취소한 경우
      if (e instanceof DOMException && e.name === "AbortError") {
        setMessage({ tone: "error", text: `폴더를 고르지 않아 폴더에는 저장하지 않았어요.${cloudNote}` });
      } else {
        setMessage({ tone: "error", text: `폴더에 기록하지 못했어요. 폴더 권한을 확인하고 다시 눌러 주세요. (${explainWriteError(e)})${cloudNote}` });
      }
    } finally {
      setBusy(false);
    }
  };

  const predictionReady = Boolean(readJson<{ outcome: PredictResponse }>(PREDICTION_KEY)?.outcome.ok);

  return (
    <section className="rounded-3xl border border-brand-200 bg-brand-50 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex-1">
          <h2 className="font-semibold text-brand-900">이 배합으로 만들기 · 연구일지 기록</h2>
          <p className="mt-1 text-sm text-brand-800">
            &quot;배합&quot;을 누르면 배합·당류·원가·표시사항·AI 예측을{" "}
            <strong>{folder ? `${folder} 폴더` : `${LOG_FOLDER} 폴더`}</strong>에 PDF로 기록해요. 엑셀 파일({LOG_WORKBOOK_FILE})에는 배합마다 새 탭이 붙어요. (목록 표·메모 파일도 함께)
          </p>
          {!folder && folderSupported && (
            <p className="mt-1 rounded-md bg-white px-2 py-1 text-xs text-brand-900">
              처음 한 번만: 폴더 고르기 창(바탕화면에서 열려요)에서 <strong>{SUGGESTED_PARENT}</strong> 폴더를 고르고
              &quot;폴더 선택&quot;을 눌러 주세요. 그 안의 <strong>{LOG_FOLDER}</strong> 폴더에 저장되고, 다음부터는 묻지 않고
              바로 저장해요. (웹 페이지는 보안상 폴더를 스스로 정할 수 없어 한 번 골라 주셔야 해요)
            </p>
          )}
          {folder && folderSupported && (
            <p className="mt-1 text-xs text-brand-800">저장 위치: {folder}</p>
          )}
          <input
            aria-label="연구일지 메모"
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder="메모 (선택) 예: 1차 시제품, 단맛 보강 필요"
            className="mt-3 w-full rounded-lg border border-brand-200 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-brand-600"
          />
          {!predictionReady && (
            <p className="mt-1 text-xs text-stone-500">AI 예측이 아직 없으면 예측 칸은 &quot;없음&quot;으로 기록돼요.</p>
          )}
        </div>
        <div className="flex flex-col items-stretch gap-1">
          <button
            type="button"
            onClick={() => save(false)}
            disabled={busy}
            className="rounded-full bg-brand-700 px-8 py-3 text-base font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
          >
            {busy ? "기록 중…" : "배합"}
          </button>
          {folder && folderSupported && (
            <button type="button" onClick={() => save(true)} disabled={busy} className="text-xs text-brand-800 underline">
              저장 폴더 바꿔서 기록
            </button>
          )}
        </div>
      </div>
      {message && (
        <p className={`mt-3 text-sm ${message.tone === "ok" ? "text-brand-800" : "text-red-700"}`}>{message.text}</p>
      )}
      {lastPdf && (
        <a
          href={lastPdf.url}
          target="_blank"
          rel="noopener"
          className="mt-2 inline-block rounded-lg border border-brand-600 bg-white px-4 py-2 text-sm font-medium text-brand-800 hover:bg-brand-100"
        >
          방금 저장한 PDF 열기 ({lastPdf.name})
        </a>
      )}
      {!folderSupported && (
        <p className="mt-2 text-xs text-stone-500">
          폴더에 바로 기록하려면 크롬이나 엣지 브라우저를 써 주세요. 지금 브라우저에서는 파일로 내려받아요.
        </p>
      )}
    </section>
  );
}
