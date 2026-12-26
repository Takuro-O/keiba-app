import { describe, it, expect } from "vitest";
import { snapshot, restore, prune } from "./pins.js";
import { maxPoints } from "./logic.js";

const h = num => ({ num });
const active = [1, 2, 3].map(h);
const plans = [{ btId:"wide", combos:[[h(1), h(2)]], stakes:[200] }];
const sigOf = () => "a";

describe("手で直した買い目の固定", () => {
  it("写して戻すと、同じ内容になる", () => {
    const pins = snapshot(plans, sigOf);
    expect(restore(pins, "wide", "a", active)).toMatchObject({ stakes:[200], combos:[[{ num:1 }, { num:2 }]] });
  });
  it("条件が変わるか、馬がいなくなれば使わない", () => {
    const pins = snapshot(plans, sigOf);
    expect(restore(pins, "wide", "b", active)).toBeNull();
    expect(restore(pins, "wide", "a", [h(1)])).toBeNull();
    expect(prune(pins, () => "b")).toEqual({});
    expect(prune(pins, sigOf)).toBe(pins);
  });
});

describe("券種ごとの点数の上限", () => {
  it("1頭軸", () => {
    expect(maxPoints("tansho", 4, false)).toBe(1);
    expect(maxPoints("wide", 4, false)).toBe(4);
    expect(maxPoints("sanrenpuku", 4, false)).toBe(6);
    expect(maxPoints("sanrentan", 4, false)).toBe(12);
  });
  it("2頭軸", () => {
    expect(maxPoints("tansho", 4, true)).toBe(2);
    expect(maxPoints("wide", 4, true)).toBe(9);
    expect(maxPoints("umatan", 4, true)).toBe(10);
    expect(maxPoints("sanrenpuku", 4, true)).toBe(4);
  });
});
