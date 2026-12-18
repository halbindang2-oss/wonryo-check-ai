// 회원가입 화면
import { signUp } from "@/app/auth/actions";
import { AuthForm } from "@/components/AuthForm";

export const metadata = { title: "회원가입 | 씨씨피헬스 연구일지" };

export default function SignupPage() {
  return <AuthForm mode="signup" action={signUp} />;
}
