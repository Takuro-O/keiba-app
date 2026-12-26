// 保存タブ
import { useState } from "react";
import { buyingGuide } from "../buy.js";
import { C, CARD, btn } from "../theme.js";
import { MIX_TYPES } from "../logic.js";
import { fmt, BET_TYPES, betTypeOf, betNums, sumStake, forCheck } from "../bets.js";
import { ConfirmDialog, Checks } from "./common.jsx";

export default function SavedSets({ saved, onApply, estimateFor, onClear, onAmount, onRemoveBet, total, onNext }) {
  const [confirm, setConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!saved.length) return (
    <div style={{ ...CARD, textAlign:"center", padding:32, color:C.faint, fontSize:13 }}>
      「買い目を作る」で保存した買い目が、ここに並びます。
    </div>
  );
  const all = saved.flatMap(x => x.bets);
  // 保存の回は分けずに、券種の順に1つの一覧にする。レースが複数あるときだけレース名で分ける
  const order = id => MIX_TYPES.findIndex(t => t.id === id);
  const races = [...new Set(saved.map(x => x.race))];
  const rowsOf = race => saved.filter(x => x.race === race)
    .flatMap(x => x.bets.map((b, j) => ({ b, id:x.id, j })))
    .sort((p, q) => order(p.b.btId) - order(q.b.btId));
  const guideOf = race => buyingGuide(rowsOf(race).map(({ b }) => forCheck(b)));
  const nameOf = id => BET_TYPES.find(t => t.id === id).name;
  const price = g => g.points > 1 ? `各¥${fmt(g.stake)} × ${g.points}点 = ¥${fmt(g.stake * g.points)}` : `¥${fmt(g.stake)}`;
  function copyAll() {
    const text = races.map(race => [...(races.length > 1 ? [race || "レース名なし"] : []), ...guideOf(race).map(g =>
      `【${nameOf(g.btId)} ${g.way}】 ${g.detail}  ${price(g)}`)].join("\n")).join("\n\n")
      + `\n\n合計 ¥${sumStake(all).toLocaleString()}`;
    navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); });
  }
  return (
    <div style={CARD}>
      <div style={{ display:"flex", justifyContent:"space-between", fontSize:13, fontWeight:800, color:C.text, marginBottom:8 }}>
        <span>保存した買い目　{all.length}点</span><span>合計 ¥{fmt(sumStake(all))}</span>
      </div>
      <div style={{ fontSize:13, fontWeight:700, marginBottom:8, color:total - sumStake(all) < 0 ? C.danger : C.sub }}>
        合計予算 ¥{fmt(total)} ・ {total - sumStake(all) < 0 ? `¥${fmt(sumStake(all) - total)} 超えています` : `残り ¥${fmt(total - sumStake(all))}`}
      </div>
      {[...new Set(saved.map(x => x.race))].map(race =>
        <Checks key={race} bets={saved.filter(x => x.race === race).flatMap(x => x.bets)}
          onApply={(remove, add) => onApply(race, remove, add)} estimate={add => estimateFor(race, add)} />)}
      <div style={{ background:C.cream, border:`1px solid ${C.creamLine}`, borderRadius:10, padding:"10px 12px", margin:"4px 0 8px" }}>
        <div style={{ fontSize:13, fontWeight:800, color:C.navy }}>買い方</div>
        {races.map(race => (
          <div key={race}>
            {races.length > 1 && <div style={{ fontSize:12, fontWeight:700, color:C.sub, marginTop:8 }}>{race || "レース名なし"}</div>}
            {guideOf(race).map((g, i) => (
              <div key={i} style={{ marginTop:8 }}>
                <div style={{ fontSize:13, fontWeight:700, color:C.text }}>{nameOf(g.btId)}　{g.way}</div>
                <div style={{ fontSize:15, fontWeight:800, color:C.text }}>{g.detail}</div>
                <div style={{ fontSize:12, color:C.sub }}>{price(g)}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <button style={{ ...btn(true, copied ? C.navy : C.sub), width:"100%", padding:"12px 0", borderRadius:10, marginTop:4 }}
        onClick={copyAll} aria-live="polite">{copied ? "コピーしました" : "買い方をコピー"}</button>
      <div style={{ fontSize:13, fontWeight:800, color:C.sub, marginTop:14, marginBottom:4 }}>買い目の修正</div>
      {races.map(race => (
        <div key={race} style={{ borderTop:`1px solid ${C.bg}`, padding:"6px 0 8px" }}>
          {races.length > 1 && <div style={{ fontSize:12, fontWeight:700, color:C.sub, marginTop:4 }}>{race || "レース名なし"}</div>}
          {rowsOf(race).map(({ b, id, j }) => (
            <div key={`${id}-${j}`} style={{ display:"flex", alignItems:"center", gap:6, fontSize:13, color:C.text, marginTop:6 }}>
              <span style={{ minWidth:48, color:C.muted }}>{betTypeOf(b).name}</span>
              <span style={{ flex:1, fontWeight:700 }}>{betNums(b)}</span>
              <button style={{ ...btn(false), padding:"4px 11px", opacity:b.stake > 100 ? 1 : 0.35 }} disabled={b.stake <= 100}
                onClick={() => onAmount(id, j, -100)} aria-label={`${betTypeOf(b).name}${betNums(b)}の金額を減らす`}>−</button>
              <span style={{ minWidth:52, textAlign:"center" }}>¥{fmt(b.stake)}</span>
              <button style={{ ...btn(false), padding:"4px 11px" }}
                onClick={() => onAmount(id, j, 100)} aria-label={`${betTypeOf(b).name}${betNums(b)}の金額を増やす`}>＋</button>
              <button style={{ ...btn(false), padding:"4px 9px", color:C.danger, marginLeft:6 }}
                onClick={() => onRemoveBet(id, j)} aria-label={`${betTypeOf(b).name}${betNums(b)}を削除`}>×</button>
            </div>
          ))}
        </div>
      ))}
      {total - sumStake(all) >= 100 && (
        <button style={{ ...btn(true), width:"100%", padding:"12px 0", borderRadius:10, marginTop:4 }} onClick={onNext}>軸を変えて次を作る</button>
      )}
      <button style={{ ...btn(false), width:"100%", padding:"10px 0", borderRadius:10, marginTop:8, color:C.danger }}
        onClick={() => setConfirm(true)}>保存をすべて削除</button>
      {confirm && <ConfirmDialog message="保存した買い目をすべて削除します。よろしいですか？"
        onConfirm={() => { setConfirm(false); onClear(); }} onCancel={() => setConfirm(false)} />}
    </div>
  );
}
