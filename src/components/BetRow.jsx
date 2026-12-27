// 買い目1点の行。タップすると、金額と買い目の変更が開く
import { C, INP, stepBtn } from "../theme.js";
import { calcPayout } from "../logic.js";
import { fmt, comboNums, comboNames } from "../bets.js";
import { TierBadge } from "./common.jsx";

export default function BetRow({ btId, index, combo, stake, odds, budget, axes, alts, isOpen, onToggle, onAmount, onSwap }) {
  const label = comboNums(combo, btId);
  return (
    <div style={{ borderTop:`1px solid ${C.bg}`, marginTop:8, paddingTop:8 }}>
      <button type="button" onClick={onToggle}
        aria-expanded={isOpen} aria-label={`${label}を編集する`}
        style={{ display:"block", width:"100%", padding:"2px 0", border:"none", background:"none", cursor:"pointer", textAlign:"left", fontFamily:"inherit", fontVariantNumeric:"tabular-nums" }}>
        <span style={{ display:"flex", alignItems:"center", gap:6 }}>
          <span style={{ fontWeight:800, fontSize:15, color:C.text }}>{label}</span>
          {odds > 0 && <TierBadge payout={calcPayout(odds, stake)} totalStake={budget} />}
          <span style={{ marginLeft:"auto", fontWeight:700, fontSize:14, color:C.text }}>¥{fmt(stake)}</span>
          <span aria-hidden="true" style={{ width:14, textAlign:"right", color:C.faint }}>{isOpen ? "▴" : "▾"}</span>
        </span>
        <span style={{ display:"block", fontSize:12, color:C.sub, margin:"2px 0" }}>{comboNames(combo, btId)}</span>
        {odds > 0 && <span style={{ display:"block", fontSize:12, color:C.muted }}>{btId !== "tansho" ? "目安" : ""}{odds}倍 → 払戻 ¥{fmt(calcPayout(odds, stake))}</span>}
      </button>
      {isOpen && (
        <div style={{ marginTop:6, padding:8, background:C.panel, borderRadius:8 }}>
          <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:alts.length ? 8 : 0 }}>
            <span style={{ fontSize:12, color:C.sub, marginRight:"auto" }}>金額</span>
            <button style={{ ...stepBtn, opacity:stake > 100 ? 1 : 0.35 }} disabled={stake <= 100}
              onClick={() => onAmount(-100)} aria-label={`${label}の金額を減らす`}>−</button>
            <span style={{ minWidth:54, textAlign:"center", fontWeight:700, fontSize:13 }}>¥{fmt(stake)}</span>
            <button style={stepBtn} onClick={() => onAmount(100)} aria-label={`${label}の金額を増やす`}>＋</button>
          </div>
          {alts.length > 0 && (
            <select value="" aria-label={`${index + 1}点目の買い目を選ぶ`} style={{ ...INP, padding:"9px 8px" }}
              onChange={e => {
                const a = alts.find(x => comboNums(x.combo, btId) === e.target.value);
                if (a) onSwap(a.combo);
              }}>
              <option value="" disabled>買い目を選ぶ（{alts.length}件）</option>
              {alts.map(a => {
                const rest = a.combo.filter(h => !axes.some(x => x.num === h.num));
                return (
                  <option key={comboNums(a.combo, btId)} value={comboNums(a.combo, btId)}>
                    {comboNums(a.combo, btId)}　約{a.odds}倍　{comboNames(rest.length ? rest : a.combo, btId)}
                  </option>
                );
              })}
            </select>
          )}
        </div>
      )}
    </div>
  );
}
