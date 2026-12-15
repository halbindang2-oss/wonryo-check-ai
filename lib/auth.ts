// 로그인한 사용자를 서버에서 확인한다.
// proxy.ts에서도 확인하지만, 화면을 그릴 때 한 번 더 확인해서
// 주소 설정이 바뀌어도 보호가 빠지지 않게 한다.
import { redirect } from "next/navigation";
import { isEmailAllowed } from "@/lib/allowlist";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = { email: string };

/** 허용된 사용자로 로그인되어 있으면 사용자 정보를, 아니면 로그인 화면으로 보낸다. */
export async function requireAllowedUser(): Promise<CurrentUser> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email || !isEmailAllowed(user.email)) {
    redirect("/login");
  }

  return { email: user.email };
}
