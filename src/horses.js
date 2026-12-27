// 馬の入力・印・取り込みの操作。画面に依存しない純粋な関数（テストは horses.test.js）
// horses: 18頭分の [{ num, name, odds, mark, scratched?, axisAt? }]
import { makeHorses } from "./bets.js";

/** 端末に保存した内容から馬の一覧を作る。以前の版の印（◎以外）は○にまとめる */
export function restoreHorses(stored) {
  return Array.isArray(stored) && stored.length === 18
    ? stored.map(h => h.mark && h.mark !== "◎" ? { ...h, mark:"○" } : h)
    : makeHorses();
}

/** 出走馬。取消馬と、何も入力していない行は除く */
export function activeHorses(horses, count) {
  return horses.slice(0, count).filter(h => !h.scratched && (h.name || h.odds || h.mark));
}

export function setHorse(horses, i, field, val) {
  const n = [...horses];
  n[i] = { ...n[i], [field]:val };
  return n;
}

/** 印を付け外しする。now は印を付けた順を覚えるための時刻 */
export function toggleHorseMark(horses, i, mark, now) {
  // ◎は2頭まで。3頭目を付けたら、先に付けた方を外す
  const axes = horses.map((h, j) => ({ h, j })).filter(x => x.h.mark === "◎" && x.j !== i)
    .sort((a, b) => (a.h.axisAt || 0) - (b.h.axisAt || 0));
  const drop = mark === "◎" && horses[i].mark !== "◎" && axes.length >= 2 ? axes[0].j : -1;
  return horses.map((h, j) => {
    if (j === i) return { ...h, mark: h.mark === mark ? "" : mark, axisAt: now };
    if (j === drop) return { ...h, mark:"" };
    return h;
  });
}

/** 出馬表の解析結果を取り込む */
export function importHorses(horses, parsed) {
  const next = makeHorses();
  parsed.horses.forEach(h => {
    const i = h.num - 1;
    if (i < 0 || i >= 18) return;
    const old = horses[i];
    // 同じ馬（または未入力だった枠）の印は引き継ぐ。取消馬の印は外す
    const keep = !h.scratched && old.mark && (!old.name || old.name === h.name);
    next[i] = { ...next[i], name:h.name, odds:h.odds,
                scratched:h.scratched, mark:keep ? old.mark : "" };
  });
  return next;
}

/** 取り込んだ後に表示する馬番の数（6〜18） */
export const shownCount = maxNum => Math.min(18, Math.max(maxNum, 6));
