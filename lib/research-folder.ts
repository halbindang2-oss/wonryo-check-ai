// 연구일지 폴더에 파일을 쓴다. (브라우저 화면에서만 동작)
// 처음 한 번 사용자가 폴더를 고르면, 그 안에 "연구일지" 폴더를 만들고 위치를 이 브라우저에 기억해 둔다.
// 폴더 위치(접근 권한)는 이 브라우저의 IndexedDB에만 남고, 서버로 보내지 않는다.
// 폴더 쓰기 기능(File System Access API)은 크롬·엣지에서만 된다. 다른 브라우저는 파일 내려받기로 대신한다.

export const LOG_FOLDER = "연구일지";
export const LOG_INDEX_FILE = "연구일지_목록.csv";

// 브라우저 기본 타입에 아직 없는 부분만 최소로 적는다.
type PermissionMode = { mode: "readwrite" };
type DirHandle = FileSystemDirectoryHandle & {
  queryPermission?: (o: PermissionMode) => Promise<PermissionState>;
  requestPermission?: (o: PermissionMode) => Promise<PermissionState>;
};
type PickerWindow = Window & {
  showDirectoryPicker?: (o?: { id?: string; mode?: "readwrite"; startIn?: "desktop" | "documents" }) => Promise<DirHandle>;
};

export function canUseFolder() {
  return typeof window !== "undefined" && typeof (window as PickerWindow).showDirectoryPicker === "function";
}

// ── IndexedDB: 고른 폴더 위치 기억 ──
const DB_NAME = "wonryo-research-log";
const STORE = "handles";
const KEY = "logFolder";
/** 화면에 보여 줄 저장 위치 이름 (예: my-app-ccp2\연구일지). 브라우저는 전체 경로를 알려 주지 않아 고른 폴더 이름으로 만든다. */
const LABEL_KEY = "logFolderLabel";
/** 연구일지를 둘 곳 안내 (사용자 요청: 바탕화면 my-app-ccp2 폴더 안 연구일지) */
export const SUGGESTED_PARENT = "my-app-ccp2";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadValue<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

const loadHandle = () => loadValue<DirHandle>(KEY);

