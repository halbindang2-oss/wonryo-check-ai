// 입력 중인 배합과 마지막 점검 결과를 브라우저 탭 안에만 잠시 보관한다.
// PRD 범위상 배합 저장 기능은 만들지 않으므로 서버에는 저장하지 않고, 탭을 닫으면 사라진다.

export const DRAFT_KEY = "wonryo:draft";
export const RESULT_KEY = "wonryo:lastResult";
export const PREDICTION_KEY = "wonryo:lastPrediction";

export function readSession(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeSession(key: string, value: unknown) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 공간이 막혀 있어도 앱은 계속 동작해야 한다.
  }
}
