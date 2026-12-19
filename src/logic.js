// 買い目づくりの計算ロジック（画面に依存しない純粋関数）。テストは logic.test.js

export function combinations(arr, k) {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [first, ...rest] = arr;
  return [...combinations(rest, k - 1).map(c => [first, ...c]), ...combinations(rest, k)];
}
export function permutations(arr, k) {
  if (k === 0) return [[]];
  const result = [];
  arr.forEach((item, i) => {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    permutations(rest, k - 1).forEach(p => result.push([item, ...p]));
  });
  return result;
}
// JRA払戻計算: 100円単位ごとに floor(odds*100/10)*10 の繰り返し = floor(odds*stake/10)*10
export function calcPayout(odds, stake) {
  if (!odds || !stake || Number(odds) <= 0 || Number(stake) <= 0) return null;
  return Math.floor(Number(odds) * Number(stake) / 10) * 10;
}

// JRA規定: 馬券種ごとの最小出走頭数
export function getMinHorses(betTypeId) {
  if (betTypeId === "sanrenpuku" || betTypeId === "sanrentan") return 4;
  if (betTypeId === "umaren"     || betTypeId === "umatan" || betTypeId === "wide") return 3;
  return 1;
}

export const MIX_TYPES = [
  { id:"tansho", tier:0 }, { id:"wide", tier:0 }, { id:"umaren", tier:1 }, { id:"umatan", tier:1 },
  { id:"sanrenpuku", tier:2 }, { id:"sanrentan", tier:2 },
];
export const TIER_WEIGHT = [0.4, 0.3, 0.3];
export const TIER_NAME   = ["的中重視", "中間", "高配当"];
export const MIX_MAXPTS  = { tansho:1, wide:2, umaren:1, umatan:2, sanrenpuku:3, sanrentan:3 };

export function mixCombos(btId, honmei, partners, pts) {
  // ◎=軸。相手は ○▲△… の順に、券種ごとにずらして使う（同じ相手に集中させない）
  const P = partners, k = pts[btId];
  if (btId === "tansho") return [[honmei]];
  if (btId === "wide")   return P.slice(0, k).map(x => [honmei, x]);
  if (btId === "umaren") {
    const from = Math.min(pts.wide || 0, P.length - 1);      // ワイドの次の相手から使う
    const list = P.slice(from, from + k);
    return (list.length ? list : P.slice(-k)).map(x => [honmei, x]);
  }
  if (btId === "umatan") return P.slice(0, k).map(x => [honmei, x]);
  if (btId === "sanrenpuku") return combinations(P.slice(0, 5), 2).slice(0, k).map(([x, y]) => [honmei, x, y]);
  if (btId === "sanrentan") {
    const idx = [[0, 1], [1, 0], [2, 0]];
    const first = idx.filter(([i, j]) => P[i] && P[j]);
    const used = new Set(first.map(([i, j]) => `${i}-${j}`));
    const rest = [];
    const top = P.slice(0, 4);
    for (let i = 0; i < top.length; i++) for (let j = 0; j < top.length; j++)
      if (i !== j && !used.has(`${i}-${j}`)) rest.push([i, j]);
    return [...first, ...rest].slice(0, k).map(([i, j]) => [honmei, P[i], P[j]]);
  }
  return [];
}

export function planMix(types, pts, budget, honmei, partners, active, model) {
  const usable = MIX_TYPES.filter(t => types.includes(t.id) && active.length >= getMinHorses(t.id)
    && (t.id === "tansho" || (t.id === "umaren" || t.id === "wide" || t.id === "umatan" ? partners.length >= 1 : partners.length >= 2)));
  if (!honmei || usable.length === 0) return null;
  const tierCount = [0, 0, 0]; usable.forEach(t => tierCount[t.tier]++);
  const w = usable.map(t => TIER_WEIGHT[t.tier] / tierCount[t.tier]);
  const wsum = w.reduce((a, b) => a + b, 0);
  const plans = [];
  usable.forEach((t, i) => {
    const typeBudget = budget * w[i] / wsum;
    const maxK = Math.min(pts[t.id], Math.floor(typeBudget / 100));
    if (maxK < 1) return;
    const combos = mixCombos(t.id, honmei, partners, { ...pts, [t.id]: maxK });
    if (!combos.length) return;
    const each = Math.max(100, Math.floor(typeBudget / combos.length / 100) * 100);
    plans.push({ btId:t.id, tier:t.tier, typeBudget, combos, stakes:combos.map(() => each) });
  });
  if (!plans.length) return null;
  // 端数（100円単位の余り）を、的中重視の券種から順に1点ずつ足す
  let left = budget - plans.reduce((a, pl) => a + pl.stakes.reduce((x, y) => x + y, 0), 0);
  for (let guard = 0; left >= 100 && guard < 200; guard++) {
    for (const pl of plans) for (let j = 0; j < pl.stakes.length && left >= 100; j++) { pl.stakes[j] += 100; left -= 100; }
  }
  const total = plans.reduce((a, pl) => a + pl.stakes.reduce((x, y) => x + y, 0), 0);
  return { plans, total };
}


/** 払戻が投資額の何倍かで、買い目の位置づけを返す。松9倍以上、竹3倍以上、梅1倍以上、それ未満は元割れ */
export function tierLabel(payout, totalStake) {
  if (!(payout > 0) || !(totalStake > 0)) return null;
  const r = payout / totalStake;
  if (r >= 9) return "松";
  if (r >= 3) return "竹";
  if (r >= 1) return "梅";
  return "元割れ";
}
