// 保存タブ
import { useState } from "react";
import { buyingGuide } from "../buy.js";
import { C, CARD, btn } from "../theme.js";
import { MIX_TYPES } from "../logic.js";
import { raceGroups, groupKey } from "../races.js";
import { fmt, sumStake, forCheck } from "../bets.js";
import { ConfirmDialog, Checks } from "./common.jsx";
import BuyingGuide from "./BuyingGuide.jsx";
import SavedBetList from "./SavedBetList.jsx";

export default function SavedTab({ saved, onApply, estimateFor, onClear, onAmount, onRemoveBet, total, onNext }) {
  const [confirm, setConfirm] = useState(false);
  if (!saved.length) return (
    <div style={{ ...CARD, textAlign:"center", padding:32, color:C.faint, fontSize:13 }}>
      「買い目を作る」で保存した買い目が、ここに並びます。
    </div>
  );
  const all = saved.flatMap(x => x.bets);
  // 保存の回は分けずに、券種の順に1つの一覧にする。レースが複数あるときだけ、レースごとに分ける
  const order = id => MIX_TYPES.findIndex(t => t.id === id);
  const races = raceGroups(saved);
  const entriesOf = key => saved.filter(x => groupKey(x) === key);
  const rowsOf = key => entriesOf(key)
    .flatMap(x => x.bets.map((b, j) => ({ b, id:x.id, j })))
    .sort((p, q) => order(p.b.btId) - order(q.b.btId));
  const guideOf = key => buyingGuide(rowsOf(key).map(({ b }) => forCheck(b)));
  return (
    <div style={CARD}>
      <div style={{ display:"flex", justifyContent:"space-between", fontSize:13, fontWeight:800, color:C.text, marginBottom:8 }}>
        <span>保存した買い目　{all.length}点</span><span>合計 ¥{fmt(sumStake(all))}</span>
      </div>
      <div style={{ fontSize:13, fontWeight:700, marginBottom:8, color:total - sumStake(all) < 0 ? C.danger : C.sub }}>
        合計予算 ¥{fmt(total)} ・ {total - sumStake(all) < 0 ? `¥${fmt(sumStake(all) - total)} 超えています` : `残り ¥${fmt(total - sumStake(all))}`}
      </div>
      {races.map(({ key }) =>
        <Checks key={key} bets={entriesOf(key).flatMap(x => x.bets)}
          onApply={(remove, add) => onApply(key, remove, add)} estimate={add => estimateFor(key, add)} />)}
      <BuyingGuide races={races} guideOf={guideOf} total={sumStake(all)} />
      <SavedBetList races={races} rowsOf={rowsOf} onAmount={onAmount} onRemoveBet={onRemoveBet} />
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
