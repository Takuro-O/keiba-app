import { useState, useMemo, useCallback, useEffect } from "react";
import { parseShutuba } from "./parse.js";
import { makeOddsModel } from "./oddsModel.js";
import { tierAlternatives, DEFAULT_TIERS, TIER_NAMES, tierLabel, calcPayout, getMinHorses, MIX_TYPES, TIER_NAME, MIX_MAXPTS, planMix, toAxes } from "./logic.js";

/* ================================================================
   PURE HELPERS
================================================================ */
const roundUp100 = n => Math.ceil(n / 100) * 100;
const fmt        = n => Math.floor(Number(n)).toLocaleString();
const clampStake = v => Math.max(100, Math.floor(Number(v) / 100) * 100) || 100;

/* ================================================================
   DOMAIN CONSTANTS
================================================================ */
// ◎は軸（2頭まで）/ ○は相手に入れたい馬（何頭でも）
const MARKS      = ["◎", "○"];
const MARK_COLOR = { "◎":"#dc2626","○":"#2563eb" };
const MARK_BG    = { "◎":"#fee2e2","○":"#dbeafe" };

const BET_TYPES = [
  { id:"tansho",     name:"単勝",   legs:1, ordered:false },
  { id:"umaren",     name:"馬連",   legs:2, ordered:false },
  { id:"umatan",     name:"馬単",   legs:2, ordered:true  },
  { id:"wide",       name:"ワイド", legs:2, ordered:false },
  { id:"sanrenpuku", name:"三連複", legs:3, ordered:false },
  { id:"sanrentan",  name:"三連単", legs:3, ordered:true  },
];
// 単勝だけは、馬ごとのオッズがそのまま使える。他の券種は推定になる。
function estimateComboOdds(combo, btId) {
  if (btId === "tansho")  return Number(combo[0]?.odds) || null;
  return null;
}
// 買い目1点の基本情報（単勝=単勝オッズ／他=単勝オッズからの推定）
function betBase(id, combo, btId, model) {
  const actual = estimateComboOdds(combo, btId);
  if (actual) return { id, combo, btId, resultOdds:String(actual), oddsEst:null };
  const est = model ? model(combo, btId) : null;
  return { id, combo, btId, resultOdds: est ? String(est.mid) : "", oddsEst: est };
}
const comboOdds = (combo, btId, model) => Number(betBase(0, combo, btId, model).resultOdds) || null;

const makeHorses = () =>
  Array.from({ length:18 }, (_, i) => ({ num:i+1, name:"", odds:"", mark:"" }));

/* ================================================================
   STATIC STYLES
================================================================ */
const INP  = { border:"1px solid #e2e8f0", borderRadius:6, padding:"6px 8px", fontSize:14, width:"100%", boxSizing:"border-box", background:"#fff" };
const CARD = { background:"#fff", borderRadius:12, padding:16, marginBottom:12, boxShadow:"0 1px 4px rgba(0,0,0,.08)" };
const OVERLAY = { position:"fixed", inset:0, background:"rgba(0,0,0,.5)", zIndex:1000, display:"flex", alignItems:"center", justifyContent:"center", padding:20 };
const MSG_COLORS = {
  success:{ bg:"#eff6ff", color:"#1e40af", border:"#bfdbfe" },
  warn:   { bg:"#f8fafc", color:"#475569", border:"#e2e8f0" },
  error:  { bg:"#fef2f2", color:"#dc2626", border:"#fca5a5" },
};
const btn = (on, color="#2563eb") => ({
  padding:"8px 14px", borderRadius:8, border:"none", cursor:"pointer", fontSize:13, fontWeight:600,
  background:on ? color : "#e2e8f0", color:on ? "#fff" : "#475569",
});
const markBtnStyle = (m, sel) => ({
  padding:"5px 10px", borderRadius:6, fontWeight:700, fontSize:14, cursor:"pointer", minWidth:34, textAlign:"center",
  border:`2px solid ${sel ? MARK_COLOR[m] : "#e2e8f0"}`,
  background:sel ? MARK_BG[m] : "#f8fafc", color:sel ? MARK_COLOR[m] : "#cbd5e1",
});
const tabStyle = on => ({
  flex:1, padding:"11px 0", border:"none", cursor:"pointer", fontSize:13, fontWeight:600, background:"transparent",
  borderBottom:`3px solid ${on ? "#2563eb" : "transparent"}`,
  color:on ? "#2563eb" : "#94a3b8",
});

/* ================================================================
   SHARED UI
================================================================ */
function ConfirmDialog({ message, onConfirm, onCancel }) {
  return (
    <div style={OVERLAY} role="dialog" aria-modal="true" aria-labelledby="dlg-msg">
      <div style={{ background:"#fff", borderRadius:16, padding:24, maxWidth:320, width:"100%", boxShadow:"0 20px 60px rgba(0,0,0,.3)" }}>
        <p id="dlg-msg" style={{ margin:"0 0 20px", fontSize:15, color:"#1e293b", lineHeight:1.6 }}>{message}</p>
        <div style={{ display:"flex", gap:10 }}>
          <button style={{ ...btn(false), flex:1, padding:"10px 0" }} onClick={onCancel}>キャンセル</button>
          <button style={{ ...btn(true,"#dc2626"), flex:1, padding:"10px 0" }} onClick={onConfirm} autoFocus>続ける</button>
        </div>
      </div>
    </div>
  );
}
function Msg({ msg }) {
  if (!msg) return null;
  const c = MSG_COLORS[msg.type] || MSG_COLORS.error;
  return (
    <div role="alert" style={{ marginTop:10, padding:"8px 12px", borderRadius:8, fontSize:13, fontWeight:600,
      background:c.bg, color:c.color, border:`1px solid ${c.border}` }}>{msg.text}</div>
  );
}

