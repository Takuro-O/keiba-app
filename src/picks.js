// 軸と相手の選び方。画面に依存しない純粋な関数（テストは picks.test.js）

const byOdds = (a, b) => (Number(a.odds) || 999) - (Number(b.odds) || 999);

/**
 * 出走馬の印から、軸と相手を決める。
 * 印が1つもなければ、単勝オッズの低い順に◎1頭と○3頭にする（馬名がある馬だけ）。
 * ○を付けたときは、◎と○の馬だけを使う（strict）。○がないときは、印のない馬を単勝オッズの低い順に補って相手を4頭にする。
 * 戻り値: { honmei, partners, filler, autoCount, strict }。autoCount は自動で印を付けた頭数（印があれば0）。
 * 印も馬名もなければ null
 */
export function pickHorses(active) {
  let honmeiList, partnerList, autoCount = 0;
  if (active.some(h => h.mark)) {
    honmeiList  = active.filter(h => h.mark === "◎");
    partnerList = active.filter(h => h.mark === "○");
  } else {
    const named = active.filter(h => h.name);
    if (!named.length) return null;
    const sorted = [...named].sort(byOdds);
    honmeiList = sorted.slice(0, 1); partnerList = sorted.slice(1, 4);
    autoCount = honmeiList.length + partnerList.length;
  }

  const honmei = honmeiList.slice(0, 2);   // 軸（1頭か2頭）
  const strict = autoCount === 0 && partnerList.length > 0;
  const filler = honmei.length && !strict
    ? active.filter(h => !honmei.some(a => a.num === h.num) && !partnerList.some(m => m.num === h.num) && Number(h.odds) >= 1)
        .sort((a, b) => Number(a.odds) - Number(b.odds)).slice(0, Math.max(0, 4 - partnerList.length))
    : [];
  return { honmei, partners:[...partnerList, ...filler], filler, autoCount, strict };
}
