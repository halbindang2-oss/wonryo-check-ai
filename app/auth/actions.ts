"use server";
// 회원가입·로그인·로그아웃을 서버에서 처리한다.
// 허용 이메일 확인은 반드시 서버에서 한다. (브라우저에서 하면 우회할 수 있다)
import { redirect } from "next/navigation";
import { hasAllowlist, isEmailAllowed } from "@/lib/allowlist";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error: string } | undefined;

const MIN_PASSWORD_LENGTH = 6;

function readForm(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  return { email, password };
}

/** 이메일과 비밀번호의 기본 형식과 허용 목록을 확인한다. 문제가 없으면 undefined. */
function validate(email: string, password: string): AuthState {
  if (!email || !password) {
    return { error: "이메일과 비밀번호를 모두 입력해 주세요." };
  }
  if (!hasAllowlist()) {
    return {
      error:
        "허용 이메일 목록이 아직 설정되지 않았어요. .env 파일에 ALLOWED_EMAILS를 추가해 주세요.",
    };
  }
  if (!isEmailAllowed(email)) {
    return { error: "가입이 허용되지 않은 이메일이에요." };
  }
  return undefined;
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const { email, password } = readForm(formData);
  const invalid = validate(email, password);
  if (invalid) return invalid;

  if (password.length < MIN_PASSWORD_LENGTH) {
    return { error: `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상으로 정해 주세요.` };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password });

  if (error) {
    if (error.code === "user_already_exists") {
      return { error: "이미 가입된 이메일이에요. 로그인해 주세요." };
    }
    return { error: "회원가입에 실패했어요. 잠시 후 다시 시도해 주세요." };
  }
  // 이미 가입된 이메일이면 Supabase가 오류 대신 빈 계정 정보를 돌려줄 때가 있다.
  if (!data.session) {
    return { error: "이미 가입된 이메일이거나 가입을 마치지 못했어요. 로그인해 주세요." };
  }

  redirect("/check");
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const { email, password } = readForm(formData);
  const invalid = validate(email, password);
  if (invalid) {
    // 로그인 화면에서는 허용 목록 문구를 로그인에 맞게 바꾼다.
    return invalid.error === "가입이 허용되지 않은 이메일이에요."
      ? { error: "사용이 허용되지 않은 이메일이에요." }
      : invalid;
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: "이메일 또는 비밀번호가 맞지 않아요." };
  }

  redirect("/check");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
