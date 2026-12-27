// 券種1つ分のカード。点数と案の切り替え、その券種の買い目を並べる
import { C, btn, stepBtn } from "../theme.js";
import { TIER_NAMES } from "../logic.js";
import { fmt, typeName, comboNums } from "../bets.js";
import BetRow from "./BetRow.jsx";

export default function BetTypeCard({ btId, plan, skipped, budget, axes, tier, canInc, openRow, oddsOf, candidates, onStep, onTier, onToggleRow, onAmount, onSwap }) {
  const count = plan ? plan.combos.length : 0;
  const name = typeName(btId);
  return (
    <div style={{ border:`1px solid ${C.line}`, borderRadius:10, padding:10, marginBottom:8 }}>
      <div style={{ display:"flex", alignItems:"center", gap:8 }}>
        <span style={{ fontWeight:800, fontSize:14, color:C.text, minWidth:52 }}>{name}</span>
        {btId !== "tansho" && (
          <>
            <button style={{ ...stepBtn, opacity:count > 1 ? 1 : 0.35 }} disabled={count <= 1} onClick={() => onStep(-1)} aria-label={`${name}の点数を減らす`}>−</button>
            <span style={{ minWidth:28, textAlign:"center", fontWeight:700, fontSize:13 }}>{count}点</span>
            <button style={{ ...stepBtn, opacity:canInc ? 1 : 0.35 }} disabled={!canInc} onClick={() => onStep(1)} aria-label={`${name}の点数を増やす`}>＋</button>
            <span style={{ display:"flex", gap:4, marginLeft:"auto" }} role="group" aria-label={`${name}の案`}>
              {TIER_NAMES.map(n => (
                <button key={n} style={{ ...btn(tier === n, C.navy), padding:"4px 10px", fontSize:12 }}
                  onClick={() => onTier(n)} aria-pressed={tier === n}
                  aria-label={`${name}を${n}案にする`}>{n}</button>
              ))}
            </span>
          </>
        )}
        {plan && btId === "tansho" && <span style={{ marginLeft:"auto", fontWeight:700, fontSize:13 }}>¥{fmt(plan.stakes.reduce((a, b) => a + b, 0))}</span>}
      </div>
      {skipped && <div style={{ fontSize:12, color:C.warn, marginTop:6 }}>{skipped.reason}。{skipped.reason === "予算が足りません" ? "予算を増やすか、券種を減らしてください。" : "案を変えるか、○を増やしてください。"}</div>}
      {plan && plan.combos.map((combo, j) => {
        const isOpen = openRow && openRow.btId === btId && openRow.j === j;
        // 入れ替え候補は、案に関係なく全部（オッズの低い順）
        const alts = btId === "tansho" ? [] : candidates()
          .filter(a => !plan.combos.some(x => comboNums(x, btId) === comboNums(a.combo, btId)));
        return (
          <BetRow key={j} btId={btId} index={j} combo={combo} stake={plan.stakes[j]} odds={oddsOf(combo, btId)}
            budget={budget} axes={axes} alts={alts} isOpen={isOpen}
            onToggle={() => onToggleRow(isOpen ? null : { btId, j })}
            onAmount={d => onAmount(j, d)} onSwap={next => onSwap(j, next)} />
        );
      })}
    </div>
  );
}