/* ================================================================
   CopyBetsButton — 買い目をクリップボードにコピー
================================================================ */
const TIER_STYLE = {
  "松":    { color:"#b91c1c", background:"#fee2e2" },
  "竹":    { color:"#15803d", background:"#dcfce7" },
  "梅":    { color:"#1d4ed8", background:"#dbeafe" },
  "元割れ": { color:"#64748b", background:"#f1f5f9" },
};
function TierBadge({ payout, totalStake }) {
  const t = tierLabel(payout, totalStake);
  if (!t) return null;
  return <span style={{ ...TIER_STYLE[t], fontSize:11, fontWeight:800, borderRadius:6, padding:"1px 6px", marginLeft:6 }}>{t}</span>;
}
const TIER_NOTE = "松は9倍以上、竹は3倍以上、梅は元返し以上、元割れは元が取れません。";

function CopyBetsButton({ bets, bt }) {
  const [copied, setCopied] = useState(false);
  function handleCopy() {
    const lines = bets.map((b, i) => {
      const t = BET_TYPES.find(x => x.id === (b.btId || bt.id)) || bt;
      const nums = b.combo.map(h => `${h.num}番${h.name ? " " + h.name : ""}`).join(t.ordered ? "→" : "－");
      return `${i + 1}. 【${t.name}】 ${nums}  ¥${Number(b.stake).toLocaleString()}`;
    });
    const total = bets.reduce((s, b) => s + Number(b.stake), 0);
    const text  = lines.join("\n") + `\n\n合計: ${bets.length}点  ¥${total.toLocaleString()}`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true); setTimeout(() => setCopied(false), 2500);
    });
  }
  return (
    <button
      style={{ ...btn(copied, copied ? "#2563eb" : "#475569"), width:"100%", padding:"12px 0", borderRadius:10, marginBottom:8 }}
      onClick={handleCopy} aria-live="polite">
      {copied ? "コピーしました" : "買い目をコピー"}
    </button>
  );
}