async function saveHandle(handle: DirHandle | null, label?: string) {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      if (handle) {
        tx.objectStore(STORE).put(handle, KEY);
        tx.objectStore(STORE).put(label ?? handle.name, LABEL_KEY);
      } else {
        tx.objectStore(STORE).delete(KEY);
        tx.objectStore(STORE).delete(LABEL_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // 기억하지 못해도 이번 저장은 계속한다.
  }
}

/** 기억해 둔 연구일지 저장 위치 이름 (예: my-app-ccp2\연구일지, 없으면 null) */
export async function rememberedFolderName(): Promise<string | null> {
  const handle = await loadHandle();
  if (!handle) return null;
  return (await loadValue<string>(LABEL_KEY)) ?? handle.name;
}

/** 기억해 둔 폴더가 있고, 묻지 않고 바로 쓸 수 있는지 (폴더 고르기·권한 묻기 창이 안 뜨는지) */
export async function folderReadyWithoutPrompt(): Promise<boolean> {
  const handle = await loadHandle();
  if (!handle) return false;
  if (!handle.queryPermission) return true;
  try {
    return (await handle.queryPermission({ mode: "readwrite" })) === "granted";
  } catch {
    return false;
  }
}

export async function forgetFolder() {
  await saveHandle(null);
}

async function hasPermission(handle: DirHandle) {
  const opts: PermissionMode = { mode: "readwrite" };
  if (!handle.queryPermission || !handle.requestPermission) return true;
  if ((await handle.queryPermission(opts)) === "granted") return true;
  return (await handle.requestPermission(opts)) === "granted";
}

/**
 * 연구일지 폴더를 얻는다. 기억해 둔 게 없거나 pick이 true면 새로 고르게 한다.
 * 폴더 고르기·권한 묻기는 버튼을 누른 직후에만 되므로, 글꼴 받기처럼 오래 걸리는 일보다 먼저 불러야 한다.
 */
export async function openLogFolder(pick: boolean): Promise<DirHandle> {
  let handle = pick ? null : await loadHandle();
  if (handle && !(await hasPermission(handle))) handle = null;
  if (!handle) {
    const picker = (window as PickerWindow).showDirectoryPicker;
    if (!picker) throw new Error("이 브라우저는 폴더 저장을 지원하지 않아요.");
    // 처음에는 바탕화면에서 열어, 바탕화면 > my-app-ccp2 (또는 그 안의 연구일지)를 고르기 쉽게 한다.
    const chosen = await picker({ id: "wonryo-research-log", mode: "readwrite", startIn: "desktop" });
    // 고른 폴더 이름이 "연구일지"면 그대로 쓰고, 아니면 그 안에 "연구일지" 폴더를 만든다.
    const isLog = chosen.name === LOG_FOLDER;
    handle = isLog ? chosen : ((await chosen.getDirectoryHandle(LOG_FOLDER, { create: true })) as DirHandle);
    await saveHandle(handle, isLog ? LOG_FOLDER : `${chosen.name}\\${LOG_FOLDER}`);
  }
  return handle;
}

async function writeText(dir: DirHandle, name: string, text: string | Blob) {
  const file = await dir.getFileHandle(name, { create: true });
  const writable = await file.createWritable();
  await writable.write(text);
  await writable.close();
}

/** PDF 같은 파일 한 개를 연구일지 폴더에 쓴다. */
export async function writeLogFile(dir: FileSystemDirectoryHandle, name: string, data: Blob) {
  await writeText(dir as DirHandle, name, data);
}

async function readText(dir: DirHandle, name: string): Promise<string | null> {
  try {
    const file = await (await dir.getFileHandle(name)).getFile();
    return await file.text();
  } catch {
    return null;
  }
}

// ── 목록에 아직 못 붙인 줄 (목록 파일이 엑셀에 열려 있는 등으로 쓰지 못했을 때) ──
// 이 브라우저에만 잠시 두었다가, 다음에 목록을 쓸 수 있을 때 함께 붙인다. (기록이 빠지지 않게)
const PENDING_KEY = "wonryo:pendingLogRows";

function readPending(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(PENDING_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writePending(rows: string[]) {
  try {
    if (rows.length > 0) window.localStorage.setItem(PENDING_KEY, JSON.stringify(rows));
    else window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // 기억하지 못해도 화면 안내로 알린다.
  }
}

/** 파일을 못 쓴 이유를 쉬운 말로 */
export function explainWriteError(e: unknown) {
  const name = e instanceof DOMException ? e.name : "";
  const msg = e instanceof Error ? e.message : String(e);
  if (name === "NoModificationAllowedError" || name === "InvalidStateError" || /lock|in use|사용 중|being used/i.test(msg)) {
    return "파일이 엑셀 등 다른 프로그램에 열려 있거나 OneDrive가 동기화 중이라 쓰지 못했어요";
  }
  if (name === "NotAllowedError" || name === "SecurityError") return "폴더 쓰기 권한이 없어요";
  return msg || "알 수 없는 오류";
}

/**
 * 연구일지 폴더에 상세(메모) 파일 한 개를 새로 쓰고, 목록 CSV에 한 줄을 덧붙인다.
 * 둘은 따로 쓴다: 하나가 실패해도 다른 하나는 저장되고, 목록에 못 붙인 줄은 다음 기록 때 함께 붙인다.
 * 엑셀에서 한글이 깨지지 않게 CSV 맨 앞에 BOM을 붙인다.
 */
export async function saveToLogFolder(opts: {
  detailName: string;
  detailText: string;
  csvHeader: string;
  csvRow: string;
  /** 이미 연 폴더 (없으면 여기서 연다) */
  dir?: FileSystemDirectoryHandle;
  pick?: boolean;
}): Promise<{ folder: string; detailError: string | null; indexError: string | null; pending: number; added: number }> {
  const dir = (opts.dir as DirHandle | undefined) ?? (await openLogFolder(opts.pick ?? false));
  let detailError: string | null = null;
  try {
    await writeText(dir, opts.detailName, opts.detailText);
  } catch (e) {
    detailError = explainWriteError(e);
  }
  // 목록: 전에 못 붙인 줄 + 이번 줄을 함께 붙인다.
  const rows = [...readPending(), opts.csvRow];
  let indexError: string | null = null;
  try {
    const old = await readText(dir, LOG_INDEX_FILE);
    const body = old && old.trim() ? old.replace(/^﻿/, "").replace(/\s*$/, "") : opts.csvHeader;
    await writeText(dir, LOG_INDEX_FILE, `﻿${body}\r\n${rows.join("\r\n")}\r\n`);
    writePending([]);
  } catch (e) {
    indexError = explainWriteError(e);
    writePending(rows);
  }
  return {
    folder: (await rememberedFolderName()) ?? dir.name,
    detailError,
    indexError,
    pending: indexError ? rows.length : 0,
    added: indexError ? 0 : rows.length,
  };
}

/** 폴더 저장이 안 되는 브라우저: 상세 파일을 내려받기로 저장한다. */
export function downloadText(name: string, text: string | Blob) {
  const blob = typeof text === "string" ? new Blob([text], { type: "text/markdown;charset=utf-8" }) : text;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
