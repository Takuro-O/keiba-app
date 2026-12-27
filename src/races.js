// どの出馬表（レース）の買い目かを見分ける。テストは races.test.js
// 馬番→馬名の対応で比べる。レース名が同じでも、馬が違えば別のレース

/** 馬の一覧から { 馬番: 馬名 } を作る（馬名のない枠は除く） */
export const namesOf = horses => Object.fromEntries(horses.filter(h => h.name).map(h => [h.num, h.name]));

/** 両方に馬名がある馬番のうち、半分より多くが同じ名前なら同じレース。比べる馬がなければ同じとみなす */
export function sameRace(a, b) {
  const nums = Object.keys(a).filter(n => a[n] && b[n]);
  return !nums.length || nums.filter(n => a[n] === b[n]).length * 2 > nums.length;
}

/** 保存1回分の馬名。以前の版で保存した分は、買い目に入っている馬から作る */
export const runnersOf = entry => entry.runners ?? namesOf(entry.bets.flatMap(b => b.combo));

/** いま画面にあるレースの保存かどうか */
export const isCurrentRace = (entry, raceName, horses) => entry.race === raceName && sameRace(runnersOf(entry), namesOf(horses));

/** 保存タブでまとめる単位 */
export const groupKey = entry => `${entry.raceKey ?? ""}|${entry.race}`;

/** 保存した順に、まとめる単位の一覧を返す。同じ見出しが重なるときは番号を付ける */
export function raceGroups(saved) {
  const groups = new Map();
  for (const x of saved) if (!groups.has(groupKey(x))) groups.set(groupKey(x), x.race || "レース名なし");
  const seen = {};
  return [...groups].map(([key, name]) => {
    seen[name] = (seen[name] || 0) + 1;
    return { key, label:seen[name] > 1 ? `${name}（${seen[name]}）` : name };
  });
}
