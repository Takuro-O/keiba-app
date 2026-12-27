// 端末（localStorage）への保存と読み出し。テストは storage.test.js
import { restoreHorses } from "./horses.js";

const STORAGE_KEY = "keiba-app-v1";

// 容量超過やプライベートモードでは使えないことがあるので、失敗しても画面は動かす
export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
export function saveState(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* 無視 */ }
}
export function clearState() {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* 無視 */ }
}

/** 保存した内容から、起動時の状態を作る。保存がない項目は初期値 */
export function restoreState(stored) {
  return {
    raceName:      stored?.raceName ?? "",
    oddsTime:      stored?.oddsTime ?? null,
    count:         stored?.oddsTime ? stored.count : 18,   // 表示する馬番の数
    horses:        restoreHorses(stored?.horses),
    screen:        { ai:"ai", saved:"saved", bets:"saved" }[stored?.screen] ?? "input",
    saved:         stored?.saved ?? [],
    patternBudget: stored?.patternBudget ?? "1000",        // 合計予算
  };
}
