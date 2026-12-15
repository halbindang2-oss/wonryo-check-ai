// 첫 주소(/)로 오면 배합 입력 화면으로 보낸다.
// 로그인하지 않았다면 proxy.ts가 다시 로그인 화면으로 보낸다.
import { redirect } from "next/navigation";

export default function Home() {
  redirect("/check");
}
