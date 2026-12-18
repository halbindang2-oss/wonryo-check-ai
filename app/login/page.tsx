// 로그인 화면
import { signIn } from "@/app/auth/actions";
import { AuthForm } from "@/components/AuthForm";

export const metadata = { title: "로그인 | 씨씨피헬스 연구일지" };

export default function LoginPage() {
  return <AuthForm mode="login" action={signIn} />;
}
