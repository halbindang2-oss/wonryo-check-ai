// 예상 로스율: 원료 특성(규칙표 data/loss-rules.json)과 공정으로 손실량을 추정한다. (2026-12-15 사용자 요청)
// 손실 = 걸러 내는 찌꺼기 + 가열 중 증발하는 물 + 솥·용기에 남는 양
// 시제품에서 잰 완성량이나 직접 넣은 로스율이 있으면 그 값이 우선한다. (화면에서 처리)
import rules from "@/data/loss-rules.json";

export type HeatProcess = keyof typeof rules.heat;
export const HEAT_PROCESSES = Object.keys(rules.heat) as HeatProcess[];
export const HEAT_LABELS: Record<HeatProcess, string> = Object.fromEntries(
  HEAT_PROCESSES.map((k) => [k, rules.heat[k].label]),
) as Record<HeatProcess, string>;
export const LOSS_RULES_BASIS = rules.basis;
export const HEAT_NOTE = rules.heatNote;

type Group = {
  id: string;
  label: string;
  exact: string[];
  keywords: string[];
  suffixes?: string[];
  prefixes?: string[];
  /** 원물 무게 대비 빠지는 양 (예: 3이면 원물 무게의 3배) */
  residue: number;
  /** 건더기를 남겨도 늘 건져 내는 원물 (뼈) */
  alwaysRemoved?: boolean;
  note: string;
};
const GROUPS = rules.groups as Group[];
const byId = (id: string) => GROUPS.find((g) => g.id === id)!;
const DRIED = byId("dried");
const FRESH = byId("fresh");

const squash = (s: string) => s.replace(/\s+/g, "");

function matches(group: Group, name: string) {
  if (group.exact.includes(name)) return true;
  // 한 글자 원물(배, 무 등)은 "배_생것"처럼 이름 앞에 올 때만 맞는 것으로 본다.
  if (group.exact.some((e) => name.startsWith(`${e}_`) || name.startsWith(`${e}(`))) return true;
  if (group.keywords.some((k) => name.includes(k))) return true;
  if (group.suffixes?.some((s) => name.length > s.length && name.endsWith(s))) return true;
  if (group.prefixes?.some((p) => name.length > p.length + 1 && name.startsWith(p))) return true;
  return false;
}

/** 원료 이름으로 손실 분류를 찾는다. 못 찾으면 null (손실을 0으로 치지 않고 "분류 못 함"으로 둔다) */
export function classifyLoss(rawName: string): Group | null {
  const name = squash(rawName);
  if (!name) return null;
  // "생대추", "생지황"처럼 말린 원물 이름 앞에 "생"이 붙거나 "생것"이면 생 원물로 본다.
  if (name.includes("생것")) return FRESH;
  if (name.startsWith("생") && matches(DRIED, name.slice(1))) return FRESH;
  for (const group of GROUPS) if (matches(group, name)) return group;
  return null;
}

export type LossRow = {
  name: string;
  weight: number;
  group: { id: string; label: string; note: string } | null;
  /** 이 원료 때문에 빠지는 양(g). 분류 못 한 원료는 null */
  lossWeight: number | null;
};

export type LossEstimate = {
  /** 예상 로스율(%) */
  rate: number;
  /** 분류 못 한 원료가 있으면 true: 실제 로스율은 이보다 클 수 있어 "최소"로 표시한다 */
  partial: boolean;
  totalWeight: number;
  residue: number;
  evaporation: number;
  handling: number;
  rows: LossRow[];
  unknown: string[];
};

/**
 * 예상 로스율을 계산한다.
 * keepSolids가 true면 건더기를 제품에 남긴다고 보고 찌꺼기 손실을 빼지 않는다. (뼈는 늘 건져 낸다)
 */
export function estimateLoss(
  items: { name: string; weight: number }[],
  opts: { heat: HeatProcess; keepSolids: boolean },
): LossEstimate | null {
  const valid = items.filter((i) => i.name.trim() && Number.isFinite(i.weight) && i.weight > 0);
  const totalWeight = valid.reduce((a, i) => a + i.weight, 0);
  if (totalWeight <= 0) return null;

  const evapRate = rules.heat[opts.heat].evaporation / 100;
  let residue = 0;
  let water = 0;
  const rows: LossRow[] = valid.map((item) => {
    const group = classifyLoss(item.name);
    if (!group) return { name: item.name.trim(), weight: item.weight, group: null, lossWeight: null };
    const removed = group.residue > 0 && (group.alwaysRemoved || !opts.keepSolids);
    const lossWeight = removed ? item.weight * group.residue : 0;
    residue += lossWeight;
    if (group.id === "water") water += item.weight;
    return {
      name: item.name.trim(),
      weight: item.weight,
      group: { id: group.id, label: group.label, note: group.note },
      lossWeight: group.id === "water" ? item.weight * evapRate : lossWeight,
    };
  });
  const evaporation = water * evapRate;
  const handling = (totalWeight * rules.handlingLoss) / 100;
  const raw = ((residue + evaporation + handling) / totalWeight) * 100;
  const rate = Math.min(rules.maxLoss, Math.round(raw * 10) / 10);
  const unknown = rows.filter((r) => r.group === null).map((r) => r.name);
  return { rate, partial: unknown.length > 0, totalWeight, residue, evaporation, handling, rows, unknown };
}

/** 식품유형·제품으로 기본 공정을 정한다. 사용자가 고르면 그 값을 쓴다. */
export function defaultProcess(
  foodCategory: string,
  foodProduct: string,
  productName = "",
): { heat: HeatProcess; keepSolids: boolean } {
  // 청은 건더기째 담는다. 제품 버튼을 안 골라도 제품 이름이 "○○청"이면 청으로 본다. (예: 무당 도라지청)
  const isCheong = foodProduct.trim().endsWith("청") || (!foodProduct.trim() && /청(\s|$)/.test(productName.trim()));
  if (isCheong) return { heat: "none", keepSolids: true };
  if (foodCategory === "식육추출가공품") return { heat: "open", keepSolids: false };
  if (foodCategory === "액상차") return { heat: "closed", keepSolids: false };
  return { heat: "none", keepSolids: false };
}

export const HANDLING_LOSS = rules.handlingLoss;
export const HANDLING_NOTE = rules.handlingNote;
