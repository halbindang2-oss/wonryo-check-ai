// 없는 주소로 들어왔을 때 보여 주는 화면
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-24 text-center">
      <h1 className="text-xl font-semibold text-zinc-900">페이지를 찾을 수 없어요</h1>
      <p className="text-sm text-zinc-600">주소가 맞는지 확인해 주세요.</p>
      <Link
        href="/check"
        className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
      >
        배합 입력으로
      </Link>
    </main>
  );
}
