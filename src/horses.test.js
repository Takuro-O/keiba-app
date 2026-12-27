import { describe, it, expect } from "vitest";
import { makeHorses } from "./bets.js";
import { restoreHorses, activeHorses, setHorse, toggleHorseMark, importHorses, shownCount } from "./horses.js";

const marks = horses => horses.filter(h => h.mark).map(h => `${h.num}${h.mark}`);
const parsed = list => ({ horses:list.map(([num, name, scratched = false]) => ({ num, name, odds:"2.0", scratched })) });

describe("馬の入力と印", () => {
  it("保存がなければ空の18頭。以前の版の印は○にまとめる", () => {
    expect(restoreHorses(undefined)).toEqual(makeHorses());
    const stored = makeHorses().map((h, i) => ({ ...h, mark:["◎", "▲", ""][i] ?? "" }));
    expect(marks(restoreHorses(stored))).toEqual(["1◎", "2○"]);
  });
  it("出走馬は、表示範囲で入力がある馬。取消は除く", () => {
    let horses = setHorse(makeHorses(), 0, "name", "A");
    horses = setHorse(horses, 1, "name", "B");
    horses = setHorse(horses, 1, "scratched", true);
    horses = setHorse(horses, 7, "odds", "3.0");
    expect(activeHorses(horses, 6).map(h => h.num)).toEqual([1]);
    expect(activeHorses(horses, 18).map(h => h.num)).toEqual([1, 8]);
  });
  it("◎は2頭まで。3頭目を付けると、先に付けた方が外れる", () => {
    let horses = toggleHorseMark(makeHorses(), 4, "◎", 1);
    horses = toggleHorseMark(horses, 1, "◎", 2);
    horses = toggleHorseMark(horses, 2, "◎", 3);
    expect(marks(horses)).toEqual(["2◎", "3◎"]);
  });
  it("同じ印をもう一度押すと外れる", () => {
    const once = toggleHorseMark(makeHorses(), 0, "○", 1);
    expect(marks(toggleHorseMark(once, 0, "○", 2))).toEqual([]);
  });
  it("取り込み直すと、同じ馬の印は残り、違う馬と取消馬の印は外れる", () => {
    let horses = importHorses(makeHorses(), parsed([[1, "A"], [2, "B"], [3, "C"]]));
    for (const i of [0, 1, 2]) horses = toggleHorseMark(horses, i, "○", i);
    const next = importHorses(horses, parsed([[1, "A"], [2, "別の馬"], [3, "C", true], [19, "範囲外"]]));
    expect(marks(next)).toEqual(["1○"]);
    expect(next.length).toBe(18);
  });
  it("表示する馬番は6〜18", () => {
    expect([3, 12, 20].map(shownCount)).toEqual([6, 12, 18]);
  });
});
