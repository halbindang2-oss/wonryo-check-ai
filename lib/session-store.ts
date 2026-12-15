// 입력 중인 배합과 마지막 점검 결과를 브라우저 탭 안에만 잠시 보관한다.
// 서버에는 저장하지 않고, 탭을 닫으면 사라진다. 남겨 둘 배합은 결과 화면의 "배합" 버튼으로 연구일지 폴더에 기록한다.

export const DRAFT_KEY = "wonryo:draft";
export const RESULT_KEY = "wonryo:lastResult";
export const PREDICTION_KEY = "wonryo:lastPrediction";
/** 마지막 점검 때 넣은 원료별 중량(g)과 제품 1개 중량 (연구일지에 쓴다) */
export const WEIGHTS_KEY = "wonryo:lastWeights";
export type LossSource = "완성량" | "직접 입력" | "예상";
export type SavedWeights = {
  weights: Record<string, number>;
  unitWeight: number | null;
  /** 로스율(%) */
  lossRate?: number | null;
  /** 로스율을 어디서 얻었는지: 실측 완성량, 직접 입력, 원료 규칙표 예상값 */
  lossSource?: LossSource | null;
  /** 예상값인데 분류 못 한 원료가 있어 실제보다 작을 수 있으면 true ("최소") */
  lossPartial?: boolean;
  /** 완성량(g) */
  yieldWeight?: number | null;
};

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
