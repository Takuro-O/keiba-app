// 複数の画面で使う部品
import { C, OVERLAY, MSG_COLORS, btn, TIER_STYLE } from "../theme.js";
import { checkBets } from "../check.js";
import { tierLabel, calcPayout } from "../logic.js";
import { fmt, forCheck } from "../bets.js";

export function ConfirmDialog({ message, onConfirm, onCancel }) {
  return (
    <div style={OVERLAY} role="dialog" aria-modal="true" aria-labelledby="dlg-msg">
      <div style={{ background:C.white, borderRadius:16, padding:24, maxWidth:320, width:"100%", boxShadow:"0 20px 60px rgba(0,0,0,.3)" }}>
        <p id="dlg-msg" style={{ margin:"0 0 20px", fontSize:15, color:C.text, lineHeight:1.6 }}>{message}</p>
        <div style={{ display:"flex", gap:10 }}>
          <button style={{ ...btn(false), flex:1, padding:"10px 0" }} onClick={onCancel}>キャンセル</button>
          <button style={{ ...btn(true,C.danger), flex:1, padding:"10px 0" }} onClick={onConfirm} autoFocus>続ける</button>
        </div>
      </div>
    </div>
  );
}
export function Msg({ msg }) {
  if (!msg) return null;
  const c = MSG_COLORS[msg.type] || MSG_COLORS.error;
  return (
    <div role="alert" style={{ marginTop:10, padding:"8px 12px", borderRadius:8, fontSize:13, fontWeight:600,
      background:c.bg, color:c.color, border:`1px solid ${c.border}` }}>{msg.text}</div>
  );
}

export function TierBadge({ payout, totalStake }) {
  const t = tierLabel(payout, totalStake);
  if (!t) return null;
  return <span style={{ ...TIER_STYLE[t], fontSize:11, fontWeight:800, borderRadius:6, padding:"1px 6px", marginLeft:6 }}>{t}</span>;
}

// onApply があれば、指摘ごとに「採用」ボタンを出す。estimate は置き換え先の目安オッズ
export function Checks({ bets, onApply, estimate }) {
  const found = checkBets(bets.map(forCheck));
  if (!found.length) return null;
  return (
    <div style={{ background:C.warnBg, border:`1px solid ${C.warnLine}`, borderRadius:8, padding:"8px 10px", marginBottom:8, fontSize:12, color:C.warnDark, lineHeight:1.6, textAlign:"left" }}>
      <div style={{ fontWeight:800 }}>もったいないかも</div>
      {found.map(f => {
        const add = f.fix.add;
        // 券種が変わる置き換えは、払戻の目安を前後で並べる
        const swap = add && add.btId !== bets[f.fix.remove[0]].btId;
        const odds = swap && estimate ? estimate(add) : null;
        const before = swap ? f.fix.remove.map(i => bets[i]).filter(b => b.odds > 0).map(b => calcPayout(b.odds, b.stake)) : [];
        return (
          <div key={f.text} style={{ marginTop:4 }}>
            <div>・{f.text}</div>
            {onApply && (
              <div style={{ display:"flex", alignItems:"center", gap:8, marginTop:2 }}>
                <span style={{ flex:1, color:C.sub }}>
                  {f.how}
                  {swap && (odds && before.length
                    ? `（目安の払戻 ¥${fmt(Math.min(...before))}〜${fmt(Math.max(...before))} → ¥${fmt(calcPayout(odds, add.stake))}）`
                    : "（払戻額は変わります）")}
                </span>
                <button style={{ ...btn(true,C.warn), padding:"4px 12px", fontSize:12 }}
                  onClick={() => onApply(f.fix.remove, add && { ...add, odds:swap ? odds ?? undefined : add.odds })} aria-label={`採用する：${f.text}`}>採用する</button>
              </div>
            )}
          </div>
        );
      })}
      {!onApply && <div style={{ color:C.sub, marginTop:4 }}>保存すると、保存タブの「採用する」で直せます。</div>}
    </div>
  );
}
