// 買い目全体の「もったいない」を、決まったルールで探す（指摘するだけで、買い目は変えない）
// bets: [{ btId, nums:[馬番], stake, odds? }]
import { calcPayout } from "./logic.js";

const NAME = { tansho:"単勝", wide:"ワイド", umaren:"馬連", umatan:"馬単", sanrenpuku:"三連複", sanrentan:"三連単" };
const ORDERED = { umatan:true, sanrentan:true };
const sorted = ns => [...ns].sort((a, b) => a - b);
const label = b => `${NAME[b.btId]} ${b.nums.join(ORDERED[b.btId] ? "→" : "-")}`;
const keyOf = b => `${b.btId}:${(ORDERED[b.btId] ? b.nums : sorted(b.nums)).join("-")}`;

// order は 1着・2着・3着の馬番
export function isHit({ btId, nums }, order) {
  const top = n => order.slice(0, n);
  if (btId === "tansho") return order[0] === nums[0];
  if (btId === "umatan") return nums.every((x, i) => order[i] === x);
  if (btId === "sanrentan") return nums.every((x, i) => order[i] === x);
  if (btId === "umaren") return nums.every(x => top(2).includes(x));
  return nums.every(x => top(3).includes(x));   // wide, sanrenpuku
}

export function checkBets(bets) {
  const out = [];
  const groups = new Map();
  bets.forEach(b => groups.set(keyOf(b), [...(groups.get(keyOf(b)) || []), b]));
  const uniq = [...groups.values()].map(g => g[0]);

  const dups = [...groups.values()].filter(g => g.length > 1).map(g => label(g[0]));
  if (dups.length) out.push(`同じ買い目が重なっています。1点にまとめられます：${dups.join("、")}`);

  // 順番違いを全部買うと、順番を問わない券種と当たる範囲が同じになる
  for (const [from, to, count] of [["umatan", "umaren", 2], ["sanrentan", "sanrenpuku", 6]]) {
    const sets = new Map();
    uniq.filter(b => b.btId === from).forEach(b => { const k = sorted(b.nums).join("-"); sets.set(k, (sets.get(k) || 0) + 1); });
    for (const [k, n] of sets)
      if (n === count) out.push(`${NAME[from]} ${k} の${count}通りを全部買っています。${NAME[to]} ${k} の1点と当たる範囲が同じです。`);
  }

  // 当たっても、同時に当たる分を全部足して、投資額に届かない買い目。全部の目安オッズがあるときだけ調べる
  if (bets.length && bets.every(b => b.odds > 0)) {
    const total = bets.reduce((s, b) => s + b.stake, 0);
    const horses = [...new Set(bets.flatMap(b => b.nums)), -1, -2, -3];   // 負の番号は、買っていない馬
    const best = new Map();
    for (const a of horses) for (const b of horses) for (const c of horses) {
      if (a === b || a === c || b === c) continue;
      const hits = bets.filter(x => isHit(x, [a, b, c]));
      if (!hits.length) continue;
      const back = hits.reduce((s, x) => s + calcPayout(x.odds, x.stake), 0);
      hits.forEach(x => best.set(keyOf(x), Math.max(best.get(keyOf(x)) || 0, back)));
    }
    for (const b of uniq) {
      const max = best.get(keyOf(b));
      if (max < total) out.push(`${label(b)} は、当たっても元が取れない見込みです（最大 約¥${max.toLocaleString()} ／ 投資 ¥${total.toLocaleString()}）。`);
    }
  }
  return out;
}
