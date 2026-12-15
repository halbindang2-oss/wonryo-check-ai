"use client";
// 배합 입력 화면: 제품 이름·형태와 원료(이름, 비율, 1kg당 단가)를 줄 단위로 입력한다.
// 기준표에 없는 원료는 100g당 영양값을 직접 넣는 칸이 열린다.
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { analyzeRecipe } from "@/app/check/actions";
import type { ProductType, RowInput } from "@/lib/calc";
import {
  findIngredient,
  INGREDIENTS,
  NUTRIENT_KEYS,
  NUTRIENT_LABELS,
  type NutrientKey,
} from "@/lib/ingredients";
import {
  DRAFT_KEY,
  readSession,
  RESULT_KEY,
  type SavedWeights,
  WEIGHTS_KEY,
  writeSession,
} from "@/lib/session-store";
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
  /** 제품 1개 중량(g). 넣으면 1개당 원가를 보여 준다. */
  unitWeight?: string;
  rows: RowDraft[];
};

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
    return <p className="text-sm text-zinc-400">입력 양식을 불러오는 중…</p>;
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
  const unitWeight = toNumber(draft.unitWeight ?? "");
  const unitCost = unitWeight !== null && unitWeight > 0 && totalWeight > 0 ? (batchCost / totalWeight) * unitWeight : null;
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
      };
      writeSession(WEIGHTS_KEY, weights);
      router.push("/result");
    });
  };

  const inputClass =
    "w-full rounded-lg border border-zinc-300 px-3 py-2 text-zinc-900 outline-none focus:border-emerald-600";

  return (
    <div className="flex flex-col gap-6">
      {/* 위: 제품 이름과 형태 */}
      <section className="grid gap-4 rounded-2xl border border-zinc-200 bg-white p-5 sm:grid-cols-[2fr_1fr]">
        <label className="flex flex-col gap-1 text-sm text-zinc-700">
          제품 이름
          <input
            value={draft.productName}
            onChange={(e) => update({ ...draft, productName: e.target.value })}
            placeholder="예: 무당 초코 단백질 음료"
            className={inputClass}
          />
        </label>
        <fieldset className="flex flex-col gap-1 text-sm text-zinc-700">
          <legend className="mb-1">제품 형태</legend>
          <div className="flex gap-2">
            {(
              [
                ["food", "일반 식품 (100g 기준)"],
                ["health", "건강식품 (100g 기준)"],
                ["beverage", "음료 (100ml 기준)"],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-center ${
                  draft.productType === value
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-zinc-300"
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
              </label>
            ))}
          </div>
          {draft.productType === "health" && (
            <p className="mt-1 text-xs text-zinc-500">
              식약처 인정을 받은 건강기능식품이 아니면 법적으로 일반식품이라, 일반 식품 기준으로 점검해요.
            </p>
          )}
        </fieldset>
        <label className="flex flex-col gap-1 text-sm text-zinc-700 sm:col-span-2">
          <span>
            포장에 쓸 강조 문구 <span className="text-zinc-400">(선택)</span>
          </span>
          <input
            value={draft.claims ?? ""}
            onChange={(e) => update({ ...draft, claims: e.target.value })}
            placeholder="예: 무당, 제로슈거, 단백질 10g"
            className={inputClass}
          />
          <span className="text-xs text-zinc-400">
            무당·저당·무가당 같은 표시나 질병 관련 표현을 쓸 수 있는지 점검해요.
          </span>
        </label>
      </section>

      {/* 가운데: 원료 표 */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-5">
        <div className="mb-3 grid grid-cols-[minmax(8rem,1fr)_5rem_5.5rem_4rem_7rem_2rem] gap-2 text-xs font-medium text-zinc-500">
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
                <div className="grid grid-cols-[minmax(8rem,1fr)_5rem_5.5rem_4rem_7rem_2rem] items-center gap-2">
                  <input
                    aria-label="원료 이름"
                    list="ingredient-names"
                    value={row.name}
                    onChange={(e) => updateRow(row.id, { name: e.target.value })}
                    placeholder="예: 에리스리톨"
                    className={inputClass}
                  />
                  <input
                    aria-label="중량"
                    inputMode="decimal"
                    value={row.weight}
                    onChange={(e) => updateRow(row.id, { weight: e.target.value })}
                    placeholder="g"
                    className={inputClass}
                  />
                  <span aria-label="예상 당" className="text-right text-sm">
                    {!sugarById.has(row.id) ? (
                      <span className="text-zinc-300">-</span>
                    ) : sugarById.get(row.id) === null ? (
                      <span className="text-xs text-amber-700">데이터 없음</span>
                    ) : (
                      <span className="font-medium text-zinc-800">
                        {Math.round((sugarById.get(row.id) ?? 0) * 100) / 100} g
                      </span>
                    )}
                  </span>
                  <span aria-label="비율" className="text-right text-sm text-zinc-600">
                    {ratioOf(row) === null ? <span className="text-zinc-300">-</span> : `${fmt(ratioOf(row) ?? 0)}%`}
                  </span>
                  <input
                    aria-label="1kg당 단가"
                    inputMode="numeric"
                    value={row.price}
                    onChange={(e) => updateRow(row.id, { price: e.target.value })}
                    placeholder="모르면 비움"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => removeRow(row.id)}
                    aria-label="이 줄 삭제"
                    className="h-10 rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-red-600"
                  >
                    ✕
                  </button>
                </div>
                {found && (
                  <p className="pl-1 text-xs text-emerald-700">
                    기준표 원료: {found.name} · {sugarText(found.per100g.sugars)}
                    {found.source.type === "예상값" && <span className="text-amber-700"> (예상값)</span>}
                    {found.isSweetener && " · 대체감미료"}
                    {found.note && <span className="text-zinc-500"> · {found.note}</span>}
                  </p>
                )}
                {isOfficial && (
                  <p className="pl-1 text-xs text-emerald-700">
                    공식 원물 목록(농촌진흥청·식약처): {row.name.trim()} · {sugarText(OFFICIAL_SUGAR.get(squash(row.name)))}
                  </p>
                )}
                {suggestions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pl-1 text-xs">
                    <span className="text-zinc-500">공식 목록에 이런 원물이 있어요:</span>
                    {suggestions.map(([name, sugar]) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => updateRow(row.id, { name })}
                        className="rounded-full border border-emerald-300 px-2 py-0.5 text-emerald-800 hover:bg-emerald-50"
                      >
                        {name} <span className="text-zinc-500">({sugarText(sugar)})</span>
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
                        <label key={key} className="flex flex-col gap-1 text-xs text-zinc-600">
                          {NUTRIENT_LABELS[key].label} ({NUTRIENT_LABELS[key].unit})
                          <input
                            inputMode="decimal"
                            value={row.manual[key] ?? ""}
                            onChange={(e) =>
                              updateRow(row.id, { manual: { ...row.manual, [key]: e.target.value } })
                            }
                            className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-900"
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
          className="mt-4 rounded-lg border border-dashed border-zinc-300 px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-50"
        >
          + 원료 줄 추가
        </button>

        {/* 원료 밑: 내 배합의 원가 (단가를 넣은 만큼 자동 계산) */}
        {costRows.length > 0 && (
          <div className="mt-5 rounded-xl bg-zinc-50 p-4">
            <h3 className="text-sm font-semibold text-zinc-800">내 배합 원가</h3>
            {!anyPrice ? (
              <p className="mt-2 text-sm text-amber-700">
                계산 보류: 1kg당 단가를 넣은 원료가 없어요. 단가를 넣으면 바로 계산돼요.
              </p>
            ) : (
              <div className="mt-2 grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-xs text-zinc-500">배합 전체 ({fmt(totalWeight)} g)</p>
                  <p className="text-lg font-semibold text-zinc-900">{costPrefix}{won(batchCost)}</p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500">1kg당</p>
                  <p className="text-lg font-semibold text-zinc-900">{costPrefix}{won(costPerKg)}</p>
                </div>
                <div>
                  <label className="flex items-center gap-1 text-xs text-zinc-500">
                    제품 1개
                    <input
                      aria-label="제품 1개 중량"
                      inputMode="decimal"
                      value={draft.unitWeight ?? ""}
                      onChange={(e) => update({ ...draft, unitWeight: e.target.value })}
                      placeholder="중량"
                      className="w-16 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-xs text-zinc-900"
                    />
                    g당
                  </label>
                  <p className="text-lg font-semibold text-zinc-900">
                    {unitCost === null ? (
                      <span className="text-sm font-normal text-zinc-400">1개 중량을 넣으면 나와요</span>
                    ) : (
                      `${costPrefix}${won(unitCost)}`
                    )}
                  </p>
                </div>
              </div>
            )}
            {anyPrice && missingPriceRows.length > 0 && (
              <p className="mt-2 text-xs text-amber-700">
                단가를 넣지 않은 원료({missingPriceRows.map((r) => r.name.trim()).join(", ")})는 빠져 있어서 실제 원가는 더 높아요.
              </p>
            )}
            <p className="mt-1 text-xs text-zinc-400">원료 원가 = 중량(g) × 1kg당 단가 ÷ 1000. 포장·가공비는 들어 있지 않아요.</p>
          </div>
        )}
      </section>

      {/* 아래: 전체 중량, 예상 당류와 점검 버튼 (비율은 중량에서 자동 계산되어 항상 100%) */}
      <section className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-zinc-700">
            전체 중량: <strong className="text-lg">{fmt(totalWeight)} g</strong>
            {badWeight && filledRows.length > 0 && (
              <span className="text-xs text-amber-700"> · 중량을 넣지 않은 원료가 있어요</span>
            )}
          </p>
          {sugarRows.length > 0 && (
            <p className="text-sm text-zinc-700">
              예상 당류: <strong className="text-lg">{sugarMissing ? "최소 " : ""}{sugarTotal} g</strong> / 제품 {sugarUnit}
              {sugarMissing && <span className="text-xs text-amber-700"> · 당류 데이터 없는 원료가 있어 실제는 더 많을 수 있어요</span>}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={submit}
          disabled={pending}
          className="rounded-lg bg-emerald-700 px-6 py-3 font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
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
