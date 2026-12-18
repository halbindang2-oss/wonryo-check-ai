"use client";
// 로그아웃 버튼. 로그아웃할 때 탭에 잠시 넣어 둔 배합·결과도 함께 지운다.
// (같은 컴퓨터를 다른 사람이 쓸 때 배합이 남아 있지 않게)
import { signOut } from "@/app/auth/actions";
import { DRAFT_KEY, PREDICTION_KEY, RESULT_KEY, WEIGHTS_KEY } from "@/lib/session-store";

export function LogoutButton() {
  const clearSession = () => {
    try {
      window.sessionStorage.removeItem(DRAFT_KEY);
      window.sessionStorage.removeItem(RESULT_KEY);
      window.sessionStorage.removeItem(PREDICTION_KEY);
      window.sessionStorage.removeItem(WEIGHTS_KEY);
    } catch {
      // 지울 수 없어도 로그아웃은 계속한다.
    }
  };

  return (
    <form action={signOut} onSubmit={clearSession}>
      <button
        type="submit"
        className="rounded-full bg-brand-100 px-3 py-1.5 text-brand-800 sm:px-4 hover:bg-brand-200"
      >
        로그아웃
      </button>
    </form>
  );
}
