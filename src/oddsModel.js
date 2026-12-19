/**
 * 単勝オッズから、馬連・馬単・ワイド・三連複・三連単のオッズを推定する。
 * 1) 単勝オッズの逆数を正規化して各馬の勝率にする
 * 2) Harville式で着順の組み合わせ確率を求める
 * 3) 払戻率（1-控除率）÷確率 を推定オッズとする（範囲は経験的な幅。実際のオッズとは大きくずれうる）
 */
const PAYBACK = { umaren:0.775, umatan:0.75, wide:0.775, sanrenpuku:0.75, sanrentan:0.725 };
const SPREAD  = { 2:[0.7, 1.4], 3:[0.55, 1.8] };
const r1 = x => Math.round(x * 10) / 10;

/** active: 出走馬の配列（odds=単勝オッズ）。全馬のオッズが揃わなければ null */
export function makeOddsModel(active) {
  if (!active || active.length < 3) return null;
  if (active.some(h => !(Number(h.odds) >= 1))) return null;
  const raw = active.map(h => 1 / Number(h.odds));
  const sum = raw.reduce((s, x) => s + x, 0);
  const p = new Map(active.map((h, i) => [h.num, raw[i] / sum]));
  const nums = active.map(h => h.num);

  const ord2 = (i, j)    => p.get(i) * p.get(j) / (1 - p.get(i));
  const ord3 = (i, j, k) => ord2(i, j) * p.get(k) / (1 - p.get(i) - p.get(j));
  const set3 = (i, j, k) => ord3(i,j,k) + ord3(i,k,j) + ord3(j,i,k) + ord3(j,k,i) + ord3(k,i,j) + ord3(k,j,i);

  function prob(ns, btId) {
    switch (btId) {
      case "umatan":      return ord2(ns[0], ns[1]);
      case "umaren":      return ord2(ns[0], ns[1]) + ord2(ns[1], ns[0]);
      case "wide":        return nums.filter(k => k !== ns[0] && k !== ns[1]).reduce((s, k) => s + set3(ns[0], ns[1], k), 0);
      case "sanrenpuku":  return set3(ns[0], ns[1], ns[2]);
      case "sanrentan":   return ord3(ns[0], ns[1], ns[2]);
      default:            return null;
    }
  }

  /** combo: 馬オブジェクトの配列 → { low, mid, high } または null */
  return function estimate(combo, btId) {
    if (!PAYBACK[btId]) return null;
    const ns = combo.map(h => h.num);
    if (ns.some(n => !p.has(n)) || new Set(ns).size !== ns.length) return null;
    const pr = prob(ns, btId);
    if (!(pr > 0)) return null;
    const mid = Math.max(1, PAYBACK[btId] / pr);
    const [lo, hi] = SPREAD[ns.length];
    return { low:r1(Math.max(1, mid * lo)), mid:r1(mid), high:r1(mid * hi) };
  };
}
