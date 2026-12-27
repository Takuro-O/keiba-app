import { describe, it, expect } from "vitest";
import { namesOf, sameRace, isCurrentRace, raceGroups, groupKey } from "./races.js";
import { addSet } from "./saved.js";

const horses = names => names.map((name, i) => ({ num:i + 1, name }));
const raceA = horses(["ア", "イ", "ウ", "エ"]);
const raceB = horses(["カ", "キ", "ク", "ケ"]);
const list = hs => [{ btId:"wide", stake:100, odds:2, combo:[hs[0], hs[1]] }];
const save = (saved, id, race, hs) => addSet(saved, { id, race, axes:[1], list:list(hs), runners:namesOf(hs) });

describe("レースの見分け", () => {
  it("馬名が同じなら同じレース。1頭の書き直しは同じとみなし、全部違えば別", () => {
    expect(sameRace(namesOf(raceA), namesOf(horses(["ア", "イ", "ウ", "え"])))).toBe(true);
    expect(sameRace(namesOf(raceA), namesOf(raceB))).toBe(false);
    expect(sameRace({}, namesOf(raceB))).toBe(true);
  });
  it("レース名がなくても、別の出馬表の保存は分かれる", () => {
    let saved = save([], 1, "", raceA);
    saved = save(saved, 2, "", raceB);
    saved = save(saved, 3, "", raceA);
    expect(groupKey(saved[0])).toBe(groupKey(saved[2]));
    expect(groupKey(saved[0])).not.toBe(groupKey(saved[1]));
    expect(raceGroups(saved).map(g => g.label)).toEqual(["レース名なし", "レース名なし（2）"]);
    expect(saved.map(x => isCurrentRace(x, "", raceB))).toEqual([false, true, false]);
  });
  it("以前の版で保存した分は、同じ馬なら今の保存とまとまる", () => {
    const old = [{ id:1, race:"R", axes:[1], bets:list(raceA) }];
    expect(groupKey(save(old, 2, "R", raceA)[1])).toBe(groupKey(old[0]));
    expect(groupKey(save(old, 2, "R", raceB)[1])).not.toBe(groupKey(old[0]));
    expect(isCurrentRace(old[0], "R", raceB)).toBe(false);
  });
});
