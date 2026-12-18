// 로그인한 사람만 볼 수 있는 화면을 감싸는 틀.
// 화면을 그리기 전에 서버에서 로그인 여부를 다시 확인하고, 통과하면 상단바와 내용을 보여 준다.
// 로그인 확인은 요청마다 해야 하므로 Suspense 안에서 실행한다.
import { Suspense, type ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";
import { requireAllowedUser } from "@/lib/auth";

async function Gate({ children }: { children: ReactNode }) {
  const user = await requireAllowedUser();
  return (
    <>
      <AppHeader email={user.email} />
      {children}
    </>
  );
}

export function ProtectedShell({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={<p className="px-6 py-10 text-sm text-stone-400">로그인 정보를 확인하는 중…</p>}
    >
      <Gate>{children}</Gate>
    </Suspense>
  );
}
