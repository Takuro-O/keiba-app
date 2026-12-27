// 保存した買い目の操作。画面に依存しない純粋な関数（テストは saved.test.js）
// saved: [{ id, race, raceKey?, runners?, axes, bets:[{ btId, stake, odds, combo:[{ num, name }] }] }]
import { makeOddsModel } from "./oddsModel.js";
import { sameRace, runnersOf, groupKey } from "./races.js";

// 中身がなくなった保存は、一覧から外す
const dropEmpty = saved => saved.filter(x => x.bets.length > 0);

/** いま画面にある買い目を、1回分の保存として足す */
export function addSet(saved, { id, race, axes, list, runners }) {
  // 同じレース名の保存があっても、馬が違えば別のまとまりにする
  const match = runners && [...saved].reverse().find(x => x.race === race && sameRace(runnersOf(x), runners));
  const raceKey = match ? match.raceKey : (saved.some(x => x.race === race) ? id : undefined);
  return [...saved, {
    id, race, axes, ...(runners && { runners }), ...(runners && raceKey !== undefined && { raceKey }),
    bets: list.map(b => ({ btId:b.btId, stake:Number(b.stake), odds:b.odds, combo:b.combo.map(h => ({ num:h.num, name:h.name })) })),
  }];
}

/** 指摘の直し方を反映する。番号（remove）は、そのまとまりの保存分を順に並べたもの */
export function applyFix(saved, key, remove, add) {
  let n = 0;
  return dropEmpty(saved.map(x => {
    if (groupKey(x) !== key) return x;
    const bets = x.bets.flatMap(b => {
      const i = n++;
      if (!remove.includes(i)) return [b];
      if (!add || i !== remove[0]) return [];
      const combo = add.nums.map(num => ({ num, name:x.bets.flatMap(y => y.combo).find(h => h.num === num)?.name ?? "" }));
      return [{ btId:add.btId, stake:add.stake, odds:add.odds, combo }];
    });
    return { ...x, bets };
  }));
}

/** 置き換え先の目安オッズ。いま取り込んでいるレースの馬と一致するときだけ出す */
export function estimateFor(saved, { raceName, active }, key, add) {
  const entries = saved.filter(x => groupKey(x) === key);
  if (entries[0]?.race !== raceName) return null;
  const names = new Map(entries.flatMap(x => x.bets.flatMap(b => b.combo)).map(h => [h.num, h.name]));
  const combo = add.nums.map(n => active.find(h => h.num === n && h.name === names.get(n)));
  if (!combo.every(Boolean)) return null;
  return makeOddsModel(active)?.(combo, add.btId)?.mid ?? null;
}

/** 保存 id の j 番目の金額を d だけ増減する（100円より下にはしない） */
export function changeStake(saved, id, j, d) {
  return saved.map(x => x.id !== id ? x
    : { ...x, bets:x.bets.map((b, i) => i === j ? { ...b, stake:Math.max(100, b.stake + d) } : b) });
}

/** 1点を削除する。最後の1点を消したら、その保存ごとなくす */
export function removeBet(saved, id, j) {
  return dropEmpty(saved.map(x => x.id !== id ? x : { ...x, bets:x.bets.filter((_, i) => i !== j) }));
}
