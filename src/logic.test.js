import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseShutuba } from "./parse.js";
import { makeOddsModel } from "./oddsModel.js";
import { tierLabel, combinations, permutations, calcPayout, getMinHorses, mixCombos, planMix, MIX_MAXPTS } from "./logic.js";

const r = parseShutuba(readFileSync(new URL("./__fixtures__/shutuba.txt", import.meta.url), "utf-8"));
const active = r.horses.filter(h => !h.scratched);
const byNum = n => active.find(h => h.num === n);
const honmei = byNum(12);
const partners = [3, 1, 9, 10].map(byNum);

describe("基本の計算", () => {
  it("払戻は10円未満切り捨て", () => {
    expect(calcPayout(3.1, 200)).toBe(620);
    expect(calcPayout(2.55, 100)).toBe(250);
    expect(calcPayout(0, 100)).toBeNull();
    expect(calcPayout(2.3, 100)).toBe(230);
    for (let t = 10; t <= 10000; t++) expect(calcPayout(t / 10, 700)).toBe(t * 70);
  });
  it("券種ごとの最小頭数", () => {
    expect(getMinHorses("sanrentan")).toBe(4);
    expect(getMinHorses("wide")).toBe(3);
    expect(getMinHorses("tansho")).toBe(1);
  });
  it("組み合わせと順列の数", () => {
    expect(combinations([1, 2, 3, 4], 2).length).toBe(6);
    expect(permutations([1, 2, 3, 4], 2).length).toBe(12);
  });
});

describe("相手のずらし方", () => {
  it("ワイド2点と馬連1点で、相手が重ならない", () => {
    const pts = { ...MIX_MAXPTS };
    const wide = mixCombos("wide", honmei, partners, pts).map(c => c[1].num);
    const umaren = mixCombos("umaren", honmei, partners, pts).map(c => c[1].num);
    expect(wide).toEqual([3, 1]);
    expect(umaren).toEqual([9]);
  });
  it("三連単は◎1着固定で、重複しない", () => {
    const c = mixCombos("sanrentan", honmei, partners, { ...MIX_MAXPTS, sanrentan: 12 });
    expect(c.length).toBe(12);
    expect(c.every(x => x[0].num === 12)).toBe(true);
    expect(new Set(c.map(x => x.map(h => h.num).join("-"))).size).toBe(12);
  });
});

describe("planMix 予算配分", () => {
  const types = ["wide", "umaren", "sanrentan"];
  const run = budget => planMix(types, { ...MIX_MAXPTS }, budget, honmei, partners, active, null);

  it("1000円で6点、合計は1000円", () => {
    const p = run(1000);
    expect(p.plans.reduce((a, x) => a + x.combos.length, 0)).toBe(6);
    expect(p.total).toBe(1000);
  });
  it("どの予算でも、合計が予算以内で、賭け金は100円単位", () => {
    for (const b of [300, 500, 1000, 1700, 3000, 10000]) {
      const p = run(b);
      expect(p.total).toBeLessThanOrEqual(b);
      for (const pl of p.plans) for (const s of pl.stakes) { expect(s).toBeGreaterThanOrEqual(100); expect(s % 100).toBe(0); }
    }
  });
  it("予算が足りない券種は外れる", () => {
    const p = run(300);
    expect(p.plans.length).toBeLessThan(3);
  });
  it("◎がなければ null", () => {
    expect(planMix(types, { ...MIX_MAXPTS }, 1000, undefined, partners, active, null)).toBeNull();
  });
  it("頭数が足りない券種は組まない", () => {
    const four = active.slice(0, 3);
    const p = planMix(["sanrentan"], { ...MIX_MAXPTS }, 1000, four[0], four.slice(1), four, null);
    expect(p).toBeNull();
  });
});


