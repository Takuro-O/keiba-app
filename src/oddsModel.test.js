import { describe, it, expect } from "vitest";
import { makeOddsModel } from "./oddsModel.js";

const horses = [2.0, 4.0, 5.0, 8.0, 12.0, 20.0].map((o, i) => ({ num: i + 1, odds: o }));
const model = makeOddsModel(horses);
const pick = (...ns) => ns.map(n => horses[n - 1]);

describe("makeOddsModel", () => {
  it("全馬のオッズが揃わなければ null", () => {
    expect(makeOddsModel([{ num: 1, odds: 2 }, { num: 2, odds: "" }, { num: 3, odds: 5 }])).toBeNull();
  });
  it("人気馬どうしのほうが、人気薄どうしよりオッズが低い", () => {
    expect(model(pick(1, 2), "umaren").mid).toBeLessThan(model(pick(5, 6), "umaren").mid);
  });
  it("low < mid < high で、mid は1以上", () => {
    const e = model(pick(1, 2, 3), "sanrentan");
    expect(e.low).toBeLessThan(e.mid);
    expect(e.mid).toBeLessThan(e.high);
    expect(e.mid).toBeGreaterThanOrEqual(1);
  });
  it("馬連の全組み合わせの確率の合計が、ほぼ1になる", () => {
    let sum = 0;
    for (let i = 1; i <= 6; i++) for (let j = i + 1; j <= 6; j++) sum += 0.775 / model(pick(i, j), "umaren").mid;
    expect(sum).toBeGreaterThan(0.95);
    expect(sum).toBeLessThan(1.05);
  });
  it("同じ馬が重なる買い目は null", () => {
    expect(model([horses[0], horses[0]], "umaren")).toBeNull();
  });
});