/* ================================================================
   HorseInputTab
================================================================ */
function fmtTime(ts) {
  const d = new Date(ts), z = n => String(n).padStart(2, "0");
  const ago = Math.max(0, Math.round((Date.now() - ts) / 60000));
  return `${d.getMonth()+1}/${d.getDate()} ${z(d.getHours())}:${z(d.getMinutes())}・${ago < 1 ? "たった今" : ago < 60 ? `${ago}分前` : `${Math.floor(ago/60)}時間以上前`}`;
}
function HorseInputTab({ horses, count, raceName, setRaceName, setCount, setHorseField, toggleMark, onReset, onImport, oddsTime }) {
  const [confirm,  setConfirm]  = useState(false);
  const [pasteTxt, setPasteTxt] = useState("");
  const [impMsg,   setImpMsg]   = useState(null);
  const [showImport, setShowImport] = useState(!oddsTime);   // 取り込み済みなら畳んで表示
  const rows    = horses.slice(0, count);
  const runners = rows.filter(h => !h.scratched).length;

  // コピーした内容を、貼り付けずに1タップで取り込む。読めないときは貼り付け欄にする
  async function handleClipboard() {
    let txt = "";
    try { txt = await navigator.clipboard.readText(); }
    catch { setShowImport(true); setImpMsg({ type:"error", text:"クリップボードを読めませんでした。下の欄に貼り付けてください。" }); return; }
    if (!txt.trim()) { setShowImport(true); setImpMsg({ type:"error", text:"クリップボードが空です。ネットケイバの出馬表をコピーしてください。" }); return; }
    handleImport(txt);
  }

  function handleImport(text = pasteTxt) {
    try {
      const parsed = parseShutuba(text);
      onImport(parsed);
      setPasteTxt(""); setShowImport(false);
      setImpMsg({ type: parsed.withOdds ? "success" : "warn",
        text:`${parsed.horses.length}頭を取り込みました。出走${parsed.runners}頭${parsed.scratched ? `、取消${parsed.scratched}頭` : ""}。` +
             (parsed.withOdds ? (() => { const n = parsed.horses.filter(h => !h.scratched && !h.odds).length; return n ? `オッズが読めなかった馬が${n}頭います。` : ""; })() : "オッズは読み取れませんでした。") });
    } catch(e) { setImpMsg({ type:"error", text:e.message }); }
  }

  return (
    <>
      {confirm && <ConfirmDialog message="入力した馬と買い目をすべて消去します。よろしいですか？"
        onConfirm={() => { setConfirm(false); onReset(); }} onCancel={() => setConfirm(false)} />}

      {showImport ? (
        <div style={{ ...CARD, border:"2px solid #2563eb" }}>
          <div style={{ fontSize:13, fontWeight:700, color:"#1e40af", marginBottom:6 }}>出馬表の取り込み</div>
          <div style={{ fontSize:12, color:"#94a3b8", marginBottom:8 }}>
            ネットケイバで出馬表をコピーして、下のボタンを押します。貼り付けでも取り込めます。
          </div>
          <button style={{ ...btn(true,"#1e40af"), width:"100%", padding:"12px 0", marginBottom:8 }}
            onClick={handleClipboard}>コピーした出馬表を取り込む</button>
          <textarea aria-label="出馬表の貼り付け" value={pasteTxt} rows={3}
            onChange={e => { setPasteTxt(e.target.value); setImpMsg(null); }}
            placeholder="ここに貼り付け…"
            style={{ ...INP, resize:"vertical", fontFamily:"inherit" }} />
          <div style={{ display:"flex", gap:8, marginTop:8 }}>
            <button style={{ ...btn(true,"#2563eb"), flex:1, padding:"10px 0", opacity:pasteTxt.trim() ? 1 : 0.5 }}
              onClick={() => handleImport()} disabled={!pasteTxt.trim()}>取り込む</button>
            {oddsTime && <button style={{ ...btn(false), padding:"10px 14px" }} onClick={() => setShowImport(false)}>閉じる</button>}
          </div>
          <Msg msg={impMsg} />
        </div>
      ) : (
        <div style={{ ...CARD, display:"flex", alignItems:"center", gap:10, padding:"12px 14px" }}>
          <div style={{ flex:1, fontSize:12, color:"#475569", lineHeight:1.6 }}>
            {impMsg?.type === "success" ? impMsg.text : "出馬表を取り込み済み"}
            <div style={{ fontSize:11, color:"#94a3b8" }}>
              オッズ取り込み: <strong>{oddsTime ? fmtTime(oddsTime) : "—"}</strong>　発走直前まで変動します
            </div>
          </div>
          <button style={{ ...btn(true,"#2563eb"), padding:"8px 12px", fontSize:12, whiteSpace:"nowrap" }}
            onClick={handleClipboard}>再取り込み</button>
        </div>
      )}

      <div style={CARD}>
        <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
          <input id="race-name" aria-label="レース名" style={{ ...INP, flex:2, minWidth:160 }}
            placeholder="レース名" value={raceName} onChange={e => setRaceName(e.target.value)} />
          <select id="horse-count" aria-label="馬番の最大" style={{ ...INP, flex:1, minWidth:90 }}
            value={count} onChange={e => setCount(Number(e.target.value))}>
            {[6,7,8,9,10,11,12,13,14,15,16,17,18].map(n => <option key={n} value={n}>{n}頭立て</option>)}
          </select>
        </div>
        {runners !== count && (
          <div style={{ marginTop:8, fontSize:12, color:"#475569" }}>取消を除いて{runners}頭です。</div>
        )}
      </div>

      <div style={CARD}>
        {rows.map((h, i) => (
          <div key={h.num} style={{ padding:"8px 0", borderBottom:"1px solid #f1f5f9", opacity:h.scratched ? 0.45 : 1 }}>
            <div style={{ display:"grid", gridTemplateColumns:"30px 1fr 76px", gap:8, alignItems:"center" }}>
              <div style={{ textAlign:"center", fontWeight:800, fontSize:13, color:"#fff", background:"#334155", borderRadius:6, padding:"6px 0" }}>{h.num}</div>
              <input aria-label={`${h.num}番 馬名`} disabled={h.scratched}
                style={{ ...INP, background:h.name ? "#fff" : "#f8fafc", textDecoration:h.scratched ? "line-through" : "none" }}
                placeholder="馬名" value={h.name} onChange={e => setHorseField(i, "name", e.target.value)} />
              {h.scratched
                ? <div style={{ textAlign:"center", fontSize:12, fontWeight:700, color:"#dc2626" }}>取消</div>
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
        <div style={{ marginTop:8, fontSize:11, color:"#94a3b8" }}>
          ◎は軸にする馬で、2頭まで付けられます。2頭付けると2頭軸になります。○は相手に入れたい馬で、何頭でも付けられます。入力は自動で保存されます。
        </div>
      </div>

      <button style={{ ...btn(false), width:"100%", padding:"10px 0", marginBottom:12, color:"#dc2626" }}
        onClick={() => setConfirm(true)}>すべて消去</button>
    </>
  );
}

/* ================================================================
   BetsTab
================================================================ */
function BetsTab({ bets, settingsDirty, designResult, bt, axisNums, totalStake, setScreen, setBetField, clampBetStake }) {
  if (!bets || !bets.length) {
    return (
      <div style={{ ...CARD, textAlign:"center", padding:40 }}>
        <div style={{ fontSize:40, marginBottom:10 }} aria-hidden="true">🎯</div>
        <p style={{ color:"#94a3b8", margin:0 }}>「買い目を作る」タブで買い目を作ってください</p>
      </div>
    );
  }
  const hasEst    = bets.some(b => b.oddsEst && Number(b.resultOdds) === b.oddsEst.mid);
  const typeOf    = b => BET_TYPES.find(x => x.id === (b.btId || bt.id)) || bt;
  const typeIds   = [...new Set(bets.map(b => typeOf(b).id))];
  const mixed     = typeIds.length > 1;

  return (
    <>
      {settingsDirty && (
        <div role="alert" style={{ background:"#fef2f2", border:"2px solid #fca5a5", borderRadius:12, padding:"12px 16px", marginBottom:12, display:"flex", justifyContent:"space-between", alignItems:"center", gap:10 }}>
          <div>
            <div style={{ fontWeight:700, color:"#991b1b", fontSize:13 }}>馬の入力が変わりました</div>
            <div style={{ fontSize:12, color:"#dc2626" }}>いまの買い目は変更前の内容です。必要なら作り直してください。</div>
          </div>
          <button style={{ ...btn(true,"#dc2626"), whiteSpace:"nowrap", fontSize:12 }} onClick={() => setScreen("ai")}>作り直す</button>
        </div>
      )}

      {bets.length >= 8 && totalStake / bets.length <= 200 && (
        <div style={{ ...CARD, background:"#fffbeb", border:"1px solid #fcd34d", fontSize:12, color:"#92400e" }}>
          {bets.length}点で、1点平均 ¥{fmt(Math.round(totalStake / bets.length))}です。点数が多いと払戻が削られます。
        </div>
      )}

      {/* 合計（1か所にまとめる） */}
      <div style={{ ...CARD, background:"linear-gradient(135deg,#1e3a8a,#2563eb)", color:"#fff" }}>
        <div style={{ display:"flex", justifyContent:"space-around", textAlign:"center" }}>
          <div>
            <div style={{ fontSize:11, opacity:0.8, marginBottom:2 }}>馬券種</div>
            <div style={{ fontWeight:800, fontSize:18 }}>{mixed ? `${typeIds.length}券種` : bt.name}</div>
            <div style={{ fontSize:11, opacity:0.7 }}>{mixed ? typeIds.map(id => BET_TYPES.find(x => x.id === id).name).join("・") : (bt.legs > 1 ? (axisNums.size === 2 ? "2頭軸" : "1頭軸流し") : "印の馬すべて")}</div>
          </div>
          <div><div style={{ fontSize:11, opacity:0.8, marginBottom:2 }}>点数</div><div style={{ fontWeight:800, fontSize:22 }}>{bets.length}点</div></div>
          <div><div style={{ fontSize:11, opacity:0.8, marginBottom:2 }}>合計投資</div><div style={{ fontWeight:800, fontSize:22 }}>¥{fmt(totalStake)}</div></div>
        </div>
        {designResult && (
          <div style={{ marginTop:10, fontSize:11, opacity:0.85, textAlign:"center" }}>
            予算 ¥{fmt(designResult.budget)}{designResult.budget > totalStake ? ` ・ 端数 ¥${fmt(designResult.budget-totalStake)}` : ""}
          </div>
        )}
      </div>
      {designResult && totalStake > designResult.budget && (
        <div role="alert" style={{ marginBottom:12, padding:"8px 12px", background:"#fef2f2", borderRadius:8, fontSize:12, color:"#dc2626", fontWeight:700 }}>
          予算 ¥{fmt(designResult.budget)} を ¥{fmt(totalStake-designResult.budget)} 超えています
        </div>
      )}

      {/* 買い目一覧 */}
      <div style={CARD}>
        <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:8 }}>買い目一覧</div>
        {hasEst && (
          <div style={{ fontSize:12, color:"#92400e", background:"#fffbeb", border:"1px solid #fcd34d", borderRadius:8, padding:"8px 10px", marginBottom:10, lineHeight:1.6 }}>
            「目安」は単勝からの計算値です。三連単は特にずれるので、購入前に実際のオッズを確認してください。
          </div>
        )}
        {bets.map((bet, idx) => {
          const payout     = calcPayout(bet.resultOdds, bet.stake);
          // 全体回収率: この1点が当たったとき「全投資額」に対して何%回収できるか
          const roi        = (payout && totalStake) ? (payout / totalStake * 100).toFixed(0) : null;
          // 推定オッズ（未編集のとき）は払戻・回収率を幅で表示
          return (
            <div key={bet.id} style={{ border:"1px solid #e2e8f0", borderRadius:10, padding:12, marginBottom:10, background:"#fff" }}>
              <div style={{ display:"flex", gap:6, marginBottom:10, flexWrap:"wrap", alignItems:"center" }}>
                <span style={{ fontSize:11, color:"#94a3b8", minWidth:22 }}>#{idx+1}</span>
                {mixed && <span style={{ fontSize:11, fontWeight:700, color:"#1e40af", background:"#dbeafe", borderRadius:6, padding:"2px 6px" }}>{typeOf(bet).name}</span>}
                {bet.combo.map((h, j) => (
                  <span key={j} style={{ display:"flex", alignItems:"center", gap:4 }}>
                    {j > 0 && typeOf(bet).ordered && <span style={{ color:"#94a3b8", fontWeight:700 }}>→</span>}
                    <span style={{
                      padding:"4px 9px", borderRadius:6, fontSize:13, fontWeight:700, display:"flex", gap:4, alignItems:"center",
                      background:h.mark ? MARK_BG[h.mark] : "#f1f5f9",
                      border:`${axisNums.has(h.num) ? 2 : 1}px solid ${h.mark ? MARK_COLOR[h.mark] : "#e2e8f0"}`,
                    }}>
                      {h.mark && <span style={{ color:MARK_COLOR[h.mark] }}>{h.mark}</span>}
                      {axisNums.has(h.num) && <span style={{ fontSize:9, background:"#2563eb", color:"#fff", borderRadius:3, padding:"1px 3px" }}>軸</span>}
                      <span>{h.num}番</span>
                      {h.name && <span style={{ fontWeight:400, color:"#475569" }}>{h.name}</span>}
                    </span>
                  </span>
                ))}
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:8 }}>
                <div>
                  <label htmlFor={`stake-${bet.id}`} style={{ fontSize:11, color:"#94a3b8", display:"block", marginBottom:4 }}>賭け金</label>
                  <input id={`stake-${bet.id}`} style={INP} type="number" step="100" min="100"
                    value={bet.stake} onChange={e => setBetField(bet.id,"stake",e.target.value)} onBlur={() => clampBetStake(bet.id)} />
                </div>
                <div>
                  <label htmlFor={`odds-${bet.id}`} style={{ fontSize:11, color:"#94a3b8", display:"block", marginBottom:4 }}>オッズ</label>
                  <input id={`odds-${bet.id}`} style={INP} type="number" step="0.1" min="1"
                    placeholder="—" value={bet.resultOdds} onChange={e => setBetField(bet.id,"resultOdds",e.target.value)} />
                  {bet.oddsEst && Number(bet.resultOdds) === bet.oddsEst.mid && <div style={{ fontSize:11, fontWeight:700, color:"#b45309", marginTop:3 }}>目安</div>}
                </div>
                <div>
                  <div style={{ fontSize:11, color:"#94a3b8", marginBottom:4 }}>払戻 / 回収率</div>
                  <div style={{
                    padding:"6px 8px", borderRadius:6, fontSize:13, fontWeight:payout ? 700 : 400,
                    background:"#f8fafc", color:payout ? "#1e293b" : "#94a3b8", border:"1px solid #e2e8f0",
                  }}>
                    {payout ? (
                      <>
                        <div>{bet.oddsEst && Number(bet.resultOdds) === bet.oddsEst.mid ? "約" : ""}¥{fmt(payout)}<TierBadge payout={payout} totalStake={Math.max(totalStake, designResult?.budget || 0)} /></div>
                        <div style={{ fontSize:11, fontWeight:400 }}>{roi}%</div>
                      </>
                    ) : "—"}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        <div style={{ fontSize:11, color:"#94a3b8", lineHeight:1.6 }}>
          回収率は、その1点が当たったときの、全投資額に対する割合です。{TIER_NOTE}
        </div>
      </div>

      <CopyBetsButton bets={bets} bt={bt} />

    </>
  );
}

/* ================================================================
   PatternTab
================================================================ */
/* ================================================================
   MixPlanner — 複数の券種を、役割ごとの比率で予算配分する
================================================================ */
function MixPlanner({ active, model, honmei, partners, budget, adoptPattern }) {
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
  const oddsOf = (combo, btId) => Number(betBase(0, combo, btId, model).resultOdds) || null;
  const planned = planMix(types, pts, budget, honmei, partners, active, oddsOf, tiers);
  // 手で変えたら、その時点の全部の買い目と金額を固定する。ほかの買い目が自動の内容に戻らないようにするため。
  // 券種の点数・案を変えたときは、その券種だけ自動に戻す。予算・軸・相手・券種の選択が変わったら全部戻す
  const [pins, setPins] = useState({});      // { btId: { sig, rows:[{ nums, stake, tier }] } }
  const [openAlt, setOpenAlt] = useState(null);   // { btId, j }
  const sigOf = id => [pts[id], budget, axisKey, partners.map(h => h.num).join(","), types.join(",")].join("|");
  const fromPin = id => {
    const pin = pins[id];
    if (!pin || pin.sig !== sigOf(id)) return null;
    const combos = pin.rows.map(r => r.nums.map(n => active.find(h => h.num === n)));
    if (!combos.every(c => c.every(Boolean))) return null;
    return { btId:id, combos, stakes:pin.rows.map(r => r.stake), slotTiers:id === "tansho" ? null : pin.rows.map(r => r.tier) };
  };
  const shown = MIX_TYPES.filter(t => types.includes(t.id))
    .map(t => fromPin(t.id) || planned?.plans.find(x => x.btId === t.id)).filter(Boolean);
  const result = shown.length ? {
    plans: shown,
    skipped: (planned?.skipped || []).filter(x => !shown.some(pl => pl.btId === x.btId)),
    total: shown.reduce((a, pl) => a + pl.stakes.reduce((x, y) => x + y, 0), 0),
  } : null;
  const edited = Object.keys(pins).some(id => fromPin(id));
  // 条件が変わって無効になった固定は捨てる（戻しても復活させない）
  useEffect(() => {
    setPins(v => {
      const keep = {};
      Object.keys(v).forEach(id => { if (v[id].sig === sigOf(id)) keep[id] = v[id]; });
      return Object.keys(keep).length === Object.keys(v).length ? v : keep;
    });
  }, [JSON.stringify(pts), budget, axisKey, partners.map(h => h.num).join(","), types.join(",")]);
  const unpin = id => setPins(v => { const n = { ...v }; delete n[id]; return n; });
  // いま表示している内容を固定して、1点だけを書き換える
  const editRow = (btId, j, change) => {
    const next = {};
    for (const pl of result.plans) next[pl.btId] = { sig:sigOf(pl.btId), rows:pl.combos.map((c, i) => ({
      nums:c.map(h => h.num), stake:pl.stakes[i], tier:pl.slotTiers ? pl.slotTiers[i] : null })) };
    next[btId].rows[j] = { ...next[btId].rows[j], ...change };
    setPins(next);
  };
  const addAmount = (pl, j, d) => editRow(pl.btId, j, { stake:Math.max(100, pl.stakes[j] + d) });
  const swapTo = (btId, j, combo) => { editRow(btId, j, { nums:combo.map(h => h.num) }); setOpenAlt(null); };
  // 1点だけ案を変える。合う候補があれば、その買い目も入れ替える
  const setSlotTier = (pl, j, tier) => {
    const used = new Set(pl.combos.filter((_, i) => i !== j).map(c => c.map(h => h.num).join("-")));
    const found = tierAlternatives(pl.btId, tier, pl.stakes[j], honmei, partners, active, budget, oddsOf)
      .find(a => !used.has(a.combo.map(h => h.num).join("-")) && tierLabel(calcPayout(a.odds, pl.stakes[j]), budget) === tier);
    editRow(pl.btId, j, found ? { tier, nums:found.combo.map(h => h.num) } : { tier });
  };
  // 点数は、画面に出ている実際の点数を基準に増減する
  const actualPts = id => result?.plans.find(x => x.btId === id)?.combos.length ?? 0;
  const step = (id, d) => { unpin(id); setPts(p => ({ ...p, [id]: Math.min(maxPts(id), Math.max(1, actualPts(id) + d)) })); };
  // ＋で本当に1点増えるか（予算や候補の都合で増えないときは押せなくする）
  const canInc = id => {
    const n = actualPts(id);
    if (n < 1 || n >= maxPts(id)) return false;
    const r = planMix(types, { ...pts, [id]: n + 1 }, budget, honmei, partners, active, oddsOf, tiers);
    return (r?.plans.find(x => x.btId === id)?.combos.length ?? 0) > n;
  };
  const typeName = id => BET_TYPES.find(b => b.id === id).name;
  const sep = id => BET_TYPES.find(b => b.id === id).ordered ? "→" : "-";
  const stepBtn = { ...btn(false), padding:"2px 12px", fontSize:16, lineHeight:"24px" };
  const link = { border:"none", background:"none", color:"#2563eb", fontSize:12, fontWeight:700, cursor:"pointer", padding:"4px 2px" };
  const nums = (c, id) => c.map(h => h.num).join(sep(id));
  const names = (c, id) => c.map(h => h.name || `${h.num}番`).join(BET_TYPES.find(x => x.id === id)?.ordered ? "→" : "・");
  const totalPts = result ? result.plans.reduce((a, pl) => a + pl.combos.length, 0) : 0;
  return (
    <div style={CARD}>
      <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:2 }}>買う券種</div>
      <div style={{ fontSize:12, color:"#64748b", marginBottom:8 }}>予算 ¥{fmt(budget)} を券種に分けます。</div>
      <div style={{ fontSize:11, color:"#94a3b8", marginBottom:8 }}>案の目安は、梅が元返し以上、竹が3倍以上、松が9倍以上です。</div>
      <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:12 }} role="group" aria-label="組み合わせる券種">
        {MIX_TYPES.map(t => (
          <button key={t.id} style={{ ...btn(types.includes(t.id)), padding:"6px 10px", fontSize:12 }}
            onClick={() => toggle(t.id)} aria-pressed={types.includes(t.id)}>
            {typeName(t.id)}<span style={{ fontSize:10, opacity:0.75 }}> {TIER_NAME[t.tier]}</span>
          </button>
        ))}
      </div>
      {!result && <div style={{ fontSize:12, color:"#94a3b8" }}>{types.length ? "選んだ案で組める買い目がありません。案や予算、点数を変えてください。" : "券種を選んでください。"}</div>}
      {MIX_TYPES.filter(t => types.includes(t.id)).map(t => {
        const pl = result?.plans.find(x => x.btId === t.id);
        const sk = result?.skipped.find(x => x.btId === t.id);
        return (
          <div key={t.id} style={{ border:"1px solid #e2e8f0", borderRadius:10, padding:10, marginBottom:8 }}>
            <div style={{ display:"flex", alignItems:"center", gap:8 }}>
              <span style={{ fontWeight:800, fontSize:14, color:"#1e293b", minWidth:52 }}>{typeName(t.id)}</span>
              {t.id !== "tansho" && (
                <>
                  <button style={{ ...stepBtn, opacity:actualPts(t.id) > 1 ? 1 : 0.35 }} disabled={actualPts(t.id) <= 1} onClick={() => step(t.id, -1)} aria-label={`${typeName(t.id)}の点数を減らす`}>−</button>
                  <span style={{ minWidth:28, textAlign:"center", fontWeight:700, fontSize:13 }}>{pl ? pl.combos.length : 0}点</span>
                  <button style={{ ...stepBtn, opacity:canInc(t.id) ? 1 : 0.35 }} disabled={!canInc(t.id)} onClick={() => step(t.id, 1)} aria-label={`${typeName(t.id)}の点数を増やす`}>＋</button>
                  <span style={{ display:"flex", gap:4, marginLeft:"auto" }} role="group" aria-label={`${typeName(t.id)}の案`}>
                    {TIER_NAMES.map(n => (
                      <button key={n} style={{ ...btn(pl ? pl.slotTiers.every(x => x === n) : tiers[t.id] === n, "#1e40af"), padding:"4px 10px", fontSize:12 }}
                        onClick={() => { unpin(t.id); setTiers(v => ({ ...v, [t.id]: n })); }} aria-pressed={pl ? pl.slotTiers.every(x => x === n) : tiers[t.id] === n}
                        aria-label={`${typeName(t.id)}を${n}案にする`}>{n}</button>
                    ))}
                  </span>
                </>
              )}
              {pl && t.id === "tansho" && <span style={{ marginLeft:"auto", fontWeight:700, fontSize:13 }}>¥{fmt(pl.stakes.reduce((a, b) => a + b, 0))}</span>}
            </div>
            {sk && <div style={{ fontSize:12, color:"#b45309", marginTop:6 }}>{sk.reason}。{sk.reason === "予算が足りません" ? "予算を増やすか、券種を減らしてください。" : "案を変えてください。"}</div>}
            {pl && pl.combos.map((c, j) => {
              const base = betBase(0, c, pl.btId, model);
              const est = base.oddsEst, odds = Number(base.resultOdds);
              const isOpen = openAlt && openAlt.btId === pl.btId && openAlt.j === j;
              // 入れ替え候補は、買い目に付く印が案と同じものだけ
              const myTier = pl.slotTiers && pl.slotTiers[j];
              const alts = myTier
                ? tierAlternatives(pl.btId, myTier, pl.stakes[j], honmei, partners, active, budget, oddsOf)
                    .filter(a => !pl.combos.some(x => nums(x, pl.btId) === nums(a.combo, pl.btId))
                      && tierLabel(calcPayout(a.odds, pl.stakes[j]), budget) === myTier)
                    .slice(0, 30)
                : [];
              return (
                <div key={j} style={{ borderTop:"1px solid #f1f5f9", marginTop:8, paddingTop:8 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                    <span style={{ fontWeight:800, fontSize:15, color:"#1e293b" }}>{nums(c, pl.btId)}</span>
                    {odds > 0 && <TierBadge payout={calcPayout(odds, pl.stakes[j])} totalStake={budget} />}
                    <span style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:4 }}>
                      <button style={{ ...stepBtn, opacity:pl.stakes[j] > 100 ? 1 : 0.35 }} disabled={pl.stakes[j] <= 100}
                        onClick={() => addAmount(pl, j, -100)} aria-label={`${nums(c, pl.btId)}の金額を減らす`}>−</button>
                      <span style={{ minWidth:54, textAlign:"center", fontWeight:700, fontSize:13 }}>¥{fmt(pl.stakes[j])}</span>
                      <button style={stepBtn} onClick={() => addAmount(pl, j, 100)} aria-label={`${nums(c, pl.btId)}の金額を増やす`}>＋</button>
                    </span>
                  </div>
                  <div style={{ fontSize:12, color:"#475569", margin:"2px 0" }}>{names(c, pl.btId)}</div>
                  <div style={{ display:"flex", alignItems:"center", fontSize:12, color:"#64748b" }}>
                    {odds > 0 ? <span>{est ? "目安" : ""}{odds}倍 → 払戻 ¥{fmt(calcPayout(odds, pl.stakes[j]))}</span> : <span />}
                    {myTier && (
                      <button style={{ ...link, marginLeft:"auto" }}
                        onClick={() => setOpenAlt(isOpen ? null : { btId:pl.btId, j })} aria-expanded={isOpen}
                        aria-label={`${nums(c, pl.btId)}を入れ替える`}>
                        {isOpen ? "閉じる" : "変更"}
                      </button>
                    )}
                  </div>
                  {isOpen && myTier && (
                    <div style={{ marginTop:6, padding:8, background:"#f8fafc", borderRadius:8 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:alts.length ? 8 : 0 }}>
                        <span style={{ fontSize:12, color:"#475569" }}>この買い目の案</span>
                        {TIER_NAMES.map(n => (
                          <button key={n} style={{ ...btn(myTier === n, "#1e40af"), padding:"3px 10px", fontSize:12 }}
                            aria-pressed={myTier === n} aria-label={`${j + 1}点目を${n}案にする`}
                            onClick={() => setSlotTier(pl, j, n)}>{n}</button>
                        ))}
                      </div>
                      {alts.length === 0 && <div style={{ fontSize:12, color:"#94a3b8", marginTop:6 }}>この案で入れ替えられる候補はありません。</div>}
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
      {result && (
        <div style={{ position:"sticky", bottom:0, background:"#fff", paddingTop:8, marginTop:4, borderTop:"1px solid #e2e8f0" }}>
          <div style={{ display:"flex", justifyContent:"space-between", fontSize:13, fontWeight:800, color:"#1e293b", marginBottom:6 }}>
            <span>合計 {totalPts}点</span><span>¥{fmt(result.total)}</span>
          </div>
          {result.total !== budget && (
            <div style={{ fontSize:12, fontWeight:700, textAlign:"right", marginBottom:6, color:result.total > budget ? "#dc2626" : "#64748b" }}>
              {result.total > budget ? `予算を ¥${fmt(result.total - budget)} 超えています` : `残り ¥${fmt(budget - result.total)}`}
            </div>
          )}
          {edited && <button style={{ ...link, display:"block", marginLeft:"auto", marginBottom:6 }} onClick={() => setPins({})}>自動の買い目と金額に戻す</button>}
          <button style={{ ...btn(true,"#1e40af"), width:"100%", padding:"12px 0", borderRadius:8, fontSize:14 }}
            onClick={() => {
              const bets = []; let id = 0;
              for (const pl of result.plans) pl.combos.forEach((combo, j) => bets.push({ ...betBase(id++, combo, pl.btId, model), stake:pl.stakes[j], aiLabel:"券種ミックス" }));
              adoptPattern(bets, result.plans[0].btId, { budget });
            }}>
            この組み合わせにする
          </button>
        </div>
      )}
    </div>
  );
}

function PatternTab({ active, adoptPattern, patternBudget, setPatternBudget }) {
  const budget = Number(patternBudget) || 0;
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
        <div style={{ ...CARD, textAlign:"center", padding:32, color:"#94a3b8" }}>
          <div style={{ fontSize:32, marginBottom:8 }}>🐎</div>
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
          <label htmlFor="pat-budget" style={{ fontSize:13, fontWeight:700, color:"#475569" }}>予算</label>
          <input id="pat-budget" style={{ ...INP, width:96 }} type="number" step="500" placeholder="1000"
            value={patternBudget} onChange={e => setPatternBudget(e.target.value)} />
          {[1000,3000,5000].map(v => (
            <button key={v} style={{ ...btn(Number(patternBudget)===v,"#1e40af"), padding:"6px 8px", fontSize:11 }}
              onClick={() => setPatternBudget(String(v))} aria-pressed={Number(patternBudget)===v}>
              {v>=10000?`${v/10000}万`:fmt(v)}
            </button>
          ))}
        </div>
        {(useAutoMark || filler.length > 0) && (
          <div style={{ fontSize:11, color:"#64748b", marginTop:8 }}>
            {useAutoMark && `印がないので、オッズ上位${honmei_list.length + partner_list.length}頭を◎○にしています。`}
            {useAutoMark && filler.length > 0 && " "}
            {filler.length > 0 && `相手の印が足りないので、${filler.map(h => `${h.num}番`).join("、")}を補いました。`}
          </div>
        )}
      </div>

      <MixPlanner active={active} model={model} honmei={honmei} partners={all_partners} budget={budget > 0 ? budget : 1000} adoptPattern={adoptPattern} />
    </>
  );
}

/* ================================================================
   KeibaApp — メイン
================================================================ */
const STORAGE_KEY = "keiba-app-v1";
function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
const SAVED = loadSaved();

export default function KeibaApp() {
  const [raceName,      setRaceName]      = useState(SAVED?.raceName ?? "");
  const [oddsTime,      setOddsTime]      = useState(SAVED?.oddsTime ?? null);
  const [count,         setCount]         = useState(SAVED?.count ?? 8);
  const [horses,        setHorses]        = useState(() => Array.isArray(SAVED?.horses) && SAVED.horses.length === 18 ? SAVED.horses.map(h => h.mark && h.mark !== "◎" ? { ...h, mark:"○" } : h) : makeHorses());
  const [betType,       setBetType]       = useState(SAVED?.betType ?? "umaren");
  const [bets,          setBets]          = useState(SAVED?.bets ?? null);
  const [designResult,  setDesignResult]  = useState(SAVED?.designResult ?? null);
  const [settingsDirty, setSettingsDirty] = useState(SAVED?.settingsDirty ?? false);
  const [screen,        setScreen]        = useState(SAVED?.screen && SAVED.screen !== "setting" ? SAVED.screen : "input");
  const [patternBudget, setPatternBudget] = useState(SAVED?.patternBudget ?? "1000");

  // 変更のたびに端末へ自動保存（Setは配列に変換）
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        raceName, count, horses, betType, bets, designResult, settingsDirty,
        screen, patternBudget, oddsTime,
      }));
    } catch { /* 容量超過・プライベートモード等は無視 */ }
  }, [raceName, count, horses, betType, bets, designResult, settingsDirty, screen,
      patternBudget, oddsTime]);

  const resetAll = useCallback(() => {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* noop */ }
    setRaceName(""); setOddsTime(null); setCount(8); setHorses(makeHorses()); setBetType("umaren");
    setBets(null); setDesignResult(null);
    setSettingsDirty(false); setPatternBudget("1000");
  }, []);

  const active   = useMemo(() => horses.slice(0, count).filter(h => !h.scratched), [horses, count]);   // 取消馬を除く出走馬
  const bt       = useMemo(() => BET_TYPES.find(b => b.id===betType), [betType]);
  const totalStake = useMemo(() => bets ? bets.reduce((s,b) => s+(Number(b.stake)||0), 0) : 0, [bets]);
  const axisNums   = useMemo(() => new Set(
    active.filter(h => h.mark==="◎").map(h => h.num)
  ), [active]);


  const setHorseField = useCallback((i, field, val) => {
    setHorses(prev => { const n=[...prev]; n[i]={...n[i],[field]:val}; return n; });
    setSettingsDirty(true);
  }, []);

  const toggleMark = useCallback((i, mark) => {
    setHorses(prev => {
      // ◎は2頭まで。3頭目を付けたら、先に付けた方を外す
      const axes = prev.map((h, j) => ({ h, j })).filter(x => x.h.mark === "◎" && x.j !== i)
        .sort((a, b) => (a.h.axisAt || 0) - (b.h.axisAt || 0));
      const drop = mark === "◎" && prev[i].mark !== "◎" && axes.length >= 2 ? axes[0].j : -1;
      return prev.map((h, j) => {
        if (j === i) return { ...h, mark: h.mark === mark ? "" : mark, axisAt: Date.now() };
        if (j === drop) return { ...h, mark:"" };
        return h;
      });
    });
    setSettingsDirty(true);
  }, []);
  const importRace = useCallback(parsed => {
    setHorses(prev => {
      const next = makeHorses();
      parsed.horses.forEach(h => {
        const i = h.num - 1;
        if (i < 0 || i >= 18) return;
        const old = prev[i];
        // 同じ馬（または未入力だった枠）の印は引き継ぐ。取消馬の印は外す
        const keep = !h.scratched && old.mark && (!old.name || old.name === h.name);
        next[i] = { ...next[i], name:h.name, odds:h.odds,
                    scratched:h.scratched, mark:keep ? old.mark : "" };
      });
      return next;
    });
    setCount(Math.min(18, Math.max(parsed.maxNum, 6)));
    setOddsTime(Date.now());
    setSettingsDirty(true);
  }, []);
  const changeCount = useCallback(v => { setCount(v); setSettingsDirty(true); }, []);

  const setBetField    = useCallback((id, field, val) => setBets(prev => prev.map(b => b.id===id ? {...b,[field]:val} : b)), []);
  const clampBetStake  = useCallback(id => setBets(prev => prev.map(b => b.id===id ? {...b,stake:clampStake(b.stake)} : b)), []);

  const adoptPattern = useCallback((newBets, btId, meta = null) => {
    if (btId) setBetType(btId);
    setBets(newBets); setDesignResult(meta);
    setSettingsDirty(false); setScreen("bets");
  }, []);

  const TABS = [
    { id:"input",   label:"📋 馬入力" },
    { id:"ai",      label:"🛠 買い目を作る" },
    { id:"bets",    label:`🎯 買い目一覧${bets ? ` ${bets.length}` : ""}` },
  ];

  return (
    <div style={{ fontFamily:"system-ui,sans-serif", maxWidth:680, margin:"0 auto", padding:12, background:"#f1f5f9", minHeight:"100vh" }}>
      <header>
        <div style={{ background:"linear-gradient(135deg,#1e3a8a,#2563eb)", color:"#fff", borderRadius:14, padding:"16px 20px", marginBottom:12, display:"flex", alignItems:"center", gap:12 }}>
          <span style={{ fontSize:28 }} aria-hidden="true">🏇</span>
          <div>
            <div style={{ fontWeight:800, fontSize:18 }}>買い目検討アプリ</div>
            {raceName && <div style={{ fontSize:12, opacity:0.75 }}>{raceName}</div>}
          </div>
        </div>
      </header>
      <nav aria-label="タブ">
        <div style={{ display:"flex", background:"#fff", borderRadius:12, marginBottom:12, overflow:"hidden", boxShadow:"0 1px 4px rgba(0,0,0,.08)" }} role="tablist">
          {TABS.map(t => (
            <button key={t.id} role="tab" aria-selected={screen===t.id}
              style={{ ...tabStyle(screen===t.id), position:"relative", whiteSpace:"nowrap", fontSize:12, padding:"11px 0" }} onClick={() => setScreen(t.id)}>
              {t.label}
              {t.id==="bets" && bets && settingsDirty && (
                <span style={{ position:"absolute", top:7, right:6, width:8, height:8, borderRadius:"50%", background:"#dc2626" }} aria-label="設定変更あり" />
              )}
            </button>
          ))}
        </div>
      </nav>
      <main>
        {screen==="input" && (
          <>
            <HorseInputTab
              horses={horses} count={count} raceName={raceName}
              setRaceName={setRaceName} setCount={changeCount}
              setHorseField={setHorseField} toggleMark={toggleMark} onReset={resetAll}
              onImport={importRace} oddsTime={oddsTime}
            />
            <button style={{ ...btn(true), width:"100%", padding:"13px 0", fontSize:15, borderRadius:12 }}
              onClick={() => setScreen("ai")}>買い目を作る →</button>
          </>
        )}
        {screen==="bets" && (
          <BetsTab
            bets={bets} settingsDirty={settingsDirty} designResult={designResult}
            bt={bt} axisNums={axisNums} totalStake={totalStake}
            setScreen={setScreen} setBetField={setBetField}
            clampBetStake={clampBetStake}
          />
        )}
        {screen==="ai" && (
          <PatternTab active={active} adoptPattern={adoptPattern}
            patternBudget={patternBudget} setPatternBudget={setPatternBudget}
            
          />
        )}
      </main>
    </div>
  );
}
