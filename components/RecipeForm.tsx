"use client";
// 배합 입력 화면: 제품 이름·형태와 원료(이름, 비율, 1kg당 단가)를 줄 단위로 입력한다.
// 기준표에 없는 원료는 100g당 영양값을 직접 넣는 칸이 열린다.
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { analyzeRecipe } from "@/app/check/actions";
import type { ProductType, RowInput } from "@/lib/calc";
import { FOOD_CATEGORIES, type FoodCategory } from "@/lib/product-type";
import {
  findIngredient,
  INGREDIENTS,
  NUTRIENT_KEYS,
  NUTRIENT_LABELS,
  type NutrientKey,
} from "@/lib/ingredients";
import {
  DRAFT_KEY,
  type LossSource,
  readSession,
  RESULT_KEY,
  type SavedWeights,
  WEIGHTS_KEY,
  writeSession,
} from "@/lib/session-store";
import {
  defaultProcess,
  estimateLoss,
  HANDLING_LOSS,
  HANDLING_NOTE,
  HEAT_LABELS,
  HEAT_NOTE,
  HEAT_PROCESSES,
  type HeatProcess,
} from "@/lib/loss-estimate";
// 공식 원물 전체 목록의 이름만 (영양값은 서버에서 계산)
import OFFICIAL_NAMES from "@/data/nutrition-names.json";

const squash = (s: string) => s.replace(/\s+/g, "").toLowerCase();
const OFFICIAL_LIST = OFFICIAL_NAMES as [string, number | null][];
/** 공식 이름 → 100g당 당류 (없으면 null) */
const OFFICIAL_SUGAR = new Map(OFFICIAL_LIST.map(([n, s]) => [squash(n), s]));

/** 당류 미리보기 문구. 값이 없으면 0이 아니라 "데이터 없음"으로 보여 준다. */
function sugarText(sugar: number | null | undefined) {
  return typeof sugar === "number" ? `당류 ${sugar}g/100g` : "당류 데이터 없음";
}

/** 공식 목록에서 입력한 글자가 들어간 이름을 최대 limit개 찾는다. (예: "도라지" → 도라지_뿌리_생것 …) */
function suggestOfficial(text: string, limit = 6): [string, number | null][] {
  const words = text.split(/[\s_,]+/).map(squash).filter(Boolean);
  if (words.length === 0) return [];
  return OFFICIAL_LIST.filter(([n]) => words.every((w) => squash(n).includes(w))).slice(0, limit);
}

// 원료마다 중량(g)을 넣으면 비율(%)은 중량 ÷ 전체 중량 × 100으로 자동 계산한다. (2026-12-15 사용자 요청)
type RowDraft = {
  id: number;
  name: string;
  /** 넣는 중량 (g) */
  weight: string;
  /** 예전 입력(비율 직접 입력)이 탭에 남아 있을 때만 쓴다. 불러올 때 중량으로 옮긴다. */
  ratio?: string;
  price: string;
  manual: Partial<Record<NutrientKey, string>>;
};

type Draft = {
  productName: string;
  productType: ProductType;
  claims?: string;
  /** 식품유형 (예: 액상차, 식육추출가공품). 고르지 않으면 빈 문자열 */
  foodCategory?: FoodCategory | "";
  /** 그 유형으로 만들 제품 (예: 사골곰탕). 로스율을 제품마다 따로 기억한다. */
  foodProduct?: string;
  /** 제품 1개 중량(g). 넣으면 1개당 원가를 보여 준다. */
  unitWeight?: string;
  /** 완성량(g): 추출·농축·여과 뒤 실제로 남는 양. 넣으면 로스율을 자동 계산한다. */
  yieldWeight?: string;
  /** 로스율(%) 직접 입력. 완성량을 넣으면 완성량으로 계산한 값을 쓴다. 둘 다 없으면 규칙표 예상값을 쓴다. */
  lossRate?: string;
  /** 예상 로스율 계산용 공정 (없으면 식품유형·제품으로 기본값) */
  heatProcess?: HeatProcess;
  /** 건더기를 제품에 남기는지 (없으면 기본값: 청은 남김, 나머지는 거름) */
  keepSolids?: boolean;
  rows: RowDraft[];
};

/** 제품(없으면 식품유형)별로 마지막에 쓴 로스율을 이 브라우저에 기억한다. 공정이 제품마다 달라서 제품별로 둔다. */
const LOSS_KEY = (category: string, product = "") =>
  `wonryo:lossRate:${category || "없음"}${product ? `/${product}` : ""}`;
function readSavedLoss(category: string, product = ""): string {
  try {
    return window.localStorage.getItem(LOSS_KEY(category, product)) ?? "";
  } catch {
    return "";
  }
}
function writeSavedLoss(category: string, value: string, product = "") {
  try {
    window.localStorage.setItem(LOSS_KEY(category, product), value);
  } catch {
    // 기억하지 못해도 계산은 계속한다.
  }
}

/** 사용자가 직접 추가한 제품 목록 (식품유형별, 이 브라우저에 기억) */
const CUSTOM_KEY = (category: string) => `wonryo:customProducts:${category}`;
function readCustomProducts(category: string): string[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(CUSTOM_KEY(category)) ?? "[]");
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}
function writeCustomProducts(category: string, list: string[]) {
  try {
    window.localStorage.setItem(CUSTOM_KEY(category), JSON.stringify(list));
  } catch {
    // 기억하지 못해도 이번 입력은 계속한다.
  }
}

