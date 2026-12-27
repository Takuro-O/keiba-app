import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseShutuba } from "./parse.js";
import { makeOddsModel } from "./oddsModel.js";
import { planMix, MIX_MAXPTS, DEFAULT_TIERS, tierLabel, calcPayout } from "./logic.js";
import { comboOdds } from "./bets.js";
import { nextPoint, canIncrease, stepAction } from "./points.js";

const active = parseShutuba(readFileSync(new URL("./__fixtures__/shutuba.txt", import.meta.url), "utf-8")).horses.filter(h => !h.scratched);
const byNum = n => active.find(h => h.num === n);
const honmei = [byNum(12)], partners = [3, 1, 9, 10].map(byNum);
const model = makeOddsModel(active);
const oddsOf = (combo, btId) => comboOdds(combo, btId, model);
const types = ["wide", "umaren", "sanrentan"];
const make = budget => ({ types, pts:{ ...MIX_MAXPTS }, tiers:{ ...DEFAULT_TIERS }, budget, honmei, partners, active, oddsOf,
  result:planMix(types, MIX_MAXPTS, budget, honmei, partners, active, oddsOf, DEFAULT_TIERS) });
// 100円だけ余っている状態
const spare = () => { const c = make(1000); return { ...c, budget:c.result.total + 100 }; };

describe("点数の増減", () => {
  it("残りがあれば、まだ入っていない同じ案の買い目を足す", () => {
    const ctx = spare();
    const add = nextPoint("wide", ctx);
    const used = ctx.result.plans.find(x => x.btId === "wide").combos.map(c => c.map(h => h.num).join("-"));
    expect(used.includes(add.combo.map(h => h.num).join("-"))).toBe(false);
    expect(tierLabel(calcPayout(add.odds, 100), ctx.budget)).toBe("梅");
    expect(canIncrease("wide", ctx)).toBe(true);
    expect(stepAction("wide", 1, false, ctx)).toEqual({ type:"add", row:{ nums:add.combo.map(h => h.num), stake:100 } });
  });
  it("残りがなければ足さず、券種の枠の中で組み直す", () => {
    const ctx = make(1000);
    const full = { ...ctx, budget:ctx.result.total };
    const n = full.result.plans.find(x => x.btId === "wide").combos.length;
    expect(nextPoint("wide", full)).toBeNull();
    expect(stepAction("wide", -1, false, full)).toEqual({ type:"repick", points:Math.max(1, n - 1) });
  });
  it("手で直した券種の−は、最後の1点を消す", () => {
    expect(stepAction("wide", -1, true, make(1000))).toEqual({ type:"removeLast" });
  });
  it("単勝は足さない。組めていない券種は増やせない", () => {
    const ctx = spare();
    expect(nextPoint("tansho", ctx)).toBeNull();
    expect(canIncrease("wide", { ...ctx, budget:0, result:null })).toBe(false);
  });
});
