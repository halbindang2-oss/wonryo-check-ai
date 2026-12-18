"use client";
// 결과 화면 오른쪽: AI 제형·맛 예측.
// 계산 결과는 바로 보여 주고, AI 예측은 서버에 따로 요청해 도착하면 채운다.
// 같은 배합의 예측은 탭 안에 잠시 보관해 새로고침할 때 다시 부르지 않는다.
import { useEffect, useRef, useState } from "react";
import { predictFormulation, type AnalyzeRequest, type PredictResponse } from "@/app/check/actions";
import type { Confidence, Severity } from "@/lib/prediction";
import { PREDICTION_KEY, readSession, writeSession } from "@/lib/session-store";

type Cached = { key: string; outcome: PredictResponse };

type State = { status: "loading" } | { status: "done"; outcome: PredictResponse };

const CONFIDENCE_STYLE: Record<Confidence, string> = {
  상: "bg-brand-600 text-white",
  중: "bg-sky-600 text-white",
  하: "bg-amber-500 text-white",
};

const SEVERITY_STYLE: Record<Severity, string> = {
  높음: "text-red-700",
  중간: "text-amber-700",
  낮음: "text-stone-500",
};

function readCache(key: string): PredictResponse | null {
  try {
    const raw = readSession(PREDICTION_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as Cached;
    return cached.key === key ? cached.outcome : null;
  } catch {
    return null;
  }
}

export function PredictionPanel({ request }: { request: AnalyzeRequest }) {
  const key = JSON.stringify(request);
  const [state, setState] = useState<State>(() => {
    const cached = readCache(key);
    return cached ? { status: "done", outcome: cached } : { status: "loading" };
  });
  const started = useRef(false);

  const run = () => {
    predictFormulation(request)
      .catch((): PredictResponse => ({ ok: false, error: "서버에 연결하지 못했어요. 다시 시도해 주세요." }))
      .then((outcome) => {
        if (outcome.ok) writeSession(PREDICTION_KEY, { key, outcome } satisfies Cached);
        setState({ status: "done", outcome });
      });
  };

  useEffect(() => {
    if (state.status !== "loading" || started.current) return;
    started.current = true;
    run();
    // 처음 한 번만 자동으로 요청한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 30초가 넘으면 "조금 더 걸리고 있어요" 안내로 바꾼다. (최대 약 60초 뒤 실패 안내)
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (state.status !== "loading") return;
    const timer = setTimeout(() => setSlow(true), 30_000);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [state.status]);

  const retry = () => {
    setState({ status: "loading" });
    run();
  };

  return (
    <div className="rounded-3xl border border-stone-200 bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-stone-900">AI 제형·맛 예측</h2>
        {state.status === "done" && state.outcome.ok && (
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${CONFIDENCE_STYLE[state.outcome.prediction.confidence]}`}
          >
            확신도 {state.outcome.prediction.confidence}
          </span>
        )}
      </div>

      {state.status === "loading" && (
        <p className="mt-4 animate-pulse text-sm text-stone-500">
          {slow
            ? "AI 응답이 평소보다 늦어요. 조금만 더 기다려 주세요. 왼쪽과 아래 결과는 먼저 보셔도 돼요."
            : "AI가 배합을 살펴보는 중이에요… (보통 10~30초)"}
        </p>
      )}

      {state.status === "done" && !state.outcome.ok && (
        <div className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          <p>{state.outcome.error}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-2 rounded-md border border-red-300 px-3 py-1 text-xs hover:bg-red-100"
          >
            다시 시도
          </button>
        </div>
      )}

      {state.status === "done" && state.outcome.ok && (
        <PredictionBody outcome={state.outcome} />
      )}
    </div>
  );
}

function PredictionBody({ outcome }: { outcome: Extract<PredictResponse, { ok: true }> }) {
  const p = outcome.prediction;
  return (
    <div className="mt-3 flex flex-col gap-4 text-sm">
      {p.confidence === "하" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 font-medium text-amber-800">
          확신도가 낮아요. 시제품으로 확인이 필요해요.
        </p>
      )}
      <div>
        <p className="text-xs text-stone-500">예상 제형</p>
        <p className="text-stone-800">{p.formulation}</p>
      </div>
      <div>
        <p className="text-xs text-stone-500">예상 맛</p>
        <p className="text-stone-800">{p.taste}</p>
      </div>
      {p.confidenceReason && (
        <p className="text-xs text-stone-500">확신도 이유: {p.confidenceReason}</p>
      )}

      {p.problems.length > 0 && (
        <div>
          <p className="text-xs text-stone-500">예상 문제점 (심각한 순, 최대 3개)</p>
          <ol className="mt-1 flex flex-col gap-1.5">
            {p.problems.map((x, i) => (
              <li key={i}>
                <span className={`font-medium ${SEVERITY_STYLE[x.severity]}`}>
                  {i + 1}. {x.title} ({x.severity})
                </span>
                <span className="block text-stone-700">{x.detail}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {p.sweetenerEffects.length > 0 && (
        <div>
          <p className="text-xs text-stone-500">당 감소·대체감미료로 생길 수 있는 변화</p>
          <ul className="mt-1 list-disc pl-5 text-stone-700">
            {p.sweetenerEffects.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      )}

      {p.basis.length > 0 && (
        <div>
          <p className="text-xs text-stone-500">근거 원료</p>
          <ul className="mt-1 flex flex-col gap-0.5 text-stone-700">
            {p.basis.map((b, i) => (
              <li key={i}>
                <strong>{b.ingredient}</strong> {b.ratio}% · {b.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {p.needsCheck.length > 0 && (
        <div className="rounded-lg bg-amber-50 px-3 py-2">
          <p className="text-xs font-medium text-amber-800">확인 필요</p>
          <ul className="mt-1 list-disc pl-5 text-amber-900">
            {p.needsCheck.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      )}

      {outcome.notices.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-amber-700">
          {outcome.notices.map((x, i) => (
            <li key={i}>⚠ {x}</li>
          ))}
        </ul>
      )}

      <p className="text-xs text-stone-400">
        AI 예측({outcome.model})은 참고용이에요. 최종 판단은 시제품과 사람이 해요.
      </p>
    </div>
  );
}
