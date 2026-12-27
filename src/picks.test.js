import { describe, it, expect } from "vitest";
import { pickHorses } from "./picks.js";
import { planMix } from "./logic.js";

const h = (num, odds, mark = "", name = `馬${num}`) => ({ num, odds, mark, name });
const nums = list => list.map(x => x.num);

describe("軸と相手の選び方", () => {
  it("○がなければ、オッズの低い順に4頭を相手にする", () => {
    const p = pickHorses([h(1, "9.0", "◎"), h(2, "30.0"), h(3, "5.0"), h(4, "2.0"), h(5, ""), h(6, "7.0"), h(7, "50.0")]);
    expect([nums(p.honmei), nums(p.partners), nums(p.filler), p.autoCount]).toEqual([[1], [4, 3, 6, 2], [4, 3, 6, 2], 0]);
  });
  it("○が1頭でもあれば、印のない馬は足さない", () => {
    const p = pickHorses([h(1, "9.0", "◎"), h(2, "30.0", "○"), h(3, "5.0"), h(4, "2.0")]);
    expect([nums(p.partners), nums(p.filler), p.strict]).toEqual([[2], [], true]);
  });
  it("相手が4頭以上なら、補わない", () => {
    const p = pickHorses([h(1, "2.0", "◎"), ...[2, 3, 4, 5].map(n => h(n, "5.0", "○")), h(6, "3.0")]);
    expect([nums(p.partners), nums(p.filler)]).toEqual([[2, 3, 4, 5], []]);
  });
  it("○だけなら、軸は空で、補わない", () => {
    const p = pickHorses([h(1, "2.0", "○"), h(2, "3.0")]);
    expect([nums(p.honmei), nums(p.partners), nums(p.filler)]).toEqual([[], [1], []]);
  });
  it("印がなければ、オッズ上位4頭を◎○にする", () => {
    const p = pickHorses([h(1, "8.0"), h(2, "2.0"), h(3, ""), h(4, "4.0"), h(5, "3.0"), h(6, "1.5", "", "")]);
    // 馬名のない6番は、自動の印には入らず、相手の補充には入る
    expect([nums(p.honmei), nums(p.partners), nums(p.filler), p.autoCount]).toEqual([[2], [5, 4, 1, 6], [6], 4]);
  });
  it("印も馬名もなければ null", () => {
    expect(pickHorses([h(1, "2.0", "", "")])).toBeNull();
    expect(pickHorses([])).toBeNull();
  });
});

describe("◎と○だけに絞る", () => {
  const hs = [1, 2].map(num => h(num, "3.0"));
  it("◎1頭・○1頭でも、ワイドは1点組める", () => {
    const p = planMix(["wide"], { wide:3 }, 500, hs[0], [hs[1]], hs, null, undefined, 16);
    expect(p.plans[0].combos.map(nums)).toEqual([[1, 2]]);
  });
});
