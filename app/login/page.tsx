// 로그인 화면
import { signIn } from "@/app/auth/actions";
import { AuthForm } from "@/components/AuthForm";

export const metadata = { title: "로그인 | 원료체크 AI" };

export default function LoginPage() {
  return <AuthForm mode="login" action={signIn} />;
}
