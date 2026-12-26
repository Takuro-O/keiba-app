import { describe, it, expect } from "vitest";
import { checkBets } from "./check.js";

const bet = (btId, nums, stake = 100, odds) => ({ btId, nums, stake, odds });

describe("もったいない買い方の指摘", () => {
  it("同じ買い目（順番を問わない券種は、順番が違っても同じ）", () => {
    expect(checkBets([bet("wide", [3, 9]), bet("wide", [9, 3])])).toHaveLength(1);
    expect(checkBets([bet("umatan", [3, 9]), bet("wide", [3, 9])])).toHaveLength(0);
  });
  it("馬単の表裏と、三連単の6通り", () => {
    expect(checkBets([bet("umatan", [1, 3]), bet("umatan", [3, 1])])[0].text).toContain("馬連 1-3");
    const six = [[1,2,3],[1,3,2],[2,1,3],[2,3,1],[3,1,2],[3,2,1]].map(n => bet("sanrentan", n));
    expect(checkBets(six)[0].text).toContain("三連複 1-2-3");
    expect(checkBets(six.slice(1))).toHaveLength(0);
  });
  it("当たっても元が取れない買い目", () => {
    const r = checkBets([bet("wide", [1, 2], 100, 1.5), bet("umaren", [5, 6], 900, 10)]);
    expect(r).toHaveLength(1);
    expect(r[0].text).toContain("ワイド 1-2");
  });
  it("同時に当たる分を足して元が取れるなら、指摘しない", () => {
    expect(checkBets([bet("wide", [1, 2], 100, 1.5), bet("umaren", [1, 2], 100, 3)])).toHaveLength(0);
  });
  it("オッズがない買い目があるときは、払戻の指摘をしない", () => {
    expect(checkBets([bet("wide", [1, 2], 100, 1.1), bet("tansho", [5], 900)])).toHaveLength(0);
  });
  it("採用したときの直し方：重複は金額を足し、買い切りは1点に置き換える", () => {
    const [dup] = checkBets([bet("wide", [3, 9], 200), bet("wide", [9, 3], 300)]);
    expect(dup.fix.remove).toEqual([0, 1]);
    expect(dup.fix.add.stake).toBe(500);
    const [both] = checkBets([bet("umatan", [1, 3]), bet("wide", [5, 6]), bet("umatan", [3, 1], 200)]);
    expect(both.fix.remove).toEqual([0, 2]);
    expect(both.fix.add).toMatchObject({ btId:"umaren", nums:[1, 3], stake:300 });
  });
});
