import { describe, it, expect, afterEach } from "vitest";
import { loadState, saveState, clearState, restoreState } from "./storage.js";
import { makeHorses } from "./bets.js";

const fakeStorage = () => {
  const m = new Map();
  return { getItem:k => m.get(k) ?? null, setItem:(k, v) => m.set(k, String(v)), removeItem:k => m.delete(k) };
};
afterEach(() => { delete globalThis.localStorage; });

describe("端末への保存", () => {
  it("保存した内容を読み出せて、消せる", () => {
    globalThis.localStorage = fakeStorage();
    saveState({ raceName:"A" });
    expect(loadState()).toEqual({ raceName:"A" });
    clearState();
    expect(loadState()).toBeNull();
  });
  it("保存が使えない端末でも、例外を出さない", () => {
    saveState({ raceName:"A" });
    clearState();
    expect(loadState()).toBeNull();
  });
  it("保存がなければ初期値", () => {
    expect(restoreState(null)).toEqual({ raceName:"", oddsTime:null, count:18, horses:makeHorses(), screen:"input", saved:[], patternBudget:"1000" });
  });
  it("保存があれば引き継ぐ。馬番の数は、取り込み済みのときだけ", () => {
    expect(restoreState({ count:12 }).count).toBe(18);
    expect(restoreState({ count:12, oddsTime:1 }).count).toBe(12);
    expect(restoreState({ screen:"bets" }).screen).toBe("saved");
    expect(restoreState({ screen:"ai" }).screen).toBe("ai");
  });
});
