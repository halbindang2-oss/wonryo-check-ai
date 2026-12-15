// 자동 테스트(Vitest) 설정. 코드에서 쓰는 "@/..." 경로를 프로젝트 폴더로 연결한다.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["lib/**/*.test.ts"],
  },
});
