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
// JRA払戻計算: オッズ×賭け金の、10円未満を切り捨てる
export function calcPayout(odds, stake) {
  if (!odds || !stake || Number(odds) <= 0 || Number(stake) <= 0) return null;
  // 小数のまま掛けると 2.3*100=229.999… となり10円少なく出るので、オッズを整数にしてから掛ける
  return Math.floor(Math.round(Number(odds) * 100) * Number(stake) / 1000) * 10;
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

// 軸は1頭か2頭。馬1頭をそのまま渡しても、配列で渡してもよい
export const toAxes = honmei => [].concat(honmei ?? []).slice(0, 2);

/** 2頭軸の買い目。2頭の組を先頭に、相手の順に並べる。三連系は必ず2頭とも入る */
function twoAxisCombos(btId, [a, b], pool) {
  const xs = pool.filter(x => x.num !== a.num && x.num !== b.num);
  if (btId === "tansho") return [[a], [b]];
  if (btId === "wide" || btId === "umaren" || btId === "umatan") {
    const pair = btId === "umatan" ? [[a, b], [b, a]] : [[a, b]];
    return [...pair, ...xs.flatMap(x => [[a, x], [b, x]])];
  }
  if (btId === "sanrenpuku") return xs.map(x => [a, b, x]);
  if (btId === "sanrentan") {
    // 軸2頭が1・2着の形を先に、そのあと軸が3着に回る形
    const orders = [x => [a, b, x], x => [b, a, x], x => [a, x, b], x => [b, x, a], x => [x, a, b], x => [x, b, a]];
    return orders.flatMap(f => xs.map(f));
  }
  return [];
}

export function mixCombos(btId, honmeiOrAxes, partners, pts) {
  const axes = toAxes(honmeiOrAxes);
  if (axes.length === 2) return twoAxisCombos(btId, axes, partners).slice(0, btId === "tansho" ? 2 : pts[btId]);
  const honmei = axes[0];
  // ◎=軸。相手は ○の馬、足りなければオッズ順の馬を、券種ごとにずらして使う（同じ相手に集中させない）
  const P = partners, k = pts[btId];
  if (btId === "tansho") return [[honmei]];
  if (btId === "wide")   return P.slice(0, k).map(x => [honmei, x]);
  if (btId === "umaren") {
    const from = Math.min(pts.wide || 0, P.length - 1);      // ワイドの次の相手から使う
    const ordered = [...P.slice(from), ...P.slice(0, from)];
    return ordered.slice(0, k).map(x => [honmei, x]);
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

export const TIER_NAMES = ["梅", "竹", "松"];
export const DEFAULT_TIERS = { tansho:"梅", wide:"梅", umaren:"竹", umatan:"竹", sanrenpuku:"竹", sanrentan:"松" };

// 案ごとの倍率（予算全体に対する払戻の倍数）。梅=元返し以上3倍未満、竹=3倍以上9倍未満、松=9倍以上
function tierScore(tier, odds, stake, budget) {
  const m = calcPayout(odds, stake) / budget;
  if (tier === "梅") return m >= 1 && m < 3 ? odds : null;       // 元返し以上3倍未満。倍率が低い順
  if (tier === "竹") return m >= 3 && m < 9 ? m - 3 : null;           // 3倍以上9倍未満。3倍に近い順
  return m >= 9 ? odds : null;                                  // 9倍以上のうち、当たりやすい順
}

function candidates(btId, honmeiOrAxes, pool) {
  const axes = toAxes(honmeiOrAxes);
  if (axes.length === 2) return twoAxisCombos(btId, axes, pool);
  const honmei = axes[0];
  if (btId === "tansho") return [[honmei]];
  if (btId === "wide" || btId === "umaren" || btId === "umatan") return pool.map(x => [honmei, x]);
  if (btId === "sanrenpuku") return combinations(pool.slice(0, 8), 2).map(([a, b]) => [honmei, a, b]);
  return permutations(pool.slice(0, 6), 2).map(([a, b]) => [honmei, a, b]);   // sanrentan
}

/** 相手の候補: 印のある相手を先に、残りの馬は単勝オッズの低い順 */
export function otherHorses(honmei, partners, active) {
  const axisNums = toAxes(honmei).map(h => h.num);
  return [...partners, ...active
    .filter(h => !axisNums.includes(h.num) && !partners.some(p => p.num === h.num))
    .sort((a, b) => Number(a.odds) - Number(b.odds))];
}

/** 案の条件に合う買い目の候補を、選ばれやすい順に返す（印のある相手が先） */
export function tierAlternatives(btId, tier, stake, honmei, partners, active, budget, oddsOf) {
  const others = otherHorses(honmei, partners, active);
  const seen = new Set(), out = [];
  for (const pool of [partners, others]) {
    candidates(btId, honmei, pool).forEach(c => {
      const k = c.map(h => h.num).join("-");
      if (seen.has(k)) return;
      const odds = oddsOf(c, btId);
      if (!(odds > 0)) return;
      const sc = tierScore(tier, odds, stake, budget);
      if (sc === null) return;
      seen.add(k); out.push({ combo:c, odds, sc });
    });
  }
  return out.sort((a, b) => a.sc - b.sc);
}

/** 案の指定は、全点同じ案の文字列か、1点ずつの配列。j 点目の案を返す */
export function slotTier(t, j) {
  if (!Array.isArray(t)) return t;
  return t[j] ?? t[t.length - 1];
}
const sameTier = t => !Array.isArray(t) || t.every(x => x === t[0]);

/** 1点ずつ案が違うとき: 賭け金の配り方（100円単位）を、均等に近い順に試し、全点が案に合う最初の組み合わせを返す */
function pickMixed(btId, slotTiers, units, honmei, partners, others, budget, oddsOf, avoidNums) {
  const k = slotTiers.length;
  const comps = [];
  const rec = (left, i, cur) => {
    if (i === k - 1) { if (left >= 1) comps.push([...cur, left]); return; }
    for (let u = 1; u <= left - (k - 1 - i); u++) rec(left - u, i + 1, [...cur, u]);
  };
  rec(units, 0, []);
  comps.sort((a, b) => (Math.max(...a) - Math.min(...a)) - (Math.max(...b) - Math.min(...b)));
  const cache = new Map();
  const odds = c => { const key = c.map(h => h.num).join("-"); if (!cache.has(key)) cache.set(key, oddsOf(c, btId)); return cache.get(key); };
  const pools = [partners, others].map(pool => candidates(btId, honmei, pool));
  for (const comp of comps) {
    const chosen = [];
    let ok = true;
    for (let j = 0; j < k && ok; j++) {
      const stake = comp[j] * 100, tier = slotTier(slotTiers, j);
      const taken = new Set(chosen.map(x => x.c.map(h => h.num).join("-")));
      const pick = (needFresh) => {
        for (const cs of pools) {
          const list = cs.map(c => { const od = odds(c); return od > 0 && !taken.has(c.map(h => h.num).join("-"))
              ? { c, sc: tierScore(tier, od, stake, budget) } : null; })
            .filter(x => x && x.sc !== null && !(needFresh && avoidNums.has(x.c[1].num)))
            .sort((a, b) => a.sc - b.sc);
          if (list.length) return list[0].c;
        }
        return null;
      };
      const c = (avoidNums.size ? pick(true) : null) || pick(false);
      if (!c) ok = false; else chosen.push({ c, stake });
    }
    if (ok) return { combos: chosen.map(x => x.c), stakes: chosen.map(x => x.stake) };
  }
  return null;
}

/** 案に合う買い目を、倍率の条件を満たすものから k 点選ぶ。印のある相手を先に探し、足りなければ全馬から探す */
function pickTier(btId, tier, k, stake, honmei, partners, others, budget, oddsOf, avoidNums) {
  const score = pool => candidates(btId, honmei, pool)
    .map(c => { const odds = oddsOf(c, btId); return odds > 0 ? { c, sc: tierScore(tier, odds, stake, budget) } : null; })
    .filter(x => x && x.sc !== null)
    .sort((a, b) => a.sc - b.sc);
  // 馬連は、ワイドと同じ相手を避ける。全馬から探しても足りないときだけ重ねる
  if (avoidNums.size) {
    for (const pool of [partners, others]) {
      const fresh = score(pool).filter(x => !avoidNums.has(x.c[1].num));
      if (fresh.length >= k) return fresh.slice(0, k).map(x => x.c);
    }
  }
  for (const pool of [partners, others]) {
    const scored = score(pool);
    if (scored.length >= k) return scored.slice(0, k).map(x => x.c);
  }
  return null;
}

/**
 * 券種ごとの点数・案（梅竹松）・予算から、買い目と賭け金を決める。
 * oddsOf(combo, btId) が渡されたら、案ごとの倍率に合う買い目を選ぶ。なければ相手の印の順に並べる。
 * 戻り値: { plans, total, skipped } 。組めなかった券種は skipped に入る
 */
export function planMix(types, pts, budget, honmei, partners, active, oddsOf = null, tiers = DEFAULT_TIERS) {
  const axes = toAxes(honmei), two = axes.length === 2;
  const legs2 = id => id === "umaren" || id === "wide" || id === "umatan";
  const usable = MIX_TYPES.filter(t => types.includes(t.id) && active.length >= getMinHorses(t.id)
    && (t.id === "tansho" || (legs2(t.id) ? two || partners.length >= 1 : partners.length >= (two ? 1 : 2))));
  if (!axes.length || usable.length === 0) return null;
  const tierCount = [0, 0, 0]; usable.forEach(t => tierCount[t.tier]++);
  const w = usable.map(t => TIER_WEIGHT[t.tier] / tierCount[t.tier]);
  const wsum = w.reduce((a, b) => a + b, 0);
  const others = otherHorses(honmei, partners, active);
  const plans = [], skipped = [], usedWide = new Set();
  usable.forEach((t, i) => {
    const typeBudget = budget * w[i] / wsum;
    // 2頭軸の単勝は、軸の2頭を1点ずつ
    const want_pts = two && t.id === "tansho" ? 2 : pts[t.id];
    const kMax = Math.min(want_pts, Math.floor(typeBudget / 100));
    if (kMax < 1) { skipped.push({ btId:t.id, reason:"予算が足りません" }); return; }
    let combos = null, tier = null, slotTiers = null, mixedStakes = null;
    if (oddsOf && t.id !== "tansho") {
      const want = tiers[t.id] || DEFAULT_TIERS[t.id];
      const avoid = t.id === "umaren" && !two ? usedWide : new Set();   // 2頭軸は軸どうしの組を重ねてよい
      if (sameTier(want)) {
        tier = slotTier(want, 0);
        for (let k = kMax; k >= 1 && !combos; k--) {
          const stake = Math.max(100, Math.floor(typeBudget / k / 100) * 100);
          combos = pickTier(t.id, tier, k, stake, honmei, partners, others, budget, oddsOf, avoid);
        }
        slotTiers = combos && combos.map(() => tier);
      } else {
        const units = Math.floor(typeBudget / 100);
        for (let k = kMax; k >= 1 && !combos; k--) {
          const st = Array.from({ length:k }, (_, j) => slotTier(want, j));
          const r = pickMixed(t.id, st, units, honmei, partners, others, budget, oddsOf, avoid);
          if (r) { combos = r.combos; mixedStakes = r.stakes; slotTiers = st; tier = sameTier(st) ? st[0] : null; }
        }
      }
      if (!combos) { skipped.push({ btId:t.id, reason:`${slotTier(want, 0)}案を組めません` }); return; }
    } else {
      combos = mixCombos(t.id, honmei, partners, { ...pts, [t.id]: kMax });
      if (!combos.length) return;
    }
    if (t.id === "wide") combos.forEach(c => usedWide.add(c[1].num));
    const each = Math.max(100, Math.floor(typeBudget / combos.length / 100) * 100);
    plans.push({ btId:t.id, tier:t.tier, plan:tier, slotTiers, typeBudget, combos, stakes:mixedStakes || combos.map(() => each) });
  });
  if (!plans.length) return null;
  // 端数（100円単位の余り）を、的中重視の券種から順に1点ずつ足す
  let left = budget - plans.reduce((a, pl) => a + pl.stakes.reduce((x, y) => x + y, 0), 0);
  // 案の範囲を超える足し方はしない（梅の買い目が竹になってしまうため）。足せない分は使わない
  for (let guard = 0; left >= 100 && guard < 200; guard++) {
    let moved = false;
    for (const pl of plans) for (let j = 0; j < pl.stakes.length && left >= 100; j++) {
      if (pl.slotTiers && oddsOf) {
        const od = oddsOf(pl.combos[j], pl.btId);
        if (!(od > 0) || tierScore(pl.slotTiers[j], od, pl.stakes[j] + 100, budget) === null) continue;
      }
      pl.stakes[j] += 100; left -= 100; moved = true;
    }
    if (!moved) break;
  }
  const total = plans.reduce((a, pl) => a + pl.stakes.reduce((x, y) => x + y, 0), 0);
  return { plans, total, skipped };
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
