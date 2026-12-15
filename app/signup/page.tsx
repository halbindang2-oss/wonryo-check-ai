// 회원가입 화면
import { signUp } from "@/app/auth/actions";
import { AuthForm } from "@/components/AuthForm";

export const metadata = { title: "회원가입 | 원료체크 AI" };

export default function SignupPage() {
  return <AuthForm mode="signup" action={signUp} />;
}
