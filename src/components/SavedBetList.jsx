// 保存タブの「買い目の修正」。金額の増減と、1点ずつの削除
import { C, btn } from "../theme.js";
import { fmt, betTypeOf, betNums } from "../bets.js";

/** races: [{ key, label }]、rowsOf: レースの買い目を [{ b, id, j }] で返す */
export default function SavedBetList({ races, rowsOf, onAmount, onRemoveBet }) {
  return (
    <>
      <div style={{ fontSize:13, fontWeight:800, color:C.sub, marginTop:14, marginBottom:4 }}>買い目の修正</div>
      {races.map(({ key, label }) => (
        <div key={key} style={{ borderTop:`1px solid ${C.bg}`, padding:"6px 0 8px" }}>
          {races.length > 1 && <div style={{ fontSize:12, fontWeight:700, color:C.sub, marginTop:4 }}>{label}</div>}
          {rowsOf(key).map(({ b, id, j }) => (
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
    </>
  );
}