/** 제품 이름, 그 밑에 식품유형과 그 유형으로 만들 제품을 고르는 칸 */
function FoodTypePicker({
  draft,
  update,
  inputClass,
}: {
  draft: Draft;
  update: (next: Draft) => void;
  inputClass: string;
}) {
  const category = draft.foodCategory ?? "";
  const [customs, setCustoms] = useState<string[]>(() => (category ? readCustomProducts(category) : []));
  const [adding, setAdding] = useState("");
  const info = FOOD_CATEGORIES.find((c) => c.name === category);
  const products = info ? [...info.products, ...customs.filter((c) => !(info.products as readonly string[]).includes(c))] : [];

  // 유형이나 제품을 바꾸면 그 제품에 기억해 둔 로스율을 불러온다. (완성량을 넣어 둔 경우는 그대로)
  const lossFor = (cat: string, product: string) =>
    draft.yieldWeight?.trim() ? draft.lossRate : readSavedLoss(cat, product) || (product ? "" : draft.lossRate);

  const chooseCategory = (name: FoodCategory | "") => {
    setCustoms(name ? readCustomProducts(name) : []);
    // 액체 제품 유형을 고르면 무당·저당 기준을 100ml(음료)로 맞춘다. 건강식품은 그대로 둔다.
    const liquid = name !== "" && draft.productType === "food";
    update({
      ...draft,
      foodCategory: name,
      foodProduct: "",
      productType: liquid ? "beverage" : draft.productType,
      lossRate: lossFor(name, ""),
      // 유형·제품이 바뀌면 공정도 그 기본값으로 되돌린다.
      heatProcess: undefined,
      keepSolids: undefined,
    });
  };
  const chooseProduct = (product: string) => {
    const next = draft.foodProduct === product ? "" : product;
    update({
      ...draft,
      foodProduct: next,
      heatProcess: undefined,
      keepSolids: undefined,
      // 제품 이름이 비어 있으면 고른 제품 이름으로 채운다.
      productName: draft.productName.trim() ? draft.productName : next,
      lossRate: lossFor(category, next),
    });
  };
  const addProduct = () => {
    const name = adding.trim().slice(0, 30);
    if (!name || !category) return;
    const list = customs.includes(name) ? customs : [...customs, name];
    setCustoms(list);
    writeCustomProducts(category, list);
    setAdding("");
    chooseProduct(name);
  };
  const removeCustom = (name: string) => {
    const list = customs.filter((c) => c !== name);
    setCustoms(list);
    writeCustomProducts(category, list);
    if (draft.foodProduct === name) update({ ...draft, foodProduct: "" });
  };

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm text-stone-700">
        제품 이름
        <input
          value={draft.productName}
          onChange={(e) => update({ ...draft, productName: e.target.value })}
          placeholder="예: 무당 도라지 배즙"
          className={inputClass}
        />
      </label>
      <fieldset className="flex flex-col gap-2 text-sm text-stone-700">
        <legend className="mb-1">
          식품유형 <span className="text-stone-400">(선택)</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {[{ name: "" as const }, ...FOOD_CATEGORIES].map((c) => {
            const selected = category === c.name;
            return (
              <button
                key={c.name || "none"}
                type="button"
                aria-pressed={selected}
                onClick={() => chooseCategory(c.name)}
                className={`rounded-lg border px-4 py-2 ${
                  selected ? "border-brand-600 bg-brand-50 font-medium text-brand-800" : "border-stone-300"
                }`}
              >
                {c.name || "정하지 않음"}
              </button>
            );
          })}
        </div>
        {info && (
          <div className="rounded-lg bg-stone-50 p-3">
            <p className="text-xs text-stone-500">
              {info.hint}. 만들 제품을 고르면 로스율을 제품마다 따로 기억해요. 액체 제품이면 무당·저당은 100ml 기준이에요.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {products.map((product) => {
                const selected = draft.foodProduct === product;
                const custom = customs.includes(product) && !(info.products as readonly string[]).includes(product);
                const savedLoss = readSavedLoss(category, product);
                return (
                  <span key={product} className="inline-flex items-center">
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => chooseProduct(product)}
                      className={`rounded-full border px-3 py-1 text-xs ${
                        selected
                          ? "border-brand-600 bg-brand-600 text-white"
                          : "border-stone-300 bg-white text-stone-700 hover:bg-brand-50"
                      }`}
                    >
                      {product}
                      {savedLoss && <span className={selected ? "text-brand-100" : "text-stone-400"}> · 로스 {savedLoss}%</span>}
                    </button>
                    {custom && (
                      <button
                        type="button"
                        onClick={() => removeCustom(product)}
                        aria-label={`${product} 목록에서 빼기`}
                        className="ml-0.5 text-xs text-stone-400 hover:text-red-600"
                      >
                        ✕
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
            <div className="mt-2 flex items-center gap-1">
              <input
                aria-label="제품 직접 추가"
                value={adding}
                onChange={(e) => setAdding(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addProduct();
                  }
                }}
                placeholder="목록에 없는 제품 추가"
                className="w-44 rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-900"
              />
              <button type="button" onClick={addProduct} className="rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-700 hover:bg-stone-100">
                + 추가
              </button>
            </div>
          </div>
        )}
      </fieldset>
    </div>
  );
}

const emptyRow = (id: number): RowDraft => ({ id, name: "", weight: "", price: "", manual: {} });

const EMPTY_DRAFT: Draft = {
  productName: "",
  productType: "food",
  claims: "",
  rows: [emptyRow(1), emptyRow(2), emptyRow(3)],
};

/** 예전 입력(비율 %)은 100g 배합으로 보고 같은 숫자를 중량(g)으로 옮긴다. */
function migrateDraft(draft: Draft): Draft {
  return {
    ...draft,
    rows: draft.rows.map((r) => ({ ...r, weight: r.weight ?? r.ratio ?? "", ratio: undefined })),
  };
}

function toNumber(text: string): number | null {
  if (text.trim() === "") return null;
  const value = Number(text.replace(/,/g, ""));
  return Number.isFinite(value) ? value : null;
}

const noopSubscribe = () => () => {};

/** 탭에 남아 있는 입력값을 읽은 뒤에 양식을 그린다. (서버에서는 빈 자리만 그림) */
export function RecipeForm() {
  const saved = useSyncExternalStore(
    noopSubscribe,
    () => readSession(DRAFT_KEY) ?? "",
    () => undefined,
  );
  if (saved === undefined) {
    return <p className="text-sm text-stone-400">입력 양식을 불러오는 중…</p>;
  }
  let initial = EMPTY_DRAFT;
  try {
    if (saved) initial = migrateDraft(JSON.parse(saved) as Draft);
  } catch {
    initial = EMPTY_DRAFT;
  }
  return <RecipeFormInner initial={initial} />;
}

function RecipeFormInner({ initial }: { initial: Draft }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const update = (next: Draft) => {
    setDraft(next);
    writeSession(DRAFT_KEY, next);
  };
  const updateRow = (id: number, patch: Partial<RowDraft>) =>
    update({ ...draft, rows: draft.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const addRow = () => {
    const id = Math.max(0, ...draft.rows.map((r) => r.id)) + 1;
    update({ ...draft, rows: [...draft.rows, emptyRow(id)] });
  };
  const removeRow = (id: number) =>
    update({ ...draft, rows: draft.rows.filter((r) => r.id !== id) });

  const filledRows = draft.rows.filter((r) => r.name.trim() || r.weight.trim());
  // 전체 중량과 자동 비율
  const totalWeight = filledRows.reduce((acc, r) => {
    const w = toNumber(r.weight);
    return acc + (w !== null && w > 0 ? w : 0);
  }, 0);
  const ratioOf = (r: RowDraft): number | null => {
    const w = toNumber(r.weight);
    if (w === null || w <= 0 || totalWeight <= 0) return null;
    return (w / totalWeight) * 100;
  };
  const badWeight = filledRows.some((r) => {
    const w = toNumber(r.weight);
    return w === null || w <= 0;
  });
  const fmt = (v: number, digits = 2) => Math.round(v * 10 ** digits) / 10 ** digits;

  // 예상 당: 원료 100g당 당류 × 비율(%) ÷ 100 = 이 원료가 제품 100g(음료는 100ml)에 보태는 당류(g)
  // 값이 없는 원료는 0으로 치지 않고 "데이터 없음"으로 남긴다.
  const sugarOf = (row: RowDraft): number | null => {
    const name = row.name.trim();
    if (!name) return null;
    const found = findIngredient(name);
    if (found) return found.per100g.sugars;
    const official = OFFICIAL_SUGAR.get(squash(name));
    if (official !== undefined) return official;
    return toNumber(row.manual.sugars ?? "");
  };
  const sugarRows = filledRows
    .filter((r) => r.name.trim() && ratioOf(r) !== null)
    .map((r) => {
      const sugar = sugarOf(r);
      return { id: r.id, contribution: sugar === null ? null : (sugar * (ratioOf(r) ?? 0)) / 100 };
    });
  const sugarById = new Map(sugarRows.map((s) => [s.id, s.contribution]));
  const sugarTotal = Math.round(sugarRows.reduce((a, s) => a + (s.contribution ?? 0), 0) * 100) / 100;
  const sugarMissing = sugarRows.some((s) => s.contribution === null);
  const sugarUnit = draft.productType === "beverage" ? "100ml" : "100g";

  // 원가: 원료 원가 = 중량(g) × 1kg당 단가 ÷ 1000. 단가가 빠진 원료는 0원으로 치지 않고 "최소"로 표시한다.
  const costRows = filledRows.filter((r) => r.name.trim() && ratioOf(r) !== null);
  const pricedCost = costRows.reduce((acc, r) => {
    const price = toNumber(r.price);
    return price !== null && price >= 0 ? acc + ((toNumber(r.weight) ?? 0) * price) / 1000 : acc;
  }, 0);
  const missingPriceRows = costRows.filter((r) => {
    const price = toNumber(r.price);
    return price === null || price < 0;
  });
  const anyPrice = missingPriceRows.length < costRows.length;
  const batchCost = pricedCost;
  const costPerKg = totalWeight > 0 ? (batchCost / totalWeight) * 1000 : 0;

  // 로스율 우선순위: ① 완성량(실측) ② 직접 넣은 로스율 ③ 원료 규칙표로 계산한 예상 로스율
  const process = defaultProcess(draft.foodCategory ?? "", draft.foodProduct ?? "", draft.productName);
  const heat = draft.heatProcess ?? process.heat;
  const keepSolids = draft.keepSolids ?? process.keepSolids;
  const estimate = estimateLoss(
    costRows.map((r) => ({ name: r.name, weight: toNumber(r.weight) ?? 0 })),
    { heat, keepSolids },
  );
  const yieldWeight = toNumber(draft.yieldWeight ?? "");
  const yieldOk = yieldWeight !== null && yieldWeight > 0 && totalWeight > 0 && yieldWeight <= totalWeight;
  const typedLoss = toNumber(draft.lossRate ?? "");
  const typedOk = typedLoss !== null && typedLoss >= 0 && typedLoss < 100;
  const lossSource: LossSource | null = yieldOk ? "완성량" : typedOk ? "직접 입력" : estimate ? "예상" : null;
  const lossPct: number | null =
    lossSource === "완성량"
      ? ((totalWeight - (yieldWeight ?? 0)) / totalWeight) * 100
      : lossSource === "직접 입력"
        ? typedLoss
        : lossSource === "예상"
          ? estimate!.rate
          : null;
  const keep = 1 - (lossPct ?? 0) / 100;
  // 완성품 기준 원가: 투입한 원가가 줄어든 완성량에 나뉜다.
  const finishedPerKg = keep > 0 ? costPerKg / keep : costPerKg;
  const unitWeight = toNumber(draft.unitWeight ?? "");
  const unitCost = unitWeight !== null && unitWeight > 0 && totalWeight > 0 ? (finishedPerKg * unitWeight) / 1000 : null;
  // 만들어질 개수 = 완성량 ÷ 제품 1개 중량 (완성량 = 실측값, 없으면 투입 중량 × (1 − 로스율)). 끝수는 버린다.
  const finishedWeight = yieldOk ? (yieldWeight ?? 0) : totalWeight * keep;
  const unitCount =
    unitWeight !== null && unitWeight > 0 && finishedWeight > 0 ? Math.floor(finishedWeight / unitWeight + 1e-9) : null;
  const lossLabel = lossSource === "완성량" ? "실측 완성량" : lossSource === "예상" ? "예상 로스율" : lossSource === "직접 입력" ? "직접 넣은 로스율" : "";
  // 예상 로스율인데 분류 못 한 원료가 있으면 실제 완성량은 더 적을 수 있다.
  const estimatePartialPrefix = lossSource === "예상" && estimate?.partial ? "최대 " : "";
  // 빠지는 양(g) = 투입 중량 − 완성량
  const lossWeight = totalWeight - finishedWeight;
  // 로스율을 직접 넣으면 그 값을 바로 쓴다. (실측 완성량이 남아 있으면 지워서 직접 넣은 값이 이기게)
  const setLossRate = (value: string) => {
    update({ ...draft, lossRate: value, yieldWeight: "" });
    writeSavedLoss(draft.foodCategory ?? "", value, draft.foodProduct ?? "");
  };
  // 완성량(실측)을 넣으면 로스율을 계산해 이 제품의 값으로도 기억한다.
  const setYield = (value: string) => {
    const y = toNumber(value);
    const computed =
      y !== null && y > 0 && totalWeight > 0 && y <= totalWeight
        ? String(fmt(((totalWeight - y) / totalWeight) * 100, 1))
        : draft.lossRate ?? "";
    if (computed !== (draft.lossRate ?? "")) writeSavedLoss(draft.foodCategory ?? "", computed, draft.foodProduct ?? "");
    update({ ...draft, yieldWeight: value, lossRate: computed });
  };
  // 로스 중량(g)을 넣으면 완성량 = 투입 − 로스 중량으로 보고 실측처럼 계산한다.
  const setLossWeight = (value: string) => {
    if (value.trim() === "") return setYield("");
    const w = toNumber(value);
    setYield(w === null ? value : String(fmt(totalWeight - w)));
  };
  const won = (v: number) => `${Math.round(v).toLocaleString("ko-KR")}원`;
  const costPrefix = missingPriceRows.length > 0 ? "최소 " : "";

  const submit = () => {
    setError(null);
    if (filledRows.length === 0) {
      setError("원료를 하나 이상 넣어 주세요.");
      return;
    }
    if (badWeight) {
      setError("중량은 0보다 큰 숫자(g)로 모두 입력해 주세요.");
      return;
    }
    const rows: RowInput[] = filledRows.map((r) => {
      const manual: RowInput["manual"] = {};
      for (const key of NUTRIENT_KEYS) manual[key] = toNumber(r.manual[key] ?? "");
      return {
        name: r.name.trim(),
        // 서버 계산은 비율(%)로 한다. 중량에서 자동 계산한 비율을 보낸다.
        ratio: fmt(ratioOf(r) ?? NaN, 4),
        pricePerKg: toNumber(r.price),
        manual,
      };
    });
    startTransition(async () => {
      let response: Awaited<ReturnType<typeof analyzeRecipe>>;
      try {
        response = await analyzeRecipe({
          productName: draft.productName,
          productType: draft.productType,
          foodCategory: draft.foodCategory ?? "",
          foodProduct: draft.foodProduct ?? "",
          claims: draft.claims ?? "",
          rows,
        });
      } catch {
        // 인터넷이 끊기거나 서버가 응답하지 않을 때. 입력한 배합은 그대로 남는다.
        setError("서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요. 입력한 배합은 그대로 있어요.");
        return;
      }
      if (!response.ok) {
        setError(response.error);
        return;
      }
      writeSession(RESULT_KEY, response);
      // 연구일지에 실제 중량을 남기려고 원료별 중량도 함께 둔다.
      const weights: SavedWeights = {
        weights: Object.fromEntries(
          response.result.rows.map((row, i) => [row.name, toNumber(filledRows[i]?.weight ?? "") ?? 0]),
        ),
        unitWeight: toNumber(draft.unitWeight ?? ""),
        lossRate: lossPct,
        lossSource,
        lossPartial: lossSource === "예상" ? estimate?.partial ?? false : false,
        yieldWeight: yieldOk ? yieldWeight : null,
      };
      writeSession(WEIGHTS_KEY, weights);
      router.push("/result");
    });
  };

  const inputClass =
    "w-full rounded-full border border-cream-200 bg-white px-4 py-2 text-stone-900 outline-none focus:border-brand-600";

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* 위: 식품유형, 제품 이름과 형태 */}
      <section className="grid gap-4 rounded-3xl border border-stone-200 bg-white p-4 sm:grid-cols-[2fr_1fr] sm:p-5">
        {/* 왼쪽: 제품 이름, 그 밑에 식품유형과 만들 제품 */}
        <FoodTypePicker draft={draft} update={update} inputClass={inputClass} />
        <fieldset className="flex flex-col gap-1 text-sm text-stone-700">
          <legend className="mb-1">제품 형태</legend>
          <div className="flex gap-2">
            {(
              [
                ["food", "일반 식품", "100g 기준"],
                ["health", "건강식품", "100g 기준"],
                ["beverage", "음료", "100ml 기준"],
              ] as const
            ).map(([value, label, unit]) => (
              <label
                key={value}
                className={`flex-1 cursor-pointer rounded-lg border px-2 py-2 text-center text-xs sm:px-3 sm:text-sm ${
                  draft.productType === value
                    ? "border-brand-600 bg-brand-50 text-brand-800"
                    : "border-stone-300"
                }`}
              >
                <input
                  type="radio"
                  name="productType"
                  value={value}
                  checked={draft.productType === value}
                  onChange={() => update({ ...draft, productType: value })}
                  className="sr-only"
                />
                {label}
                <span className="block text-[11px] text-stone-500 sm:inline sm:text-sm sm:text-current"> ({unit})</span>
              </label>
            ))}
          </div>
          {draft.productType === "health" && (
            <p className="mt-1 text-xs text-stone-500">
              식약처 인정을 받은 건강기능식품이 아니면 법적으로 일반식품이라, 일반 식품 기준으로 점검해요.
            </p>
          )}
        </fieldset>
        <label className="flex flex-col gap-1 text-sm text-stone-700 sm:col-span-2">
          <span>
            포장에 쓸 강조 문구 <span className="text-stone-400">(선택)</span>
          </span>
          <input
            value={draft.claims ?? ""}
            onChange={(e) => update({ ...draft, claims: e.target.value })}
            placeholder="예: 무당, 제로슈거, 단백질 10g"
            className={inputClass}
          />
          <span className="text-xs text-stone-400">
            무당·저당·무가당 같은 표시나 질병 관련 표현을 쓸 수 있는지 점검해요.
          </span>
        </label>
      </section>

      {/* 가운데: 원료 표 */}
      <section className="rounded-3xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="mb-3 hidden gap-2 text-xs font-medium text-stone-500 sm:grid sm:grid-cols-[minmax(8rem,1fr)_5rem_5.5rem_4rem_7rem_2rem]">
          <span>원료 이름</span>
          <span>중량 (g)</span>
          <span className="text-right">예상 당 (제품 {sugarUnit}당)</span>
          <span className="text-right">비율 (자동)</span>
          <span>1kg당 단가 (원)</span>
          <span />
        </div>
        <datalist id="ingredient-names">
          {INGREDIENTS.map((item) => (
            <option key={item.id} value={item.name} />
          ))}
          {OFFICIAL_LIST.map(([name]) => (
            <option key={`o-${name}`} value={name} />
          ))}
        </datalist>

        <div className="flex flex-col gap-3">
          {draft.rows.map((row) => {
            const found = row.name.trim() ? findIngredient(row.name) : undefined;
            const isOfficial = !found && row.name.trim() !== "" && OFFICIAL_SUGAR.has(squash(row.name));
            const needsManual = row.name.trim() !== "" && !found && !isOfficial;
            const suggestions = needsManual ? suggestOfficial(row.name) : [];
            return (
              <div key={row.id} className="flex flex-col gap-2">
                {/* 핸드폰(좁은 화면): 1줄 원료 이름·중량·삭제, 2줄 예상 당·비율·단가. 넓은 화면: 한 줄 */}
                <div className="grid grid-cols-6 items-center gap-2 sm:grid-cols-[minmax(8rem,1fr)_5rem_5.5rem_4rem_7rem_2rem]">
                  <input
                    aria-label="원료 이름"
                    list="ingredient-names"
                    value={row.name}
                    onChange={(e) => updateRow(row.id, { name: e.target.value })}
                    placeholder="예: 에리스리톨"
                    className={`${inputClass} order-1 col-span-3 sm:order-none sm:col-span-1`}
                  />
                  <input
                    aria-label="중량"
                    inputMode="decimal"
                    value={row.weight}
                    onChange={(e) => updateRow(row.id, { weight: e.target.value })}
                    placeholder="g"
                    className={`${inputClass} order-2 col-span-2 sm:order-none sm:col-span-1`}
                  />
                  <span aria-label="예상 당" className="order-4 col-span-2 text-sm sm:order-none sm:col-span-1 sm:text-right">
                    <span className="mr-1 text-xs text-stone-400 sm:hidden">예상 당</span>
                    {!sugarById.has(row.id) ? (
                      <span className="text-stone-300">-</span>
                    ) : sugarById.get(row.id) === null ? (
                      <span className="text-xs text-amber-700">데이터 없음</span>
                    ) : (
                      <span className="font-medium text-stone-800">
                        {Math.round((sugarById.get(row.id) ?? 0) * 100) / 100} g
                      </span>
                    )}
                  </span>
                  <span aria-label="비율" className="order-5 col-span-1 text-right text-sm text-stone-600 sm:order-none">
                    {ratioOf(row) === null ? <span className="text-stone-300">-</span> : `${fmt(ratioOf(row) ?? 0, 3)}%`}
                  </span>
                  <input
                    aria-label="1kg당 단가"
                    inputMode="numeric"
                    value={row.price}
                    onChange={(e) => updateRow(row.id, { price: e.target.value })}
                    placeholder="kg당 단가"
                    className={`${inputClass} order-6 col-span-3 sm:order-none sm:col-span-1`}
                  />
                  <button
                    type="button"
                    onClick={() => removeRow(row.id)}
                    aria-label="이 줄 삭제"
                    className="order-3 h-10 rounded-lg text-stone-400 hover:bg-stone-100 hover:text-red-600 sm:order-none"
                  >
                    ✕
                  </button>
                </div>
                {found && (
                  <p className="pl-1 text-xs text-brand-700">
                    기준표 원료: {found.name} · {sugarText(found.per100g.sugars)}
                    {found.source.type === "예상값" && <span className="text-amber-700"> (예상값)</span>}
                    {found.isSweetener && " · 대체감미료"}
                    {found.note && <span className="hidden text-stone-500 sm:inline"> · {found.note}</span>}
                  </p>
                )}
                {isOfficial && (
                  <p className="pl-1 text-xs text-brand-700">
                    공식 원물 목록(농촌진흥청·식약처): {row.name.trim()} · {sugarText(OFFICIAL_SUGAR.get(squash(row.name)))}
                  </p>
                )}
                {suggestions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pl-1 text-xs">
                    <span className="text-stone-500">공식 목록에 이런 원물이 있어요:</span>
                    {suggestions.map(([name, sugar]) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => updateRow(row.id, { name })}
                        className="rounded-full border border-brand-300 px-2 py-0.5 text-brand-800 hover:bg-brand-50"
                      >
                        {name} <span className="text-stone-500">({sugarText(sugar)})</span>
                      </button>
                    ))}
                  </div>
                )}
                {needsManual && (
                  <div className="rounded-lg bg-amber-50 p-3">
                    <p className="mb-2 text-xs text-amber-800">
                      기준표에 없는 원료예요. 원료 규격서의 100g당 값을 넣어 주세요. 빈칸은 0이 아니라
                      &quot;데이터 없음&quot;으로 처리해요.
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {NUTRIENT_KEYS.map((key) => (
                        <label key={key} className="flex flex-col gap-1 text-xs text-stone-600">
                          {NUTRIENT_LABELS[key].label} ({NUTRIENT_LABELS[key].unit})
                          <input
                            inputMode="decimal"
                            value={row.manual[key] ?? ""}
                            onChange={(e) =>
                              updateRow(row.id, { manual: { ...row.manual, [key]: e.target.value } })
                            }
                            className="rounded-md border border-stone-300 bg-white px-2 py-1 text-sm text-stone-900"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={addRow}
          className="mt-4 rounded-lg border border-dashed border-stone-300 px-4 py-2 text-sm text-stone-600 hover:bg-stone-50"
        >
          + 원료 줄 추가
        </button>

        {/* 원료 밑: 내 배합의 원가와 로스율 (단가를 넣은 만큼 자동 계산, 로스율은 단가 없이도 나온다) */}
        {costRows.length > 0 && (
          <div className="mt-5 rounded-xl bg-stone-50 p-4">
            <h3 className="text-sm font-semibold text-stone-800">내 배합 원가 · 로스율</h3>
            <div className="mt-2 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div>
                <p className="text-xs text-stone-500">배합 전체 (투입 {fmt(totalWeight, 3)} g)</p>
                <p className="text-lg font-semibold text-stone-900">
                  {anyPrice ? `${costPrefix}${won(batchCost)}` : <span className="text-sm font-normal text-amber-700">계산 보류 (단가 없음)</span>}
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500">완성품 1kg당{lossPct ? " (로스 반영)" : ""}</p>
                <p className="text-lg font-semibold text-stone-900">
                  {anyPrice ? `${costPrefix}${won(finishedPerKg)}` : <span className="text-sm font-normal text-amber-700">계산 보류</span>}
                </p>
                {anyPrice && lossPct ? <p className="text-xs text-stone-400">투입 1kg당 {won(costPerKg)}</p> : null}
              </div>
              {/* 로스율: 제품 1개 원가 왼쪽. 완성량(실측) > 직접 입력 > 규칙표 예상 */}
              <div>
                <p className="text-xs text-stone-500">로스율</p>
                {/* 큰 숫자: 지금 계산에 쓰는 로스율과 그 출처 (실측 > 직접 입력 > 규칙표 예상) */}
                {lossPct !== null && (
                  <p className="text-lg font-semibold text-stone-900">
                    {lossSource === "예상" && estimate?.partial ? "최소 " : ""}
                    {fmt(lossPct, 1)}%{" "}
                    <span
                      className={`text-xs font-normal ${
                        lossSource === "완성량" ? "text-brand-700" : lossSource === "직접 입력" ? "text-violet-700" : "text-blue-700"
                      }`}
                    >
                      {lossSource === "완성량" ? "실측" : lossSource === "직접 입력" ? "직접 입력" : "예상 (규칙표)"}
                    </span>
                  </p>
                )}
                {/* 세 칸은 서로 연결: 하나를 넣으면 나머지가 그에 맞춰 계산된다 */}
                <div className="mt-1 flex flex-col gap-1 text-xs text-stone-500">
                  <label className="flex items-center gap-1">
                    <span className="w-12 shrink-0">직접 입력</span>
                    <input
                      aria-label="로스율 직접 입력"
                      inputMode="decimal"
                      value={draft.lossRate ?? ""}
                      onChange={(e) => setLossRate(e.target.value)}
                      placeholder="로스율"
                      className="w-20 rounded border border-stone-300 bg-white px-1.5 py-0.5 text-sm text-stone-900"
                    />
                    %
                  </label>
                  <label className="flex items-center gap-1">
                    <span className="w-12 shrink-0">로스 중량</span>
                    <input
                      aria-label="로스 중량"
                      inputMode="decimal"
                      value={yieldOk ? String(fmt(totalWeight - (yieldWeight ?? 0))) : ""}
                      onChange={(e) => setLossWeight(e.target.value)}
                      placeholder={lossPct !== null ? fmt(lossWeight, 0).toString() : "g"}
                      className="w-20 rounded border border-stone-300 bg-white px-1.5 py-0.5 text-sm text-stone-900"
                    />
                    g
                  </label>
                  <label className="flex items-center gap-1">
                    <span className="w-12 shrink-0">완성량</span>
                    <input
                      aria-label="완성량"
                      inputMode="decimal"
                      value={draft.yieldWeight ?? ""}
                      onChange={(e) => setYield(e.target.value)}
                      placeholder={lossPct !== null ? fmt(finishedWeight, 0).toString() : "g"}
                      className="w-20 rounded border border-stone-300 bg-white px-1.5 py-0.5 text-sm text-stone-900"
                    />
                    g
                  </label>
                </div>
                {lossPct !== null && (
                  <p className="mt-1 text-xs text-stone-400">
                    투입 {fmt(totalWeight, 3)}g − 로스 {estimatePartialPrefix}
                    {fmt(lossWeight, 0)}g = 완성 {fmt(finishedWeight, 0)}g
                  </p>
                )}
                {lossSource !== "예상" && estimate && (
                  <p className="text-xs text-stone-400">규칙표 예상: {estimate.partial ? "최소 " : ""}{fmt(estimate.rate, 1)}%</p>
                )}
                {yieldWeight !== null && !yieldOk && (
                  <p className="text-xs text-amber-700">완성량은 0보다 크고 투입 중량({fmt(totalWeight, 3)}g) 이하로 넣어 주세요.</p>
                )}
              </div>
              <div>
                <label className="flex items-center gap-1 text-xs text-stone-500">
                  제품 1개
                  <input
                    aria-label="제품 1개 중량"
                    inputMode="decimal"
                    value={draft.unitWeight ?? ""}
                    onChange={(e) => update({ ...draft, unitWeight: e.target.value })}
                    placeholder="중량"
                    className="w-16 rounded border border-stone-300 bg-white px-1.5 py-0.5 text-xs text-stone-900"
                  />
                  g당
                </label>
                <p className="text-lg font-semibold text-stone-900">
                  {!anyPrice ? (
                    <span className="text-sm font-normal text-amber-700">원가 계산 보류</span>
                  ) : unitCost === null ? (
                    <span className="text-sm font-normal text-stone-400">1개 중량을 넣으면 나와요</span>
                  ) : (
                    `${costPrefix}${won(unitCost)}`
                  )}
                </p>
                {/* 로스율로 줄어든 완성량 기준으로 몇 개가 만들어지는지 */}
                {unitCount !== null && (
                  <div className="mt-1 rounded-md bg-white px-2 py-1">
                    <p className={`text-sm font-semibold ${unitCount === 0 ? "text-amber-700" : "text-brand-800"}`}>
                      {unitCount === 0 ? "1개도 안 나와요" : `약 ${unitCount.toLocaleString("ko-KR")}개 생산`}
                    </p>
                    <p className="text-xs text-stone-500">
                      완성량 {estimatePartialPrefix}
                      {fmt(finishedWeight, 0)}g ÷ {fmt(unitWeight ?? 0)}g
                    </p>
                    <p className="text-xs text-stone-400">{lossPct === null ? "로스율 없이 투입 기준" : `${lossLabel} 기준`}</p>
                  </div>
                )}
              </div>
            </div>
            {!anyPrice && (
              <p className="mt-2 text-xs text-amber-700">1kg당 단가를 넣은 원료가 없어 원가는 계산 보류예요. 단가를 넣으면 바로 계산돼요.</p>
            )}
            {anyPrice && missingPriceRows.length > 0 && (
              <p className="mt-2 text-xs text-amber-700">
                단가를 넣지 않은 원료({missingPriceRows.map((r) => r.name.trim()).join(", ")})는 빠져 있어서 실제 원가는 더 높아요.
              </p>
            )}

            {/* 예상 로스율 근거: 공정 고르기 + 원료별 손실 */}
            {estimate && (
              <details className="mt-3 rounded-lg border border-blue-100 bg-white p-3" open={!yieldOk && !typedOk}>
                <summary className="cursor-pointer text-xs font-medium text-blue-800">
                  예상 로스율 근거 보기 · 공정 바꾸기 ({estimate.partial ? "최소 " : ""}
                  {fmt(estimate.rate, 1)}%)
                </summary>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-stone-700">
                  <span className="text-stone-500">가열</span>
                  {HEAT_PROCESSES.map((h) => (
                    <button
                      key={h}
                      type="button"
                      aria-pressed={heat === h}
                      onClick={() => update({ ...draft, heatProcess: h })}
                      className={`rounded-full border px-2.5 py-0.5 ${heat === h ? "border-blue-600 bg-blue-600 text-white" : "border-stone-300 bg-white"}`}
                    >
                      {HEAT_LABELS[h]}
                    </button>
                  ))}
                  <span className="ml-2 text-stone-500">건더기</span>
                  {[false, true].map((k) => (
                    <button
                      key={String(k)}
                      type="button"
                      aria-pressed={keepSolids === k}
                      onClick={() => update({ ...draft, keepSolids: k })}
                      className={`rounded-full border px-2.5 py-0.5 ${keepSolids === k ? "border-blue-600 bg-blue-600 text-white" : "border-stone-300 bg-white"}`}
                    >
                      {k ? "제품에 남김" : "걸러 냄"}
                    </button>
                  ))}
                </div>
                <table className="mt-2 w-full text-xs">
                  <thead className="text-stone-500">
                    <tr>
                      <th className="py-1 text-left font-normal">원료</th>
                      <th className="py-1 text-right font-normal">중량</th>
                      <th className="py-1 pl-2 text-left font-normal">특성</th>
                      <th className="whitespace-nowrap py-1 text-right font-normal">빠지는 양</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estimate.rows.map((row, i) => (
                      <tr key={`${row.name}-${i}`} className="border-t border-stone-100 align-top">
                        <td className="whitespace-nowrap py-1 pr-2 text-stone-800">{row.name}</td>
                        <td className="whitespace-nowrap py-1 text-right text-stone-600">{fmt(row.weight)} g</td>
                        <td className="py-1 pl-2 text-stone-500">
                          {row.group ? (
                            <>
                              <span className="font-medium text-stone-700">{row.group.label}</span> ·{" "}
                              {keepSolids && row.lossWeight === 0 && ["dried", "fresh", "meat"].includes(row.group.id)
                                ? "건더기째 제품에 들어가서 빠지는 양이 없어요."
                                : row.group.note}
                            </>
                          ) : (
                            <span className="text-blue-700">분류 못 함: 계산에서 뺐어요. 이름을 &quot;말린 ○○&quot;처럼 바꾸거나 로스율을 직접 넣어 주세요.</span>
                          )}
                        </td>
                        <td className="py-1 text-right text-stone-800">
                          {row.lossWeight === null ? <span className="text-blue-700">데이터 없음</span> : `${fmt(row.lossWeight, 1)} g`}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-stone-100">
                      <td className="py-1 text-stone-800" colSpan={3}>
                        솥·용기 잔량 <span className="text-stone-500">· {HANDLING_NOTE} (전체의 {HANDLING_LOSS}%)</span>
                      </td>
                      <td className="py-1 text-right text-stone-800">{fmt(estimate.handling, 1)} g</td>
                    </tr>
                    <tr className="border-t border-stone-200 font-medium">
                      <td className="py-1 text-stone-900" colSpan={3}>
                        합계 → 예상 완성량 {fmt(Math.max(0, estimate.totalWeight * (1 - estimate.rate / 100)), 0)} g
                      </td>
                      <td className="py-1 text-right text-stone-900">
                        {estimate.partial ? "최소 " : ""}
                        {fmt(estimate.rate, 1)}%
                      </td>
                    </tr>
                  </tbody>
                </table>
                <p className="mt-1 text-xs text-stone-400">
                  {HEAT_NOTE} 규칙표 값은 일반적인 추정치예요. 시제품에서 잰 완성량을 넣으면 그 값이 우선해요.
                </p>
              </details>
            )}
            <p className="mt-2 text-xs text-stone-400">
              원료 원가 = 중량(g) × 1kg당 단가 ÷ 1000. 로스율 = (투입 중량 − 완성량) ÷ 투입 중량. 완성품 원가 = 투입
              원가 ÷ (1 − 로스율). 로스율은 완성량(실측) → 직접 입력 → 규칙표 예상 순서로 써요. 포장·가공비는 들어 있지 않아요.
            </p>
          </div>
        )}
      </section>

      {/* 아래: 전체 중량, 예상 당류와 점검 버튼 (비율은 중량에서 자동 계산되어 항상 100%)
          핸드폰에서는 화면 맨 아래에 붙어 있어 스크롤해도 항상 보인다. */}
      <section className="sticky bottom-0 z-10 -mx-3 flex items-center justify-between gap-3 border-t border-stone-200 bg-white/95 px-3 py-2 shadow-[0_-4px_12px_rgba(0,0,0,0.05)] backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none">
        <div className="flex min-w-0 flex-col items-start gap-0.5 sm:gap-2">
          <p className="text-sm text-stone-700">
            <span className="sm:hidden">중량</span><span className="hidden sm:inline">전체 중량:</span>{" "}
            <strong className="sm:text-lg">{fmt(totalWeight, 3)} g</strong>
            {badWeight && filledRows.length > 0 && (
              <span className="text-xs text-amber-700"> · 중량을 넣지 않은 원료가 있어요</span>
            )}
          </p>
          {sugarRows.length > 0 && (
            <p className="text-sm text-stone-700">
              <span className="sm:hidden">당류</span><span className="hidden sm:inline">예상 당류:</span>{" "}
              <strong className="sm:text-lg">{sugarMissing ? "최소 " : ""}{sugarTotal} g</strong> / <span className="hidden sm:inline">제품 </span>{sugarUnit}
              {sugarMissing && <span className="hidden text-xs text-amber-700 sm:inline"> · 당류 데이터 없는 원료가 있어 실제는 더 많을 수 있어요</span>}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={submit}
          disabled={pending}
          className="shrink-0 rounded-full bg-brand-700 px-5 py-3 font-medium text-white hover:bg-brand-800 disabled:opacity-60 sm:px-6"
        >
          {pending ? "점검 중…" : "점검하기"}
        </button>
      </section>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
