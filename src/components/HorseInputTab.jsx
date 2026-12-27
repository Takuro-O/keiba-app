// 馬入力タブ
import { useState } from "react";
import { C, INP, CARD, btn } from "../theme.js";
import { ConfirmDialog } from "./common.jsx";
import ImportPanel from "./ImportPanel.jsx";
import HorseList from "./HorseList.jsx";

export default function HorseInputTab({ horses, count, raceName, setRaceName, setHorseField, toggleMark, onReset, onImport, oddsTime }) {
  const [confirm, setConfirm] = useState(false);
  const rows    = horses.slice(0, count);
  const runners = rows.filter(h => !h.scratched).length;

  return (
    <>
      {confirm && <ConfirmDialog message="馬の入力と保存した買い目を、すべて削除します。よろしいですか？"
        onConfirm={() => { setConfirm(false); onReset(); }} onCancel={() => setConfirm(false)} />}

      <ImportPanel onImport={onImport} oddsTime={oddsTime} />

      <div style={CARD}>
        <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
          <input id="race-name" aria-label="レース名" style={{ ...INP, flex:2, minWidth:160 }}
            placeholder="レース名" value={raceName} onChange={e => setRaceName(e.target.value)} />
        </div>
        {rows.some(h => h.scratched) && (
          <div style={{ marginTop:8, fontSize:12, color:C.sub }}>取消を除いて{runners}頭です。</div>
        )}
      </div>

      <HorseList rows={rows} setHorseField={setHorseField} toggleMark={toggleMark} />

      <button style={{ ...btn(false), width:"100%", padding:"10px 0", marginBottom:12, color:C.danger }}
        onClick={() => setConfirm(true)}>すべて消去</button>
    </>
  );
}
