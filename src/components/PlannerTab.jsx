// 買い目を作るタブ
import { useState } from "react";
import { C, INP, CARD, btn } from "../theme.js";
import { makeOddsModel } from "../oddsModel.js";
import { allAlternatives, DEFAULT_TIERS, MIX_TYPES, TIER_NAME, MIX_MAXPTS, planMix, toAxes } from "../logic.js";
import { fmt, typeName, comboOdds, sumStake } from "../bets.js";
import { usePlanEdits } from "../usePlanEdits.js";
import { pickHorses } from "../picks.js";
import { isCurrentRace } from "../races.js";
import { canIncrease, stepAction } from "../points.js";
import { Checks } from "./common.jsx";
import BetTypeCard from "./BetTypeCard.jsx";

/* ================================================================
   MixPlanner — 複数の券種を、役割ごとの比率で予算配分する
================================================================ */
function MixPlanner({ active, fieldSize, model, honmei, partners, budget, remaining, savedBets, onSave }) {
  const [types, setTypes] = useState(["wide", "umaren", "sanrentan"]);
  const [pts, setPts] = useState({ ...MIX_MAXPTS });
  const [tiers, setTiers] = useState({ ...DEFAULT_TIERS });
  const toggle = id => setTypes(t => t.includes(id) ? t.filter(x => x !== id) : [...t, id]);
  const axes = toAxes(honmei);
  const axisKey = axes.map(h => h.num).join(",");
  const oddsOf = (combo, btId) => comboOdds(combo, btId, model);
  const planned = planMix(types, pts, budget, honmei, partners, active, oddsOf, tiers, fieldSize);
  const [openAlt, setOpenAlt] = useState(null);   // { btId, j }
  // 券種の点数・案を変えたときは、その券種だけ自動に戻す。予算・軸・相手・券種の選択が変わったら全部戻す
  const sigOf = id => [pts[id], budget, axisKey, partners.map(h => h.num).join(","), types.join(",")].join("|");
  const { result, isPinned, editRow, addRow, removeLastRow, unpin } = usePlanEdits({ planned, types, active, sigOf });
  const addAmount = (pl, j, d) => editRow(pl.btId, j, { stake:Math.max(100, pl.stakes[j] + d) });
  const swapTo = (btId, j, combo) => { editRow(btId, j, { nums:combo.map(h => h.num) }); setOpenAlt(null); };
  // 点数の増減の判断は points.js
  const pointsCtx = { types, pts, tiers, budget, result, honmei, partners, active, oddsOf, fieldSize };
  const step = (id, d) => {
    const act = stepAction(id, d, isPinned(id), pointsCtx);
    if (act.type === "add") return addRow(id, act.row);
    if (act.type === "removeLast") return removeLastRow(id);
    unpin(id);
    setPts(p => ({ ...p, [id]: act.points }));
  };
  const currentBets = (result?.plans ?? []).flatMap(pl => pl.combos.map((combo, j) => ({ btId:pl.btId, combo, stake:pl.stakes[j], odds:oddsOf(combo, pl.btId) })));
  const totalPts = result ? result.plans.reduce((a, pl) => a + pl.combos.length, 0) : 0;
  return (
    <div style={CARD}>
      <div style={{ fontSize:13, fontWeight:700, color:C.sub, marginBottom:2 }}>買う券種</div>
      <div style={{ fontSize:12, color:C.muted, marginBottom:8 }}>今回の¥{fmt(budget)}を券種に分けます。</div>
      <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:12 }} role="group" aria-label="組み合わせる券種">
        {MIX_TYPES.map(t => (
          <button key={t.id} style={{ ...btn(types.includes(t.id)), padding:"6px 10px", fontSize:12 }}
            onClick={() => toggle(t.id)} aria-pressed={types.includes(t.id)}>
            {typeName(t.id)}<span style={{ fontSize:10, opacity:0.75 }}> {TIER_NAME[t.tier]}</span>
          </button>
        ))}
      </div>
      {!result && <div style={{ fontSize:12, color:C.faint }}>{types.length ? "選んだ案で組める買い目がありません。案や予算、点数を変えてください。" : "券種を選んでください。"}</div>}
      {MIX_TYPES.filter(t => types.includes(t.id)).map(t => {
        const pl = result?.plans.find(x => x.btId === t.id);
        return (
          <BetTypeCard key={t.id} btId={t.id} plan={pl} skipped={result?.skipped.find(x => x.btId === t.id)}
            budget={budget} axes={axes} tier={tiers[t.id]} canInc={t.id !== "tansho" && canIncrease(t.id, pointsCtx)} openRow={openAlt} oddsOf={oddsOf}
            candidates={() => allAlternatives(t.id, honmei, partners, active, oddsOf)}
            onStep={d => step(t.id, d)}
            onTier={n => { unpin(t.id); setTiers(v => ({ ...v, [t.id]: n })); }}
            onToggleRow={setOpenAlt}
            onAmount={(j, d) => addAmount(pl, j, d)}
            onSwap={(j, combo) => swapTo(t.id, j, combo)} />
        );
      })}
      <div style={{ fontSize:11, color:C.faint, marginBottom:8 }}>梅竹松は、払戻が今回使う額の何倍かです：梅1〜3倍、竹3〜9倍、松9倍以上。「目安」のオッズは単勝からの計算値なので、購入前に実際のオッズを確認してください。</div>
      {result && (
        <div style={{ position:"sticky", bottom:0, background:C.white, paddingTop:8, marginTop:4, borderTop:`1px solid ${C.line}` }}>
          <div style={{ display:"flex", justifyContent:"space-between", fontSize:13, fontWeight:800, color:C.text, marginBottom:6 }}>
            <span>合計 {totalPts}点</span><span>¥{fmt(result.total)}</span>
          </div>
          {result.total !== budget && (
            <div style={{ fontSize:12, fontWeight:700, textAlign:"right", marginBottom:6, color:result.total > budget ? C.danger : C.muted }}>
              {result.total > budget ? `今回使う額を ¥${fmt(result.total - budget)} 超えています` : `今回の未使用 ¥${fmt(budget - result.total)}`}
            </div>
          )}
          {result.total > remaining && (
            <div style={{ fontSize:12, fontWeight:700, color:C.danger, marginBottom:6 }}>合計予算の残り ¥{fmt(remaining)} を超えます。</div>
          )}
          <div style={{ maxHeight:110, overflowY:"auto" }}><Checks bets={[...savedBets, ...currentBets]} /></div>
          <button style={{ ...btn(true,C.navy), width:"100%", padding:"12px 0", borderRadius:8, fontSize:14 }}
            onClick={() => onSave(currentBets, axes.map(h => h.num))}>
            保存
          </button>
        </div>
      )}
    </div>
  );
}

