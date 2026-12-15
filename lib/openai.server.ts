// OpenAI를 부르는 코드. 서버에서만 실행된다. (API 키가 브라우저로 가지 않게)
import "server-only";
import OpenAI from "openai";
import type { AnalysisResult } from "@/lib/calc";
import {
  buildUserPrompt,
  normalizePrediction,
  PREDICTION_SCHEMA,
  SYSTEM_PROMPT,
  type Prediction,
  type PredictionNotice,
} from "@/lib/prediction";

/** .env의 OPENAI_MODEL이 없으면 이 모델을 쓴다. */
const DEFAULT_MODEL = "gpt-5.4-mini";
const TIMEOUT_MS = 60_000;

export type PredictOutcome =
  | { ok: true; prediction: Prediction; notices: PredictionNotice[]; model: string }
  | { ok: false; error: string };

export async function predictWithAI(
  productName: string,
  analysis: AnalysisResult,
  foodCategory = "",
): Promise<PredictOutcome> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return { ok: false, error: "AI 키(OPENAI_API_KEY)가 설정되지 않아 예측할 수 없어요." };
  }
  const model = process.env.OPENAI_MODEL || DEFAULT_MODEL;
  const client = new OpenAI({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });

  try {
    const response = await client.responses.create({
      model,
      instructions: SYSTEM_PROMPT,
      input: buildUserPrompt(productName, analysis, foodCategory),
      text: {
        format: {
          type: "json_schema",
          name: "formulation_prediction",
          schema: PREDICTION_SCHEMA as unknown as Record<string, unknown>,
          strict: true,
        },
      },
    });

    let parsed: unknown;
    try {
      parsed = JSON.parse(response.output_text);
    } catch {
      return { ok: false, error: "AI 응답 형식이 맞지 않아 예측에 실패했어요. 다시 시도해 주세요." };
    }
    const normalized = normalizePrediction(parsed, analysis);
    if (!normalized) {
      return { ok: false, error: "AI 응답 형식이 맞지 않아 예측에 실패했어요. 다시 시도해 주세요." };
    }
    return { ok: true, ...normalized, model };
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      if (error.status === 401) return { ok: false, error: "AI 키가 올바르지 않아요. .env의 OPENAI_API_KEY를 확인해 주세요." };
      if (error.status === 429) return { ok: false, error: "AI 사용량 한도에 걸렸어요. 잠시 후 다시 시도해 주세요." };
    }
    if (error instanceof OpenAI.APIConnectionTimeoutError) {
      return { ok: false, error: "AI 응답이 너무 늦어요. 잠시 후 다시 시도해 주세요." };
    }
    return { ok: false, error: "AI 예측 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요." };
  }
}
