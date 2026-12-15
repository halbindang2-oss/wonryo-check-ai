"use client"; // 오류 화면은 브라우저 쪽 컴포넌트여야 한다.
// 예상하지 못한 오류가 나도 앱이 하얀 화면으로 멈추지 않게, 안내와 다시 시도 버튼을 보여 준다.
import Link from "next/link";
import { useEffect } from "react";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-24 text-center">
      <h1 className="text-xl font-semibold text-zinc-900">문제가 생겼어요</h1>
      <p className="text-sm text-zinc-600">
        잠시 후 다시 시도해 주세요. 계속 같은 문제가 나오면 배합 입력 화면에서 다시 점검해 주세요.
        입력하던 배합은 이 탭에 남아 있어요.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
        >
          다시 시도
        </button>
        <Link
          href="/check"
          className="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
        >
          배합 입력으로
        </Link>
      </div>
    </main>
  );
}
