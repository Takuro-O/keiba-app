import { describe, it, expect } from "vitest";
import { addSet, applyFix, estimateFor, changeStake, removeBet } from "./saved.js";

// まとまりの目印（レース名だけのとき）
const K = race => `|${race}`;

const h = num => ({ num, name:`馬${num}` });
const bet = (btId, nums, stake, odds) => ({ btId, stake, odds, combo:nums.map(h) });
const base = () => [
  { id:1, race:"A", axes:[1], bets:[bet("wide", [1, 2], 200, 2.5), bet("umaren", [1, 3], 100, 8)] },
  { id:2, race:"B", axes:[4], bets:[bet("wide", [4, 5], 100, 3)] },
  { id:3, race:"A", axes:[1], bets:[bet("wide", [1, 2], 100, 2.5)] },
];

describe("保存した買い目", () => {
  it("保存すると、金額は数値になり、馬は番号と名前だけ残る", () => {
    const list = [{ btId:"wide", stake:"300", odds:2.5, combo:[{ num:1, name:"馬1", odds:"3.0", mark:"◎" }, h(2)] }];
    expect(addSet([], { id:9, race:"A", axes:[1], list })).toEqual([{ id:9, race:"A", axes:[1], bets:[bet("wide", [1, 2], 300, 2.5)] }]);
  });
  it("金額の増減は、100円より下にならない", () => {
    expect(changeStake(base(), 1, 0, 100)[0].bets[0].stake).toBe(300);
    expect(changeStake(base(), 1, 1, -100)[0].bets[1].stake).toBe(100);
  });
  it("最後の1点を消すと、その保存ごとなくなる", () => {
    expect(removeBet(base(), 1, 0)[0].bets).toEqual([bet("umaren", [1, 3], 100, 8)]);
    expect(removeBet(base(), 2, 0).map(x => x.id)).toEqual([1, 3]);
  });
  it("重複をまとめる直し方は、同じレースの通し番号で反映する", () => {
    // レースAの通し番号は 0,1（1回目）と 2（2回目）
    const out = applyFix(base(), K("A"), [0, 2], { btId:"wide", nums:[1, 2], stake:300, odds:2.5 });
    expect(out.map(x => x.id)).toEqual([1, 2]);
    expect(out[0].bets).toEqual([bet("wide", [1, 2], 300, 2.5), bet("umaren", [1, 3], 100, 8)]);
    expect(out[1]).toEqual(base()[1]);
  });
  it("削除だけの直し方もできる", () => {
    expect(applyFix(base(), K("B"), [0]).map(x => x.id)).toEqual([1, 3]);
  });
  it("目安オッズは、取り込み中のレースの馬と一致するときだけ出す", () => {
    const active = [1, 2, 3, 4].map(n => ({ ...h(n), odds:String(n * 2) }));
    const add = { btId:"umaren", nums:[1, 2] };
    expect(estimateFor(base(), { raceName:"A", active }, K("A"), add)).toBeGreaterThan(1);
    expect(estimateFor(base(), { raceName:"B", active }, K("A"), add)).toBeNull();
    expect(estimateFor(base(), { raceName:"A", active:active.map(x => ({ ...x, name:"別の馬" })) }, K("A"), add)).toBeNull();
  });
});
