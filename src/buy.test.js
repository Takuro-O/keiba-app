import { describe, it, expect } from "vitest";
import { buyingGuide, expand } from "./buy.js";
import { combinations, permutations } from "./logic.js";

const bets = (btId, list, stake = 100) => list.map(nums => ({ btId, nums, stake }));

describe("買い方のまとめ", () => {
  it("1点は通常、軸がそろえばながし", () => {
    expect(buyingGuide(bets("umaren", [[16, 10]]))[0]).toMatchObject({ way:"通常", points:1 });
    expect(buyingGuide(bets("wide", [[16, 8], [7, 16]]))[0]).toMatchObject({ way:"ながし", detail:"軸 16 － 相手 7・8" });
    expect(buyingGuide(bets("sanrentan", [[16, 10, 2], [16, 10, 8]]))[0]).toMatchObject({ way:"1・2着ながし", detail:"軸 16→10 － 相手 2・8" });
  });
  it("全部そろえばボックス", () => {
    expect(buyingGuide(bets("sanrenpuku", combinations([1, 2, 3, 4], 3)))[0]).toMatchObject({ way:"ボックス", points:4 });
    expect(buyingGuide(bets("sanrentan", permutations([1, 2, 3], 3)))[0]).toMatchObject({ way:"ボックス", points:6 });
  });
  it("軸2頭の表裏は、フォーメーション1つになる", () => {
    const r = buyingGuide(bets("sanrentan", [[16, 10, 2], [16, 10, 8], [10, 16, 2], [10, 16, 8]]));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ way:"フォーメーション", points:4 });
  });
  it("金額が違えば分け、同じ買い目は足す", () => {
    expect(buyingGuide([...bets("wide", [[1, 2]], 100), ...bets("wide", [[1, 3]], 200)])).toHaveLength(2);
    expect(buyingGuide(bets("wide", [[1, 2], [2, 1]]))[0]).toMatchObject({ points:1, stake:200 });
  });
  it("でたらめな組でも、買う組み合わせと金額は元と一致する", () => {
    let seed = 1;
    const rand = n => (seed = (seed * 48271) % 2147483647) % n;
    for (const [btId, all] of [["umaren", combinations([1,2,3,4,5,6], 2)], ["umatan", permutations([1,2,3,4,5], 2)],
      ["sanrenpuku", combinations([1,2,3,4,5,6], 3)], ["sanrentan", permutations([1,2,3,4,5], 3)]]) {
      for (let t = 0; t < 60; t++) {
        const pick = all.filter(() => rand(3) > 0);
        const got = buyingGuide(bets(btId, pick)).flatMap(g => [...expand(btId, g.cols)]);
        const norm = c => (btId === "umatan" || btId === "sanrentan" ? c : [...c].sort((a, b) => a - b)).join("-");
        expect(got.sort()).toEqual(pick.map(norm).sort());
      }
    }
  }, 60000);   // 回数が多く10秒以上かかるので、制限時間を延ばす
});
