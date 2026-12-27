// 馬番ごとの、馬名・オッズ・印の入力欄
import { C, INP, CARD, markBtnStyle } from "../theme.js";
import { MARKS } from "../bets.js";

/** rows: 表示する馬（先頭から順。添字をそのまま setHorseField と toggleMark に渡す） */
export default function HorseList({ rows, setHorseField, toggleMark }) {
  return (
    <div style={CARD}>
      {rows.map((h, i) => (
        <div key={h.num} style={{ padding:"8px 0", borderBottom:`1px solid ${C.bg}`, opacity:h.scratched ? 0.45 : 1 }}>
          <div style={{ display:"grid", gridTemplateColumns:"30px 1fr 76px", gap:8, alignItems:"center" }}>
            <div style={{ textAlign:"center", fontWeight:800, fontSize:13, color:C.white, background:C.navy, borderRadius:6, padding:"6px 0" }}>{h.num}</div>
            <input aria-label={`${h.num}番 馬名`} disabled={h.scratched}
              style={{ ...INP, background:h.name ? C.white : C.panel, textDecoration:h.scratched ? "line-through" : "none" }}
              placeholder="馬名" value={h.name} onChange={e => setHorseField(i, "name", e.target.value)} />
            {h.scratched
              ? <div style={{ textAlign:"center", fontSize:12, fontWeight:700, color:C.danger }}>取消</div>
              : <input aria-label={`${h.num}番 オッズ`} style={INP} type="number" inputMode="decimal" step="0.1" min="1"
                  placeholder="倍" value={h.odds} onChange={e => setHorseField(i, "odds", e.target.value)} />}
          </div>
          {!h.scratched && (
            <div style={{ display:"flex", gap:4, marginTop:6, marginLeft:38 }} role="group" aria-label={`${h.num}番の印`}>
              {MARKS.map(m => (
                <button key={m} style={{ ...markBtnStyle(m, h.mark===m), flex:1, minWidth:0, padding:"6px 0", fontSize:14 }}
                  onClick={() => toggleMark(i, m)} aria-pressed={h.mark===m} aria-label={`${h.num}番に${m}`}>{m}</button>
              ))}
            </div>
          )}
        </div>
      ))}
      <div style={{ marginTop:8, fontSize:11, color:C.faint }}>
        ◎は軸にする馬で、2頭まで付けられます。2頭付けると2頭軸になります。○は相手に入れたい馬で、何頭でも付けられます。入力は自動で保存されます。
      </div>
    </div>
  );
}
