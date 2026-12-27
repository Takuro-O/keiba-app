// 券種ごとの点数の増減。画面に依存しない純粋な関数（テストは points.test.js）
// ctx: { types, pts, tiers, budget, result, honmei, partners, active, oddsOf, fieldSize }
import { allAlternatives, planMix, maxPoints, tierLabel, calcPayout, toAxes } from "./logic.js";

const planOf = (result, id) => result?.plans.find(x => x.btId === id);
// 画面に出ている実際の点数
const countOf = (result, id) => planOf(result, id)?.combos.length ?? 0;
const limitOf = (id, { honmei, partners }) => maxPoints(id, partners.length, toAxes(honmei).length === 2);

/** 使う額が100円以上残っていれば、案に合う買い目のうち、まだ入っていないもの。なければ null */
export function nextPoint(id, ctx) {
  const { result, budget, tiers, honmei, partners, active, oddsOf } = ctx;
  if (id === "tansho" || (result?.total ?? 0) + 100 > budget || countOf(result, id) >= limitOf(id, ctx)) return null;
  const used = new Set((planOf(result, id)?.combos ?? []).map(c => c.map(h => h.num).join("-")));
  return allAlternatives(id, honmei, partners, active, oddsOf)
    .find(a => !used.has(a.combo.map(h => h.num).join("-")) && tierLabel(calcPayout(a.odds, 100), budget) === tiers[id]) ?? null;
}

/** ＋で本当に1点増えるか（予算や候補の都合で増えないときは false） */
export function canIncrease(id, ctx) {
  if (nextPoint(id, ctx)) return true;
  const { types, pts, tiers, budget, result, honmei, partners, active, oddsOf, fieldSize } = ctx;
  const n = countOf(result, id);
  if (n < 1 || n >= limitOf(id, ctx)) return false;
  const r = planMix(types, { ...pts, [id]: n + 1 }, budget, honmei, partners, active, oddsOf, tiers, fieldSize);
  return countOf(r, id) > n;
}

/**
 * ＋（d=1）や −（d=-1）を押したときにすること。
 * add: 100円の買い目を1点足す（ほかの買い目は変えない）
 * removeLast: 手で直した内容から最後の1点を消す
 * repick: 残りがないので、その券種の枠の中で points 点に組み直す
 */
export function stepAction(id, d, isPinned, ctx) {
  const add = d > 0 ? nextPoint(id, ctx) : null;
  if (add) return { type:"add", row:{ nums:add.combo.map(h => h.num), stake:100 } };
  if (d < 0 && isPinned) return { type:"removeLast" };
  return { type:"repick", points:Math.min(limitOf(id, ctx), Math.max(1, countOf(ctx.result, id) + d)) };
}
