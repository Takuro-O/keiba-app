// 買い目を作るタブ
import { useState, useEffect } from "react";
import { C, INP, CARD, btn } from "../theme.js";
import { makeOddsModel } from "../oddsModel.js";
import { allAlternatives, DEFAULT_TIERS, TIER_NAMES, tierLabel, calcPayout, MIX_TYPES, TIER_NAME, MIX_MAXPTS, planMix, toAxes } from "../logic.js";
import { fmt, BET_TYPES, comboOdds, sumStake } from "../bets.js";
import { TierBadge, Checks } from "./common.jsx";

/* ================================================================
   MixPlanner — 複数の券種を、役割ごとの比率で予算配分する
================================================================ */
function MixPlanner({ active, model, honmei, partners, budget, remaining, savedBets, onSave }) {
  const [types, setTypes] = useState(["wide", "umaren", "sanrentan"]);
  const [pts, setPts] = useState({ ...MIX_MAXPTS });
  const [tiers, setTiers] = useState({ ...DEFAULT_TIERS });
  const toggle = id => setTypes(t => t.includes(id) ? t.filter(x => x !== id) : [...t, id]);
  const axes = toAxes(honmei), two = axes.length === 2;
  const axisKey = axes.map(h => h.num).join(",");
  const maxPts = id => two
    ? (id === "tansho" ? 2 : id === "sanrenpuku" ? Math.min(10, Math.max(1, partners.length))
      : id === "sanrentan" ? Math.min(12, Math.max(1, partners.length * 6)) : (id === "umatan" ? 2 : 1) + partners.length * 2)
    : id === "tansho" ? 1 : id === "sanrenpuku" ? Math.min(10, Math.max(1, partners.length * (partners.length - 1) / 2))
    : id === "sanrentan" ? Math.min(12, Math.max(1, partners.length * (partners.length - 1))) : Math.max(1, partners.length);
  const oddsOf = (combo, btId) => comboOdds(combo, btId, model);
  const planned = planMix(types, pts, budget, honmei, partners, active, oddsOf, tiers);
  // 手で変えたら、その時点の全部の買い目と金額を固定する。ほかの買い目が自動の内容に戻らないようにするため。
  // 券種の点数・案を変えたときは、その券種だけ自動に戻す。予算・軸・相手・券種の選択が変わったら全部戻す
  const [pins, setPins] = useState({});      // { btId: { sig, rows:[{ nums, stake }] } }
  const [openAlt, setOpenAlt] = useState(null);   // { btId, j }
  const sigOf = id => [pts[id], budget, axisKey, partners.map(h => h.num).join(","), types.join(",")].join("|");
  const fromPin = id => {
    const pin = pins[id];
    if (!pin || pin.sig !== sigOf(id)) return null;
    const combos = pin.rows.map(r => r.nums.map(n => active.find(h => h.num === n)));
    if (!combos.every(c => c.every(Boolean))) return null;
    return { btId:id, combos, stakes:pin.rows.map(r => r.stake) };
  };
  const shown = MIX_TYPES.filter(t => types.includes(t.id))
    .map(t => fromPin(t.id) || planned?.plans.find(x => x.btId === t.id)).filter(Boolean);
  const result = shown.length ? {
    plans: shown,
    skipped: (planned?.skipped || []).filter(x => !shown.some(pl => pl.btId === x.btId)),
    total: shown.reduce((a, pl) => a + pl.stakes.reduce((x, y) => x + y, 0), 0),
  } : null;
  // 条件が変わって無効になった固定は捨てる（戻しても復活させない）
  useEffect(() => {
    setPins(v => {
      const keep = {};
      Object.keys(v).forEach(id => { if (v[id].sig === sigOf(id)) keep[id] = v[id]; });
      return Object.keys(keep).length === Object.keys(v).length ? v : keep;
    });
  }, [JSON.stringify(pts), budget, axisKey, partners.map(h => h.num).join(","), types.join(",")]);
  const unpin = id => setPins(v => { const n = { ...v }; delete n[id]; return n; });
  // いま表示している内容を固定するための写し
  const pinAll = () => {
    const next = {};
    for (const pl of result?.plans ?? []) next[pl.btId] = { sig:sigOf(pl.btId), rows:pl.combos.map((c, i) => ({
      nums:c.map(h => h.num), stake:pl.stakes[i] })) };
    return next;
  };
  // いま表示している内容を固定して、1点だけを書き換える
  const editRow = (btId, j, change) => {
    const next = pinAll();
    next[btId].rows[j] = { ...next[btId].rows[j], ...change };
    setPins(next);
  };
  const addAmount = (pl, j, d) => editRow(pl.btId, j, { stake:Math.max(100, pl.stakes[j] + d) });
  const swapTo = (btId, j, combo) => { editRow(btId, j, { nums:combo.map(h => h.num) }); setOpenAlt(null); };
  // 点数は、画面に出ている実際の点数を基準に増減する
  const actualPts = id => result?.plans.find(x => x.btId === id)?.combos.length ?? 0;
  // 使う額が100円以上残っていれば、案に合う買い目を100円で1点足す（ほかの買い目は変えない）
  const nextPoint = id => {
    if (id === "tansho" || (result?.total ?? 0) + 100 > budget || actualPts(id) >= maxPts(id)) return null;
    const used = new Set((result?.plans.find(x => x.btId === id)?.combos ?? []).map(c => c.map(h => h.num).join("-")));
    return allAlternatives(id, honmei, partners, active, oddsOf)
      .find(a => !used.has(a.combo.map(h => h.num).join("-")) && tierLabel(calcPayout(a.odds, 100), budget) === tiers[id]) ?? null;
  };
  const step = (id, d) => {
    const add = d > 0 ? nextPoint(id) : null;
    const pinned = fromPin(id);
    if (add || (d < 0 && pinned)) {
      const next = pinAll();
      const rows = next[id]?.rows ?? [];
      next[id] = { sig:sigOf(id), rows:add ? [...rows, { nums:add.combo.map(h => h.num), stake:100 }] : rows.slice(0, -1) };
      setPins(next);
      return;
    }
    // 残りがないときは、その券種の枠の中で点数を組み直す
    unpin(id);
    setPts(p => ({ ...p, [id]: Math.min(maxPts(id), Math.max(1, actualPts(id) + d)) }));
  };
  // ＋で本当に1点増えるか（予算や候補の都合で増えないときは押せなくする）
  const canInc = id => {
    if (nextPoint(id)) return true;
    const n = actualPts(id);
    if (n < 1 || n >= maxPts(id)) return false;
    const r = planMix(types, { ...pts, [id]: n + 1 }, budget, honmei, partners, active, oddsOf, tiers);
    return (r?.plans.find(x => x.btId === id)?.combos.length ?? 0) > n;
  };
  const typeName = id => BET_TYPES.find(b => b.id === id).name;
  const sep = id => BET_TYPES.find(b => b.id === id).ordered ? "→" : "-";
  const stepBtn = { ...btn(false), padding:"2px 12px", fontSize:16, lineHeight:"24px" };
  const nums = (c, id) => c.map(h => h.num).join(sep(id));
  const names = (c, id) => c.map(h => h.name || `${h.num}番`).join(BET_TYPES.find(x => x.id === id)?.ordered ? "→" : "・");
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
        const sk = result?.skipped.find(x => x.btId === t.id);
        return (
          <div key={t.id} style={{ border:`1px solid ${C.line}`, borderRadius:10, padding:10, marginBottom:8 }}>
            <div style={{ display:"flex", alignItems:"center", gap:8 }}>
              <span style={{ fontWeight:800, fontSize:14, color:C.text, minWidth:52 }}>{typeName(t.id)}</span>
              {t.id !== "tansho" && (
                <>
                  <button style={{ ...stepBtn, opacity:actualPts(t.id) > 1 ? 1 : 0.35 }} disabled={actualPts(t.id) <= 1} onClick={() => step(t.id, -1)} aria-label={`${typeName(t.id)}の点数を減らす`}>−</button>
                  <span style={{ minWidth:28, textAlign:"center", fontWeight:700, fontSize:13 }}>{pl ? pl.combos.length : 0}点</span>
                  <button style={{ ...stepBtn, opacity:canInc(t.id) ? 1 : 0.35 }} disabled={!canInc(t.id)} onClick={() => step(t.id, 1)} aria-label={`${typeName(t.id)}の点数を増やす`}>＋</button>
                  <span style={{ display:"flex", gap:4, marginLeft:"auto" }} role="group" aria-label={`${typeName(t.id)}の案`}>
                    {TIER_NAMES.map(n => (
                      <button key={n} style={{ ...btn(tiers[t.id] === n, C.navy), padding:"4px 10px", fontSize:12 }}
                        onClick={() => { unpin(t.id); setTiers(v => ({ ...v, [t.id]: n })); }} aria-pressed={tiers[t.id] === n}
                        aria-label={`${typeName(t.id)}を${n}案にする`}>{n}</button>
                    ))}
                  </span>
                </>
              )}
              {pl && t.id === "tansho" && <span style={{ marginLeft:"auto", fontWeight:700, fontSize:13 }}>¥{fmt(pl.stakes.reduce((a, b) => a + b, 0))}</span>}
            </div>
            {sk && <div style={{ fontSize:12, color:C.warn, marginTop:6 }}>{sk.reason}。{sk.reason === "予算が足りません" ? "予算を増やすか、券種を減らしてください。" : "案を変えてください。"}</div>}
            {pl && pl.combos.map((c, j) => {
              const odds = oddsOf(c, pl.btId), est = pl.btId !== "tansho";
              const isOpen = openAlt && openAlt.btId === pl.btId && openAlt.j === j;
              // 入れ替え候補は、案に関係なく全部（オッズの低い順）
              const alts = pl.btId === "tansho" ? [] : allAlternatives(pl.btId, honmei, partners, active, oddsOf)
                .filter(a => !pl.combos.some(x => nums(x, pl.btId) === nums(a.combo, pl.btId)));
              return (
                <div key={j} style={{ borderTop:`1px solid ${C.bg}`, marginTop:8, paddingTop:8 }}>
                  {/* 行をタップすると、金額と買い目の変更が開く */}
                  <button type="button" onClick={() => setOpenAlt(isOpen ? null : { btId:pl.btId, j })}
                    aria-expanded={isOpen} aria-label={`${nums(c, pl.btId)}を編集する`}
                    style={{ display:"block", width:"100%", padding:"2px 0", border:"none", background:"none", cursor:"pointer", textAlign:"left", fontFamily:"inherit", fontVariantNumeric:"tabular-nums" }}>
                    <span style={{ display:"flex", alignItems:"center", gap:6 }}>
                      <span style={{ fontWeight:800, fontSize:15, color:C.text }}>{nums(c, pl.btId)}</span>
                      {odds > 0 && <TierBadge payout={calcPayout(odds, pl.stakes[j])} totalStake={budget} />}
                      <span style={{ marginLeft:"auto", fontWeight:700, fontSize:14, color:C.text }}>¥{fmt(pl.stakes[j])}</span>
                      <span aria-hidden="true" style={{ width:14, textAlign:"right", color:C.faint }}>{isOpen ? "▴" : "▾"}</span>
                    </span>
                    <span style={{ display:"block", fontSize:12, color:C.sub, margin:"2px 0" }}>{names(c, pl.btId)}</span>
                    {odds > 0 && <span style={{ display:"block", fontSize:12, color:C.muted }}>{est ? "目安" : ""}{odds}倍 → 払戻 ¥{fmt(calcPayout(odds, pl.stakes[j]))}</span>}
                  </button>
                  {isOpen && (
                    <div style={{ marginTop:6, padding:8, background:C.panel, borderRadius:8 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:alts.length ? 8 : 0 }}>
                        <span style={{ fontSize:12, color:C.sub, marginRight:"auto" }}>金額</span>
                        <button style={{ ...stepBtn, opacity:pl.stakes[j] > 100 ? 1 : 0.35 }} disabled={pl.stakes[j] <= 100}
                          onClick={() => addAmount(pl, j, -100)} aria-label={`${nums(c, pl.btId)}の金額を減らす`}>−</button>
                        <span style={{ minWidth:54, textAlign:"center", fontWeight:700, fontSize:13 }}>¥{fmt(pl.stakes[j])}</span>
                        <button style={stepBtn} onClick={() => addAmount(pl, j, 100)} aria-label={`${nums(c, pl.btId)}の金額を増やす`}>＋</button>
                      </div>
                      {alts.length > 0 && (
                        <select value="" aria-label={`${j + 1}点目の買い目を選ぶ`} style={{ ...INP, padding:"9px 8px" }}
                          onChange={e => {
                            const a = alts.find(x => nums(x.combo, pl.btId) === e.target.value);
                            if (a) swapTo(pl.btId, j, a.combo);
                          }}>
                          <option value="" disabled>買い目を選ぶ（{alts.length}件）</option>
                          {alts.map(a => {
                            const rest = a.combo.filter(h => !axes.some(x => x.num === h.num));
                            return (
                              <option key={nums(a.combo, pl.btId)} value={nums(a.combo, pl.btId)}>
                                {nums(a.combo, pl.btId)}　約{a.odds}倍　{names(rest.length ? rest : a.combo, pl.btId)}
                              </option>
                            );
                          })}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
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

export default function PatternTab({ active, raceName, patternBudget, setPatternBudget, runBudget, setRunBudget, saved, onSave }) {
  const total     = Number(patternBudget) || 0;
  const remaining = total - sumStake(saved.flatMap(x => x.bets));
  // 今回使う額。入力していなければ、合計予算の残りをそのまま使う
  const budget    = runBudget === null ? Math.max(0, Math.floor(remaining / 100) * 100) : Number(runBudget) || 0;
  const model  = makeOddsModel(active);   // 単勝オッズからの推定（全馬の単勝オッズが必要）
  const hasAnyMark = active.some(h => h.mark);
  let useAutoMark = false;

  // 印ごとの馬リスト
  let honmei_list, partner_list;
  if (hasAnyMark) {
    honmei_list  = active.filter(h => h.mark==="◎");
    partner_list = active.filter(h => h.mark==="○");
  } else {
    const named = active.filter(h => h.name);
    if (!named.length) {
      return (
        <div style={{ ...CARD, textAlign:"center", padding:32, color:C.faint }}>
                    <div>馬入力タブで馬名を入力してください</div>
        </div>
      );
    }
    useAutoMark = true;
    const sorted = [...named].sort((a,b) => (Number(a.odds)||999)-(Number(b.odds)||999));
    honmei_list = sorted.slice(0,1); partner_list = sorted.slice(1,4);
  }

  const honmei = honmei_list.slice(0, 2);   // 軸（1頭か2頭）
  const marked_partners = partner_list;
  // 相手が4頭に満たないときは、印のない馬を単勝オッズの低い順に補う
  const filler = honmei.length
    ? active.filter(h => !honmei.some(a => a.num === h.num) && !marked_partners.some(m => m.num === h.num) && Number(h.odds) >= 1)
        .sort((a, b) => Number(a.odds) - Number(b.odds)).slice(0, Math.max(0, 4 - marked_partners.length))
    : [];
  const all_partners = [...marked_partners, ...filler];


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
        {(useAutoMark || filler.length > 0) && (
          <div style={{ fontSize:11, color:C.muted, marginTop:8 }}>
            {useAutoMark && `印がないので、オッズ上位${honmei_list.length + partner_list.length}頭を◎○にしています。`}
            {useAutoMark && filler.length > 0 && " "}
            {filler.length > 0 && `相手の印が足りないので、${filler.map(h => `${h.num}番`).join("、")}を補いました。`}
          </div>
        )}
      </div>

      {budget >= 100
        ? <MixPlanner active={active} model={model} honmei={honmei} partners={all_partners} budget={budget} remaining={remaining} savedBets={saved.filter(x => x.race === raceName).flatMap(x => x.bets)} onSave={onSave} />
        : <div style={{ ...CARD, textAlign:"center", fontSize:13, color:C.muted }}>
            {remaining < 100 ? "合計予算を使い切りました。予算を増やすか、保存を削除してください。" : "今回使う額を100円以上にしてください。"}
          </div>}
    </>
  );
}