describe("梅竹松の案", () => {
  const model = makeOddsModel(active);
  const oddsOf = (combo, btId) => (btId === "tansho" ? Number(combo[0].odds) : model(combo, btId)?.mid ?? null);
  const types = ["wide", "umaren", "sanrentan"];
  const run = (tiers, budget = 1000) => planMix(types, { ...MIX_MAXPTS }, budget, honmei, partners, active, oddsOf, tiers);
  const multiples = (p, id) => { const pl = p.plans.find(x => x.btId === id); return pl.combos.map((c, j) => calcPayout(oddsOf(c, id), pl.stakes[j]) / 1000); };

  it("梅案は、どの買い目も予算の1倍以上3倍未満。組めない券種は買い目を出さない", () => {
    const p = run({ wide:"梅", umaren:"梅", sanrentan:"梅" });
    expect(p.plans.length).toBeGreaterThan(0);
    for (const pl of p.plans) for (const m of multiples(p, pl.btId)) { expect(m).toBeGreaterThanOrEqual(1); expect(m).toBeLessThan(3); }
    for (const sk of p.skipped) expect(p.plans.some(x => x.btId === sk.btId)).toBe(false);
  });
  it("三連単は、梅だと買い目に何も入れない", () => {
    const p = run({ wide:"梅", umaren:"梅", sanrentan:"梅" });
    expect(p.skipped.map(x => x.btId)).toContain("sanrentan");
  });
  it("竹案は、予算の3倍以上9倍未満", () => {
    const p = run({ wide:"竹", umaren:"竹", sanrentan:"竹" });
    for (const id of types) for (const m of multiples(p, id)) { expect(m).toBeGreaterThanOrEqual(3); expect(m).toBeLessThan(9); }
  });
  it("松案は、予算の9倍以上", () => {
    const p = run({ wide:"松", umaren:"松", sanrentan:"松" });
    for (const id of types) for (const m of multiples(p, id)) expect(m).toBeGreaterThanOrEqual(9);
  });
  it("初期の案（ワイド梅・馬連竹・三連単松）で、合計は予算以内", () => {
    const p = run(undefined);
    expect(p.total).toBeLessThanOrEqual(1000);
    for (const pl of p.plans) for (const s of pl.stakes) { expect(s).toBeGreaterThanOrEqual(100); expect(s % 100).toBe(0); }
  });
  it("馬連は、ワイドと同じ相手を避ける", () => {
    const p = run({ wide:"梅", umaren:"梅", sanrentan:"松" });
    const w = p.plans.find(x => x.btId === "wide").combos.map(c => c[1].num);
    const u = p.plans.find(x => x.btId === "umaren").combos.map(c => c[1].num);
    expect(u.some(n => w.includes(n))).toBe(false);
  });
  it("オッズが使えないときは、案を使わず、印の順に並べる", () => {
    const q = planMix(types, { ...MIX_MAXPTS }, 1000, honmei, partners, active, null);
    expect(q.plans.reduce((a, x) => a + x.combos.length, 0)).toBe(6);
  });
});

describe("tierLabel 松竹梅", () => {
  it("払戻が投資額の倍率で決まる", () => {
    expect(tierLabel(9000, 1000)).toBe("松");
    expect(tierLabel(3000, 1000)).toBe("竹");
    expect(tierLabel(2999, 1000)).toBe("梅");
    expect(tierLabel(1000, 1000)).toBe("梅");
    expect(tierLabel(999, 1000)).toBe("元割れ");
    expect(tierLabel(null, 1000)).toBeNull();
  });
});

describe("元割れの買い目を外す", () => {
  const model = makeOddsModel(active);
  const oddsOf = (combo, btId) => (btId === "tansho" ? Number(combo[0].odds) : model(combo, btId)?.mid ?? null);
  const types = ["wide", "umaren", "sanrentan"];
  const p = planMix(types, { ...MIX_MAXPTS }, 1000, honmei, partners, active, oddsOf);

  it("残った買い目は、当たれば投資額以上になる", () => {
    expect(p).not.toBeNull();
    for (const pl of p.plans) pl.combos.forEach((c, j) => {
      expect(tierLabel(calcPayout(oddsOf(c, pl.btId), pl.stakes[j]), p.total)).not.toBe("元割れ");
    });
  });
  it("合計は予算以内で、賭け金は100円単位", () => {
    expect(p.total).toBeLessThanOrEqual(1000);
    for (const pl of p.plans) for (const s of pl.stakes) { expect(s).toBeGreaterThanOrEqual(100); expect(s % 100).toBe(0); }
  });
  it("オッズが使えないときは、外さない", () => {
    const q = planMix(types, { ...MIX_MAXPTS }, 1000, honmei, partners, active, null);
    expect(q.plans.reduce((a, x) => a + x.combos.length, 0)).toBe(6);
  });
});

