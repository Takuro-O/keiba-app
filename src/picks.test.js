import { describe, it, expect } from "vitest";
import { pickHorses } from "./picks.js";

const h = (num, odds, mark = "", name = `馬${num}`) => ({ num, odds, mark, name });
const nums = list => list.map(x => x.num);

describe("軸と相手の選び方", () => {
  it("印の通りに選び、相手が4頭に満たなければオッズの低い順に補う", () => {
    const p = pickHorses([h(1, "9.0", "◎"), h(2, "30.0", "○"), h(3, "5.0"), h(4, "2.0"), h(5, ""), h(6, "7.0"), h(7, "50.0")]);
    expect([nums(p.honmei), nums(p.partners), nums(p.filler), p.autoCount]).toEqual([[1], [2, 4, 3, 6], [4, 3, 6], 0]);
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
