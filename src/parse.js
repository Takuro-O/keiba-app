/**
 * ネットケイバ等の出馬表（人気／馬番／印／馬名／単勝オッズ／複勝オッズ）をコピーしたテキストを解析する。
 * セルの区切り（タブ・改行）が崩れていても読めるよう、トークン列として処理する。
 */
const isNum   = t => /^\d{1,2}$/.test(t);
const isOdds  = t => /^(\d{1,3}(,\d{3})+|\d+)\.\d+$/.test(t);
const isRange = t => /^[\d,]+\.\d+\s*[-–~〜～]\s*[\d,]+\.\d+$/.test(t);
const MARK    = /^[◎○〇▲△☆★✓×注]$/;
const CANCEL  = /^(取消|除外|出走取消|競走除外)$/;
const toNum   = t => String(t).replace(/,/g, "");

export function parseShutuba(text) {
  const src = String(text ?? "");
  // まずタブ・改行区切りで解析。読めなければ空白区切り（複勝の「1.2 - 1.4」は先に結合）で再試行
  let horses = parseTokens(src.split(/[\t\r\n]+/).map(t => t.trim()).filter(Boolean));
  if (!horses.length) {
    const merged = src.replace(/(\d)\s*[-–~〜～]\s*(\d)/g, "$1-$2");
    horses = parseTokens(merged.split(/\s+/).filter(Boolean));
  }
  if (!horses.length) throw new Error("馬の情報を読み取れませんでした。出馬表の表（馬番・馬名・オッズ）をコピーしてください");
  const scratched = horses.filter(h => h.scratched).length;
  return {
    horses,
    maxNum: Math.max(...horses.map(h => h.num)),
    runners: horses.length - scratched,
    scratched,
    withOdds: horses.filter(h => h.odds).length,
  };
}

function parseTokens(toks) {
  const byNum = new Map();
  let i = 0;
  while (i < toks.length) {
    const rank = toks[i], numT = toks[i + 1];
    if (!(isNum(rank) || /^-{1,2}$/.test(rank)) || !isNum(numT)) { i++; continue; }
    let j = i + 2;
    if (j < toks.length && MARK.test(toks[j])) j++;          // 印列（無視）
    const name = toks[j];
    if (!name || isOdds(name) || isRange(name) || isNum(name) || CANCEL.test(name)) { i++; continue; }
    j++;
    const h = { num:Number(numT), name, odds:"", fukuLow:"", fukuHigh:"", scratched:false };
    if (CANCEL.test(toks[j] ?? "")) { h.scratched = true; j++; }
    else {
      if (toks[j] && isOdds(toks[j]))        { h.odds = toNum(toks[j]); j++; }
      else if (toks[j] && /^-+$/.test(toks[j])) j++;          // オッズ未発表
      if (toks[j] && isRange(toks[j])) {
        const m = toNum(toks[j]).match(/(\d+\.\d+)\D+(\d+\.\d+)/);
        if (m) { h.fukuLow = m[1]; h.fukuHigh = m[2]; }
        j++;
      }
    }
    byNum.set(h.num, h);
    i = j;
  }
  return [...byNum.values()].sort((a, b) => a.num - b.num);
}
