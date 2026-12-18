"use client";
// 회원가입·로그인 화면이 함께 쓰는 입력 양식.
import Link from "next/link";
import { useActionState } from "react";
import type { AuthState } from "@/app/auth/actions";

type Props = {
  mode: "login" | "signup";
  action: (prev: AuthState, formData: FormData) => Promise<AuthState>;
};

const TEXT = {
  login: {
    title: "로그인",
    submit: "로그인",
    pending: "로그인 중…",
    switchText: "아직 계정이 없나요?",
    switchLink: "회원가입",
    switchHref: "/signup",
    passwordHint: undefined,
  },
  signup: {
    title: "회원가입",
    submit: "가입하기",
    pending: "가입 중…",
    switchText: "이미 계정이 있나요?",
    switchLink: "로그인",
    switchHref: "/login",
    passwordHint: "6자 이상",
  },
} as const;

export function AuthForm({ mode, action }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const t = TEXT[mode];

  return (
    <main className="flex flex-1 items-center justify-center bg-cream-100 px-4 py-16">
      <div className="w-full max-w-sm rounded-3xl border border-cream-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="font-serif text-xl font-bold text-brand-700">씨씨피헬스 연구일지</p>
        <p className="mt-1 text-xs text-cream-700">건강을 설계하는 레시피</p>
        <h1 className="mt-4 text-2xl font-semibold text-stone-900">{t.title}</h1>

        <form action={formAction} className="mt-6 flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm text-stone-700">
            이메일
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              className="rounded-full border border-cream-200 px-4 py-2 text-stone-900 outline-none focus:border-brand-600"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-stone-700">
            <span>
              비밀번호
              {t.passwordHint && <span className="ml-1 text-stone-400">({t.passwordHint})</span>}
            </span>
            <input
              name="password"
              type="password"
              required
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              className="rounded-full border border-cream-200 px-4 py-2 text-stone-900 outline-none focus:border-brand-600"
            />
          </label>

          {state?.error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {state.error}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="mt-2 rounded-full bg-brand-700 px-4 py-2.5 font-medium text-white hover:bg-brand-800 disabled:opacity-60"
          >
            {pending ? t.pending : t.submit}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-stone-500">
          {t.switchText}{" "}
          <Link href={t.switchHref} className="font-medium text-brand-700 hover:underline">
            {t.switchLink}
          </Link>
        </p>
      </div>
    </main>
  );
}