describe("1点ずつ案を変える", () => {
  const model = makeOddsModel(active);
  const oddsOf = (combo, btId) => model(combo, btId)?.mid ?? null;
  const plan = tiers => planMix(["wide"], { wide:2 }, 1000, honmei, partners, active, oddsOf, tiers);
  it("ワイド2点を、梅と松にできる", () => {
    const p = plan({ wide:["梅", "松"] }).plans[0];
    expect(p.combos.length).toBe(2);
    expect(p.slotTiers).toEqual(["梅", "松"]);
    const m = p.combos.map((c, j) => oddsOf(c, "wide") * p.stakes[j] / 1000);
    expect(m[0]).toBeGreaterThanOrEqual(1); expect(m[0]).toBeLessThan(3);
    expect(m[1]).toBeGreaterThanOrEqual(9);
  });
  it("同じ買い目を2回選ばない", () => {
    const p = plan({ wide:["松", "松"] }).plans[0];
    expect(new Set(p.combos.map(c => c[1].num)).size).toBe(p.combos.length);
  });
  it("全点同じ案なら、文字列でも配列でも同じ結果", () => {
    const a = plan({ wide:"梅" }).plans[0], b = plan({ wide:["梅", "梅"] }).plans[0];
    expect(b.combos.map(c => c[1].num)).toEqual(a.combos.map(c => c[1].num));
    expect(b.stakes).toEqual(a.stakes);
  });
  it("賭け金の合計は、券種の予算を超えない", () => {
    const p = plan({ wide:["梅", "松"] });
    expect(p.total).toBeLessThanOrEqual(1000);
  });
});

describe("2頭軸", () => {
  const axes = [byNum(12), byNum(3)];
  const others = [1, 9, 10].map(byNum);
  const model = makeOddsModel(active);
  const oddsOf = (combo, btId) => (btId === "tansho" ? Number(combo[0].odds) : model(combo, btId)?.mid ?? null);
  const hasBoth = c => [12, 3].every(n => c.some(h => h.num === n));
  const all = ["tansho", "wide", "umaren", "umatan", "sanrenpuku", "sanrentan"];

  it("三連系は、どの買い目にも軸2頭が入り、重複しない", () => {
    for (const odds of [null, oddsOf]) {
      const p = planMix(["sanrenpuku", "sanrentan"], { ...MIX_MAXPTS }, 3000, axes, others, active, odds,
        { sanrenpuku:"松", sanrentan:"松" });
      expect(p.plans.length).toBe(2);
      for (const pl of p.plans) {
        expect(pl.combos.every(hasBoth)).toBe(true);
        expect(new Set(pl.combos.map(c => c.map(h => h.num).join("-"))).size).toBe(pl.combos.length);
      }
    }
  });
  it("馬連は、軸どうしの組が先頭。馬単は表裏", () => {
    expect(mixCombos("umaren", axes, others, { umaren:1 })[0].map(h => h.num)).toEqual([12, 3]);
    expect(mixCombos("umatan", axes, others, { umatan:2 }).map(c => c.map(h => h.num))).toEqual([[12, 3], [3, 12]]);
  });
  it("相手が1頭でも三連複が組める", () => {
    const p = planMix(["sanrenpuku"], { ...MIX_MAXPTS }, 1000, axes, others.slice(0, 1), active, null);
    expect(p.plans[0].combos.length).toBe(1);
  });
  it("全券種でも、合計は予算以内", () => {
    for (const b of [1000, 3000, 5000]) expect(planMix(all, { ...MIX_MAXPTS }, b, axes, others, active, oddsOf).total).toBeLessThanOrEqual(b);
  });
});
