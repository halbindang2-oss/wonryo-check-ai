// 연구일지 저장: 목록 파일을 못 쓸 때(엑셀에 열려 있음 등) 줄이 빠지지 않고 다음에 함께 붙는지 확인한다.
import { beforeEach, describe, expect, it } from "vitest";
import { LOG_INDEX_FILE, saveToLogFolder } from "@/lib/research-folder";

// 브라우저 localStorage 대신 쓰는 간단한 저장소
const store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
};

/** 파일을 메모리에 두는 가짜 폴더. locked에 넣은 파일은 쓰기가 실패한다. */
function fakeDir(locked: Set<string>) {
  const files = new Map<string, string>();
  const dir = {
    name: "연구일지",
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (!files.has(name) && !opts?.create) throw new DOMException("없음", "NotFoundError");
      return {
        async getFile() {
          return { text: async () => files.get(name) ?? "" };
        },
        async createWritable() {
          let buf = "";
          return {
            async write(v: string) {
              buf += v;
            },
            async close() {
              if (locked.has(name)) throw new DOMException("in use", "NoModificationAllowedError");
              files.set(name, buf);
            },
          };
        },
      };
    },
  };
  return { dir: dir as unknown as FileSystemDirectoryHandle, files };
}

const base = { detailText: "내용", csvHeader: "기록일,제품" };

describe("연구일지 목록 저장", () => {
  beforeEach(() => store.clear());

  it("목록 파일이 잠겨 있으면 메모 파일은 저장하고, 줄은 기억했다가 다음에 함께 붙인다", async () => {
    const locked = new Set([LOG_INDEX_FILE]);
    const { dir, files } = fakeDir(locked);

    const first = await saveToLogFolder({ ...base, dir, detailName: "a.md", csvRow: "1일,가" });
    expect(first.detailError).toBeNull();
    expect(first.indexError).toContain("엑셀");
    expect(first.pending).toBe(1);
    expect(files.has("a.md")).toBe(true);
    expect(files.has(LOG_INDEX_FILE)).toBe(false);

    // 엑셀을 닫은 뒤 다시 기록
    locked.clear();
    const second = await saveToLogFolder({ ...base, dir, detailName: "b.md", csvRow: "2일,나" });
    expect(second.indexError).toBeNull();
    expect(second.added).toBe(2);
    const csv = files.get(LOG_INDEX_FILE)!.replace(/^﻿/, "").trim().split("\r\n");
    expect(csv).toEqual(["기록일,제품", "1일,가", "2일,나"]);

    // 대기 줄은 비워졌다
    const third = await saveToLogFolder({ ...base, dir, detailName: "c.md", csvRow: "3일,다" });
    expect(third.added).toBe(1);
    expect(files.get(LOG_INDEX_FILE)!.trim().split("\r\n")).toHaveLength(4);
  });
});