export default function PlannerTab({ active, raceName, patternBudget, setPatternBudget, runBudget, setRunBudget, saved, onSave }) {
  const total     = Number(patternBudget) || 0;
  const remaining = total - sumStake(saved.flatMap(x => x.bets));
  // 今回使う額。入力していなければ、合計予算の残りをそのまま使う
  const budget    = runBudget === null ? Math.max(0, Math.floor(remaining / 100) * 100) : Number(runBudget) || 0;
  const model  = makeOddsModel(active);   // 単勝オッズからの推定（全馬の単勝オッズが必要）
  const picks = pickHorses(active);   // 軸と相手。中身は picks.js
  if (!picks) {
    return (
      <div style={{ ...CARD, textAlign:"center", padding:32, color:C.faint }}>
        <div>馬入力タブで馬名を入力してください</div>
      </div>
    );
  }
  const { honmei, partners, filler, autoCount, strict } = picks;
  // ○があるときは、自動の買い目も入れ替え候補も◎と○の馬だけから選ぶ
  const pool = strict ? active.filter(h => [...honmei, ...partners].some(m => m.num === h.num)) : active;
  if (!honmei.length) {   // ○だけで◎がないと、買い目を組めない
    return (
      <div style={{ ...CARD, textAlign:"center", padding:32, color:C.faint }}>
        <div>馬入力タブで、軸にする馬に◎をつけてください</div>
      </div>
    );
  }

  return (
    <>
      <div style={CARD}>
        <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
          <label htmlFor="pat-budget" style={{ fontSize:13, fontWeight:700, color:C.sub }}>合計予算</label>
          <input id="pat-budget" style={{ ...INP, width:96 }} type="number" step="500" placeholder="1000"
            value={patternBudget} onChange={e => setPatternBudget(e.target.value)} />
          {[1000,3000,5000].map(v => (
            <button key={v} style={{ ...btn(Number(patternBudget)===v,C.navy), padding:"6px 8px", fontSize:11 }}
              onClick={() => setPatternBudget(String(v))} aria-pressed={Number(patternBudget)===v}>
              {v>=10000?`${v/10000}万`:fmt(v)}
            </button>
          ))}
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap", marginTop:8 }}>
          <label htmlFor="run-budget" style={{ fontSize:13, fontWeight:700, color:C.sub }}>今回使う額</label>
          <input id="run-budget" style={{ ...INP, width:96 }} type="number" step="100" min="100"
            value={runBudget ?? String(budget)} onChange={e => setRunBudget(e.target.value)}
            onBlur={() => { if (runBudget === "") setRunBudget(null); }} />
          <span style={{ fontSize:12, color:remaining < 0 ? C.danger : C.muted }}>
            残り ¥{fmt(remaining)}{saved.length > 0 && `（保存済み ¥${fmt(total - remaining)}）`}
          </span>
        </div>
        {(autoCount > 0 || filler.length > 0) && (
          <div style={{ fontSize:11, color:C.muted, marginTop:8 }}>
            {autoCount > 0 && `印がないので、オッズ上位${autoCount}頭を◎○にしています。`}
            {autoCount > 0 && filler.length > 0 && " "}
            {filler.length > 0 && `○がないので、${filler.map(h => `${h.num}番`).join("、")}を${autoCount > 0 ? "相手に足しています" : "相手にしています"}。`}
          </div>
        )}
      </div>

      {budget >= 100
        ? <MixPlanner active={pool} fieldSize={active.length} model={model} honmei={honmei} partners={partners} budget={budget} remaining={remaining} savedBets={saved.filter(x => isCurrentRace(x, raceName, active)).flatMap(x => x.bets)} onSave={onSave} />
        : <div style={{ ...CARD, textAlign:"center", fontSize:13, color:C.muted }}>
            {remaining < 100 ? "合計予算を使い切りました。予算を増やすか、保存を削除してください。" : "今回使う額を100円以上にしてください。"}
          </div>}
    </>
  );
}
