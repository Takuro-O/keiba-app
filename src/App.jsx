import { useState, useMemo, useCallback, useEffect } from "react";
import { parseShutuba } from "./parse.js";
import { makeOddsModel } from "./oddsModel.js";

/* ================================================================
   PURE HELPERS
================================================================ */
function combinations(arr, k) {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [first, ...rest] = arr;
  return [...combinations(rest, k - 1).map(c => [first, ...c]), ...combinations(rest, k)];
}
function permutations(arr, k) {
  if (k === 0) return [[]];
  const result = [];
  arr.forEach((item, i) => {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    permutations(rest, k - 1).forEach(p => result.push([item, ...p]));
  });
  return result;
}
const roundUp100 = n => Math.ceil(n / 100) * 100;
const fmt        = n => Math.floor(Number(n)).toLocaleString();
const clampStake = v => Math.max(100, Math.floor(Number(v) / 100) * 100) || 100;

// JRA払戻計算: 100円単位ごとに floor(odds*100/10)*10 の繰り返し = floor(odds*stake/10)*10
function calcPayout(odds, stake) {
  if (!odds || !stake || Number(odds) <= 0 || Number(stake) <= 0) return null;
  return Math.floor(Number(odds) * Number(stake) / 10) * 10;
}

// JRA規定: 馬券種ごとの最小出走頭数
function getMinHorses(betTypeId) {
  if (betTypeId === "sanrenpuku" || betTypeId === "sanrentan") return 4;
  if (betTypeId === "umaren"     || betTypeId === "umatan" || betTypeId === "wide") return 3;
  return 1;
}

// JRA規定: 複勝の的中対象頭数（出走頭数による）
// 8頭以上→3着以内 / 6〜7頭→2着以内 / 5頭以下→原則発売なし
function getFukushoRule(count) {
  if (count <= 5) return { label:"発売なし", level:"error",
    note:`${count}頭立てでは複勝は発売されません。` };
  if (count <= 7) return { label:"2着以内", level:"warn",
    note:`${count}頭立てでは複勝は2着以内が的中です。` };
  return { label:"3着以内", level:"ok", note:`${count}頭立てでは複勝は3着以内が的中です。` };
}

/* ================================================================
   DOMAIN CONSTANTS
================================================================ */
// ◎○は1頭制限 / ▲△×は複数頭OK
const MARKS      = ["◎", "○", "▲", "△", "×"];
const MARK_COLOR = { "◎":"#dc2626","○":"#2563eb","▲":"#059669","△":"#d97706","×":"#7c3aed" };
const MARK_BG    = { "◎":"#fee2e2","○":"#dbeafe","▲":"#d1fae5","△":"#fef3c7","×":"#ede9fe" };

const BET_TYPES = [
  { id:"tansho",     name:"単勝",   legs:1, ordered:false },
  { id:"fukusho",    name:"複勝",   legs:1, ordered:false },
  { id:"umaren",     name:"馬連",   legs:2, ordered:false },
  { id:"umatan",     name:"馬単",   legs:2, ordered:true  },
  { id:"wide",       name:"ワイド", legs:2, ordered:false },
  { id:"sanrenpuku", name:"三連複", legs:3, ordered:false },
  { id:"sanrentan",  name:"三連単", legs:3, ordered:true  },
];
const BET_GUIDE = {
  tansho:     "1頭に自信があるときに。印をつけた馬はすべて買い目になります。",
  fukusho:    "的中率重視で配当は低め。堅く取りたいときに。",
  umaren:     "◎と相手1頭なら1点向き。相手が絞れないときは流しにします。",
  umatan:     "順番まで当てる券種。高配当狙いは1点、裏表で保険をかけるなら2点以上。",
  wide:       "的中しやすく、2頭に自信があれば1点でも成立します。",
  sanrenpuku: "的中しにくいので、軸1頭からの流しで点数を増やすのが基本です。",
  sanrentan:  "最も難しく、点数も増えがちです。1点あたりが薄くなりすぎないよう注意。",
};
const DEFAULT_PARTNER_MARKS = ["○","▲","△","×"];   // 相手の印（◎は軸）

// 生成時にオッズが分かるのは単勝のみ（馬ごとの入力オッズ）。他券種は買い目ごとに手入力する。
function estimateComboOdds(combo, btId) {
  if (btId === "tansho")  return Number(combo[0]?.odds) || null;
  if (btId === "fukusho") return Number(combo[0]?.fukuLow) || null;   // 複勝は幅の下限（保守的）
  return null;
}
// 買い目1点の基本情報（単勝=単勝オッズ／複勝=複勝の下限／他=単勝オッズからの推定[幅つき]）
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
   DOMAIN LOGIC
================================================================ */
function generateCombos(betTypeId, active, partnerMarks) {
  const bt = BET_TYPES.find(b => b.id === betTypeId);

  // 単勝・複勝: 印をつけた馬すべて
  if (bt.legs === 1) {
    const sel = active.filter(h => h.mark);
    if (!sel.length) throw new Error("印をつけた馬がいません");
    return sel.map(h => [h]);
  }

  // 1頭軸流し: ◎を軸に ○▲△× へ流す
  const axis     = active.find(h => h.mark === "◎");
  const partners = active.filter(h => ["○","▲","△","×"].includes(h.mark) && partnerMarks.has(h.mark));
  if (!axis) throw new Error("◎本命の印がありません。馬入力タブで軸にする馬に ◎ をつけてください");
  if (!partners.length) throw new Error("相手の印がありません。馬入力タブで、相手にする馬に ○▲△× をつけてください");
  if (bt.legs === 2) return partners.map(p => [axis, p]);          // 馬単は◎1着固定
  if (partners.length < 2) throw new Error("三連系は相手が2頭以上必要です");
  return bt.ordered
    ? permutations(partners, 2).map(([p1, p2]) => [axis, p1, p2])
    : combinations(partners, 2).map(([p1, p2]) => [axis, p1, p2]);
}

/** オッズ逆比例配分: 各点に最低100円を確保し、残りを 1/オッズ の比で配分（合計は予算以内・0円の点なし） */
function allocateInverse(oddsArr, budget) {
  const weights = oddsArr.map(o => 1 / o);
  const wSum    = weights.reduce((s, w) => s + w, 0);
  const extra   = budget - oddsArr.length * 100;
  return weights.map(w => 100 + Math.floor(extra * w / wSum / 100) * 100);
}

/**
 * 予算から賭け金を自動配分
 * stakeMode: 'uniform'（均等）| 'inverse'（オッズ逆比例）
 * 単勝以外のオッズは単勝オッズからの推定値（全馬の単勝オッズが必要）。推定できなければ均等配分。
 */
function budgetDesign(combos, budget, betTypeId, stakeMode = "uniform", model = null) {
  const count = combos.length;
  const minRequired = count * 100;
  if (budget < minRequired)
    throw new Error(`予算が足りません。${count}点には最低 ¥${minRequired.toLocaleString()} 必要です。現在 ¥${budget.toLocaleString()}。`);

  const mkBets = stakes => combos.map((combo, i) => ({ ...betBase(i, combo, betTypeId, model), stake:stakes[i] }));

  if (stakeMode === "inverse") {
    const oddsArr = combos.map(c => comboOdds(c, betTypeId, model));
    if (oddsArr.every(Boolean) && !oddsArr.every(o => o === oddsArr[0])) {
      const stakes = allocateInverse(oddsArr, budget);
      return { bets:mkBets(stakes), perStake:null, total:stakes.reduce((s,v)=>s+v,0), count, stakeMode:"inverse" };
    }
  }
  const perStake = Math.floor(budget / count / 100) * 100;
  return { bets:mkBets(combos.map(() => perStake)), perStake, total:perStake*count, count, stakeMode:"uniform" };
}

/** 入力済みの買い目オッズを使った再配分（買い目タブ用） */
function redistribute(bets, mode, budget, target) {
  const n = bets.length;
  if (mode === "uniform" || mode === "inverse") {
    if (!(budget > 0)) throw new Error("予算を入力してください");
    if (budget < n * 100) throw new Error(`予算が足りません。${n}点には最低 ¥${(n*100).toLocaleString()} 必要です。`);
  }
  if (mode === "uniform") {
    const per = Math.floor(budget / n / 100) * 100;
    return bets.map(b => ({ ...b, stake:per }));
  }
  const oddsArr = bets.map(b => Number(b.resultOdds));
  const missing = oddsArr.filter(o => !(o > 0)).length;
  if (missing) throw new Error(`オッズが未入力の買い目が${missing}点あります。全点に入力してください。`);
  if (mode === "inverse") {
    const st = allocateInverse(oddsArr, budget);
    return bets.map((b, i) => ({ ...b, stake:st[i] }));
  }
  if (mode === "target") {
    if (!(target > 0)) throw new Error("目標払戻額を入力してください");
    return bets.map((b, i) => ({ ...b, stake:roundUp100(target / oddsArr[i]) }));
  }
  throw new Error("不明な配分方法です");
}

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
   StakeModeToggle — 均等/オッズ逆比例配分の切り替え
================================================================ */
function StakeModeToggle({ stakeMode, setStakeMode }) {
  return (
    <div style={{ marginTop:12, padding:"10px 14px", background:"#f8fafc", borderRadius:10, border:"1px solid #e2e8f0" }}>
      <div style={{ fontSize:12, fontWeight:700, color:"#475569", marginBottom:8 }}>賭け金の配分</div>
      <div style={{ display:"flex", gap:8 }}>
        <button
          style={{ ...btn(stakeMode==="uniform","#2563eb"), flex:1 }}
          onClick={() => setStakeMode("uniform")}
          aria-pressed={stakeMode==="uniform"}>
          均等配分
        </button>
        <button
          style={{ ...btn(stakeMode==="inverse","#2563eb"), flex:1 }}
          onClick={() => setStakeMode("inverse")}
          aria-pressed={stakeMode==="inverse"}>
          オッズ逆比例
        </button>
      </div>
      <div style={{ marginTop:8, fontSize:11, color:"#94a3b8", lineHeight:1.5 }}>
        {stakeMode==="inverse"
          ? "低オッズに多く、高オッズに少なく配分し、的中時の払戻を揃えます。単勝以外は、単勝から推定したオッズを使います。推定できないときは均等配分です。"
          : "全買い目に同じ金額を配分します。"}
      </div>
    </div>
  );
}

/* ================================================================
   CopyBetsButton — 買い目をクリップボードにコピー
================================================================ */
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

  function handleImport() {
    try {
      const parsed = parseShutuba(pasteTxt);
      onImport(parsed);
      setPasteTxt(""); setShowImport(false);
      setImpMsg({ type: parsed.withOdds ? "success" : "warn",
        text:`${parsed.horses.length}頭を取り込みました。出走${parsed.runners}頭${parsed.scratched ? `、取消${parsed.scratched}頭` : ""}。` +
             (parsed.withOdds ? "" : "オッズは読み取れませんでした。") });
    } catch(e) { setImpMsg({ type:"error", text:e.message }); }
  }

  return (
    <>
      {confirm && <ConfirmDialog message="入力した馬・買い目・設定をすべて消去します。よろしいですか？"
        onConfirm={() => { setConfirm(false); onReset(); }} onCancel={() => setConfirm(false)} />}

      {showImport ? (
        <div style={{ ...CARD, border:"2px solid #2563eb" }}>
          <div style={{ fontSize:13, fontWeight:700, color:"#1e40af", marginBottom:6 }}>出馬表の取り込み</div>
          <div style={{ fontSize:12, color:"#94a3b8", marginBottom:8 }}>
            ネットケイバの出馬表をコピーして貼り付けます。馬名とオッズ、取消馬が入ります。
          </div>
          <textarea aria-label="出馬表の貼り付け" value={pasteTxt} rows={3}
            onChange={e => { setPasteTxt(e.target.value); setImpMsg(null); }}
            placeholder="ここに貼り付け…"
            style={{ ...INP, resize:"vertical", fontFamily:"inherit" }} />
          <div style={{ display:"flex", gap:8, marginTop:8 }}>
            <button style={{ ...btn(true,"#2563eb"), flex:1, padding:"10px 0", opacity:pasteTxt.trim() ? 1 : 0.5 }}
              onClick={handleImport} disabled={!pasteTxt.trim()}>取り込む</button>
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
            onClick={() => { setShowImport(true); setImpMsg(null); }}>貼り直す</button>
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
          <div style={{ marginTop:8, fontSize:12, color:"#475569" }}>取消を除く出走は{runners}頭です。券種の制限は、この頭数で判定します。</div>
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
          印の意味: ◎本命で軸になる馬、○対抗 ▲単穴、△連下、×穴馬。◎○は1頭だけ、▲△×は何頭でも。入力は自動で保存されます。
        </div>
      </div>

      <button style={{ ...btn(false), width:"100%", padding:"10px 0", marginBottom:12, color:"#dc2626" }}
        onClick={() => setConfirm(true)}>すべて消去してリセット</button>
    </>
  );
}

/* ================================================================
   SettingTab
================================================================ */
function SettingTab({ betType, partnerMarks, isLegs1, previewCount, changeBetType, togglePartner, active, onBetsReady, count }) {
  const [error,   setError]   = useState(null);
  const [confirm, setConfirm] = useState(null);
  const fukushoRule = betType === "fukusho" ? getFukushoRule(count) : null;

  function showConfirm(msg) { return new Promise(resolve => setConfirm({ message:msg, resolve })); }
  function closeConfirm(v)  { if (confirm) { confirm.resolve(v); setConfirm(null); } }

  async function generate() {
    setError(null);
    try {
      const combos = generateCombos(betType, active, partnerMarks);
      if (!combos.length) { setError("買い目が生成できませんでした"); return; }
      if (combos.length > 120) { const ok = await showConfirm(`${combos.length}通り生成されます。続けますか？`); if (!ok) return; }
      const model = makeOddsModel(active);
      onBetsReady(combos.map((combo, i) => ({ ...betBase(i, combo, betType, model), stake:100 })), null);
    } catch(e) { setError(e.message); }
  }

  return (
    <>
      {confirm && <ConfirmDialog message={confirm.message} onConfirm={() => closeConfirm(true)} onCancel={() => closeConfirm(false)} />}

      {/* ① 馬券種 — 出走頭数で無効制御 */}
      <div style={CARD}>
        <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:10 }}>① 馬券種</div>
        <div style={{ display:"flex", flexWrap:"wrap", gap:8 }} role="group" aria-label="馬券種">
          {BET_TYPES.map(b => {
            const minH     = getMinHorses(b.id);
            const disabled = count < minH;
            return (
              <div key={b.id} style={{ position:"relative" }}>
                <button
                  style={{ ...btn(betType===b.id), opacity:disabled ? 0.35 : 1, cursor:disabled ? "not-allowed" : "pointer" }}
                  onClick={() => !disabled && changeBetType(b.id)}
                  aria-pressed={betType===b.id}
                  title={disabled ? `${minH}頭以上のレースで買えます` : undefined}
                  disabled={disabled}>
                  {b.name}
                </button>
                {disabled && (
                  <div style={{ position:"absolute", top:-6, right:-6, background:"#dc2626", color:"#fff", borderRadius:10, fontSize:9, padding:"1px 4px", fontWeight:700 }}>{minH}頭〜</div>
                )}
              </div>
            );
          })}
        </div>
        <div style={{ marginTop:10, fontSize:12, color:"#475569" }}>{BET_GUIDE[betType]}</div>
        {count < 4 && (
          <div style={{ marginTop:8, fontSize:11, color:"#94a3b8" }}>
            三連系は4頭以上、馬連・馬単・ワイドは3頭以上で買えます。
          </div>
        )}
        {fukushoRule && fukushoRule.note && (
          <div role="alert" style={{ marginTop:10, padding:"8px 12px", borderRadius:8, fontSize:12, fontWeight:600,
            background: fukushoRule.level==="error" ? "#fef2f2" : "#f8fafc",
            color:       fukushoRule.level==="error" ? "#dc2626"  : "#475569",
            border:     `1px solid ${fukushoRule.level==="error" ? "#fca5a5" : "#e2e8f0"}` }}>
            {fukushoRule.note}
          </div>
        )}
      </div>

      {betType === "wide" && (
        <div style={{ ...CARD, background:"#f8fafc", border:"1px solid #e2e8f0" }}>
          <div style={{ fontSize:12, color:"#475569" }}>
            ワイドのオッズには幅があります。入力値は目安で、実際の払戻と異なることがあります。
          </div>
        </div>
      )}

      {/* ② 相手の印（1頭軸流し） */}
      {isLegs1 ? (
        <div style={{ ...CARD, fontSize:12, color:"#64748b" }}>
          単勝・複勝は、印をつけた馬すべてが買い目になります。
        </div>
      ) : (
        <div style={CARD}>
          <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:10 }}>② 相手の印</div>
          <div style={{ marginBottom:8, padding:"8px 12px", background:"#eff6ff", borderRadius:8, fontSize:12, color:"#1e40af" }}>
            ◎本命が軸です。相手にする印を下で選びます。{betType === "umatan" && "馬単は◎が1着です。"}
          </div>
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }} role="group" aria-label="相手の印">
            {DEFAULT_PARTNER_MARKS.map(m => (
              <button key={m} style={markBtnStyle(m, partnerMarks.has(m))}
                onClick={() => togglePartner(m)} aria-pressed={partnerMarks.has(m)}>{m}</button>
            ))}
          </div>
        </div>
      )}

      {previewCount !== null && (
        <div style={{ ...CARD, background:previewCount>50 ? "#f1f5f9" : "#eff6ff", border:`1px solid ${previewCount>50 ? "#e2e8f0" : "#bfdbfe"}` }}>
          <div style={{ fontSize:14, fontWeight:700, color:previewCount>50 ? "#475569" : "#1e40af" }}>
            {previewCount > 0 ? `${previewCount}点できます。1点100円で ¥${fmt(previewCount*100)}` : "印の条件を満たしていません"}
          </div>
        </div>
      )}

      {error && (
        <div role="alert" style={{ padding:"10px 14px", borderRadius:10, background:"#fef2f2", color:"#dc2626",
          border:"1px solid #fca5a5", marginBottom:12, fontSize:14, fontWeight:600 }}>{error}</div>
      )}

      <button style={{ ...btn(true), width:"100%", padding:"14px 0", fontSize:16, borderRadius:12 }} onClick={generate}>
        買い目を生成する
      </button>
      <div style={{ marginTop:8, fontSize:11, color:"#94a3b8", textAlign:"center" }}>
        賭け金は、生成後の買い目タブで調整できます。
      </div>
    </>
  );
}

/* ================================================================
   AdjustPanel — 賭け金のまとめ調整（折りたたみ）
================================================================ */
function AdjustPanel({ bets, defaultBudget, defaultTarget, onApply, applyAllStakes }) {
  const [open,   setOpen]   = useState(false);
  const [budget, setBudget] = useState(defaultBudget ? String(defaultBudget) : "");
  const [target, setTarget] = useState(defaultTarget ? String(defaultTarget) : "");
  const [msg,    setMsg]    = useState(null);
  const filled = bets.filter(b => Number(b.resultOdds) > 0).length;

  function run(mode) {
    try {
      const next  = redistribute(bets, mode, Number(budget), Number(target));
      const total = next.reduce((s, b) => s + b.stake, 0);
      onApply(next, { budget: Number(budget) > 0 ? Number(budget) : total, count:next.length, stakeMode:mode, perStake:null, total });
      setMsg({ type:"success", text:`配分しました。合計 ¥${fmt(total)}` });
    } catch(e) { setMsg({ type:"error", text:e.message }); }
  }
  const smallBtn = { ...btn(true,"#2563eb"), flex:1, padding:"10px 0", fontSize:12, whiteSpace:"nowrap" };

  return (
    <div style={CARD}>
      <button onClick={() => setOpen(o => !o)} aria-expanded={open}
        style={{ width:"100%", display:"flex", justifyContent:"space-between", alignItems:"center", padding:0,
          background:"transparent", border:"none", cursor:"pointer", fontSize:14, fontWeight:700, color:"#334155" }}>
        <span>賭け金をまとめて調整</span>
        <span style={{ color:"#94a3b8", fontSize:12 }}>{open ? "閉じる ▲" : "開く ▼"}</span>
      </button>
      {open && (
        <div style={{ marginTop:12 }}>
          <div style={{ fontSize:12, color:"#94a3b8", marginBottom:6 }}>全点を同じ金額に</div>
          <div style={{ display:"flex", gap:8, marginBottom:14 }}>
            {[100,200,500,1000].map(v => (
              <button key={v} style={{ ...btn(false), flex:1, padding:"8px 0" }} onClick={() => applyAllStakes(v)}>{fmt(v)}円</button>
            ))}
          </div>
          <div style={{ fontSize:12, color:"#94a3b8", marginBottom:6 }}>
            予算や目標から配分します。オッズ入力済みは {filled}/{bets.length}点で、推定オッズも使います。
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:10 }}>
            <div>
              <label htmlFor="re-budget" style={{ fontSize:11, color:"#64748b", fontWeight:600, display:"block", marginBottom:4 }}>予算</label>
              <input id="re-budget" style={INP} type="number" inputMode="numeric" step="500" placeholder="例 3000"
                value={budget} onChange={e => { setBudget(e.target.value); setMsg(null); }} />
            </div>
            <div>
              <label htmlFor="re-target" style={{ fontSize:11, color:"#64748b", fontWeight:600, display:"block", marginBottom:4 }}>目標払戻額</label>
              <input id="re-target" style={INP} type="number" inputMode="numeric" step="1000" placeholder="未設定"
                value={target} onChange={e => { setTarget(e.target.value); setMsg(null); }} />
            </div>
          </div>
          <div style={{ display:"flex", gap:8 }}>
            <button style={smallBtn} onClick={() => run("uniform")}>均等配分</button>
            <button style={smallBtn} onClick={() => run("inverse")}>オッズ逆比例</button>
            <button style={smallBtn} onClick={() => run("target")}>目標逆算</button>
          </div>
          <Msg msg={msg} />
        </div>
      )}
    </div>
  );
}

/* ================================================================
   BetsTab
================================================================ */
function BetsTab({ bets, settingsDirty, designResult, bt, axisNums, totalStake, setScreen, setBetField, clampBetStake, applyAllStakes, onReplaceBets, defaultBudget, defaultTarget }) {
  if (!bets || !bets.length) {
    return (
      <div style={{ ...CARD, textAlign:"center", padding:40 }}>
        <div style={{ fontSize:40, marginBottom:10 }} aria-hidden="true">🎯</div>
        <p style={{ color:"#94a3b8", margin:0 }}>「設定」タブで買い目を生成してください</p>
      </div>
    );
  }
  const modeLabel = designResult ? ({ inverse:"オッズ逆比例", target:"目標払戻で逆算" })[designResult.stakeMode] || "均等" : null;
  const hasEst    = bets.some(b => b.oddsEst && Number(b.resultOdds) === b.oddsEst.mid);
  const typeOf    = b => BET_TYPES.find(x => x.id === (b.btId || bt.id)) || bt;
  const typeIds   = [...new Set(bets.map(b => typeOf(b).id))];
  const mixed     = typeIds.length > 1;

  return (
    <>
      {settingsDirty && (
        <div role="alert" style={{ background:"#fef2f2", border:"2px solid #fca5a5", borderRadius:12, padding:"12px 16px", marginBottom:12, display:"flex", justifyContent:"space-between", alignItems:"center", gap:10 }}>
          <div>
            <div style={{ fontWeight:700, color:"#991b1b", fontSize:13 }}>設定か馬の入力が変わりました</div>
            <div style={{ fontSize:12, color:"#dc2626" }}>いまの買い目は変更前の内容です。必要なら作り直してください。</div>
          </div>
          <button style={{ ...btn(true,"#dc2626"), whiteSpace:"nowrap", fontSize:12 }} onClick={() => setScreen("setting")}>設定へ</button>
        </div>
      )}

      {(() => {
        const warns = [];
        if (!mixed && bt.id === "sanrentan" && bets.length >= 20)
          warns.push("三連単は控除率が27.5%と高く、点数が多いと期待値が下がります。馬連や三連複も検討してください。");
        const horsesIn = new Map(bets.flatMap(b => b.combo).map(h => [h.num, h]));
        if (!mixed && bt.id === "sanrentan" && horsesIn.size >= 4 && [...horsesIn.values()].every(h => Number(h.odds) >= 1 && Number(h.odds) <= 10))
          warns.push("人気馬だけの三連単です。点数の割にオッズが低くなりやすい買い方です。");
        return warns.map((w, i) => (
          <div key={i} style={{ ...CARD, background:"#fffbeb", border:"1px solid #fcd34d", fontSize:12, color:"#92400e" }}>{w}</div>
        ));
      })()}

      {bets.length >= 8 && totalStake / bets.length <= 200 && (
        <div style={{ ...CARD, background:"#fffbeb", border:"1px solid #fcd34d", fontSize:12, color:"#92400e" }}>
          {bets.length}点で、1点あたり平均 ¥{fmt(Math.round(totalStake / bets.length))} です。点数が多いと、的中しても外れ券の分で払戻が削られます。印を絞ることも検討してください。
        </div>
      )}

      {/* 合計（1か所にまとめる） */}
      <div style={{ ...CARD, background:"linear-gradient(135deg,#1e3a8a,#2563eb)", color:"#fff" }}>
        <div style={{ display:"flex", justifyContent:"space-around", textAlign:"center" }}>
          <div>
            <div style={{ fontSize:11, opacity:0.8, marginBottom:2 }}>馬券種</div>
            <div style={{ fontWeight:800, fontSize:18 }}>{mixed ? `${typeIds.length}券種` : bt.name}</div>
            <div style={{ fontSize:11, opacity:0.7 }}>{mixed ? typeIds.map(id => BET_TYPES.find(x => x.id === id).name).join("・") : (bt.legs > 1 ? "1頭軸流し" : "印の馬すべて")}</div>
          </div>
          <div><div style={{ fontSize:11, opacity:0.8, marginBottom:2 }}>点数</div><div style={{ fontWeight:800, fontSize:22 }}>{bets.length}点</div></div>
          <div><div style={{ fontSize:11, opacity:0.8, marginBottom:2 }}>合計投資</div><div style={{ fontWeight:800, fontSize:22 }}>¥{fmt(totalStake)}</div></div>
        </div>
        {designResult && (
          <div style={{ marginTop:10, fontSize:11, opacity:0.85, textAlign:"center" }}>
            予算 ¥{fmt(designResult.budget)}{designResult.budget > totalStake ? ` ・ 端数 ¥${fmt(designResult.budget-totalStake)}` : ""} ・ 配分 {modeLabel}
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
        {(hasEst || bets.some(b => b.aiLabel)) && (
          <div style={{ fontSize:11, color:"#475569", marginBottom:10, lineHeight:1.6 }}>
            {hasEst && "オッズは単勝からの推定値で、幅つきです。実際のオッズを入れると正確になります。"}
            {hasEst && bets.some(b => b.aiLabel) && " "}
            {bets.some(b => b.aiLabel) && <span style={{ color:"#64748b" }}>パターンから採用</span>}
          </div>
        )}
        {bets.map((bet, idx) => {
          const payout     = calcPayout(bet.resultOdds, bet.stake);
          // 全体回収率: この1点が当たったとき「全投資額」に対して何%回収できるか
          const roi        = (payout && totalStake) ? (payout / totalStake * 100).toFixed(0) : null;
          // 推定オッズ（未編集のとき）は払戻・回収率を幅で表示
          const est      = bet.oddsEst && Number(bet.resultOdds) === bet.oddsEst.mid ? bet.oddsEst : null;
          const payLow   = est ? calcPayout(est.low,  bet.stake) : null;
          const payHigh  = est ? calcPayout(est.high, bet.stake) : null;
          const roiOf    = v => (v && totalStake) ? (v / totalStake * 100).toFixed(0) : "—";
          return (
            <div key={bet.id} style={{ border:"1px solid #e2e8f0", borderRadius:10, padding:12, marginBottom:10, background:"#fff" }}>
              <div style={{ display:"flex", gap:6, marginBottom:10, flexWrap:"wrap", alignItems:"center" }}>
                <span style={{ fontSize:11, color:"#94a3b8", minWidth:22 }}>#{idx+1}</span>
                {mixed && <span style={{ fontSize:11, fontWeight:700, color:"#1e40af", background:"#dbeafe", borderRadius:6, padding:"2px 6px" }}>{typeOf(bet).name}</span>}
                {bet.combo.map((h, j) => (
                  <span key={j} style={{ display:"flex", alignItems:"center", gap:4 }}>
                    {j > 0 && <span style={{ color:"#94a3b8", fontWeight:700 }}>{typeOf(bet).ordered ? "→" : "—"}</span>}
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
                  {est && <div style={{ fontSize:10, color:"#64748b", marginTop:3 }}>推定 {est.low}〜{est.high}倍</div>}
                </div>
                <div>
                  <div style={{ fontSize:11, color:"#94a3b8", marginBottom:4 }}>払戻 / 回収率</div>
                  <div style={{
                    padding:"6px 8px", borderRadius:6, fontSize:13, fontWeight:payout ? 700 : 400,
                    background:"#f8fafc", color:payout ? "#1e293b" : "#94a3b8", border:"1px solid #e2e8f0",
                  }}>
                    {payout ? (
                      <>
                        <div>{est ? `¥${fmt(payLow)}〜${fmt(payHigh)}` : `¥${fmt(payout)}`}</div>
                        <div style={{ fontSize:11, fontWeight:400 }}>{est ? `${roiOf(payLow)}〜${roiOf(payHigh)}%` : `${roi}%`}</div>
                      </>
                    ) : "—"}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        <div style={{ fontSize:11, color:"#94a3b8", lineHeight:1.6 }}>
          回収率は、その1点が当たった場合の全投資額に対する割合です。払戻は10円単位切り捨て。
        </div>
      </div>

      <CopyBetsButton bets={bets} bt={bt} />

      {/* 賭け金の調整（折りたたみ） */}
      <AdjustPanel bets={bets} defaultBudget={defaultBudget} defaultTarget={defaultTarget}
        onApply={onReplaceBets} applyAllStakes={applyAllStakes} />
    </>
  );
}

/* ================================================================
   PatternTab
================================================================ */
/* ================================================================
   MixPlanner — 複数の券種を、役割ごとの比率で予算配分する
================================================================ */
const MIX_TYPES = [
  { id:"tansho", tier:0 }, { id:"wide", tier:0 }, { id:"umaren", tier:1 }, { id:"umatan", tier:1 },
  { id:"sanrenpuku", tier:2 }, { id:"sanrentan", tier:2 },
];
const TIER_WEIGHT = [0.4, 0.3, 0.3];
const TIER_NAME   = ["的中重視", "中間", "高配当"];
const MIX_MAXPTS  = { tansho:1, wide:2, umaren:1, umatan:2, sanrenpuku:3, sanrentan:3 };

function mixCombos(btId, honmei, partners, k) {
  // ◎=軸。相手は ○▲△ の順に、券種ごとにずらして使う（同じ相手に集中させない）
  const [b, c, d] = partners;
  if (btId === "tansho") return [[honmei]].slice(0, k);
  if (btId === "wide")   return [b, c].filter(Boolean).slice(0, k).map(x => [honmei, x]);
  if (btId === "umaren") return [[honmei, d || partners[partners.length - 1]]].slice(0, k);
  if (btId === "umatan") return [b, c, d].filter(Boolean).slice(0, k).map(x => [honmei, x]);
  if (btId === "sanrenpuku") return [[b, c], [b, d], [c, d]].filter(pr => pr.every(Boolean)).slice(0, k).map(([x, y]) => [honmei, x, y]);
  if (btId === "sanrentan")  return [[b, c], [c, b], [d, b]].filter(pr => pr.every(Boolean)).slice(0, k).map(([x, y]) => [honmei, x, y]);
  return [];
}

function planMix(types, budget, honmei, partners, active, model) {
  const usable = MIX_TYPES.filter(t => types.includes(t.id) && active.length >= getMinHorses(t.id)
    && (t.id === "tansho" || (t.id === "umaren" || t.id === "wide" || t.id === "umatan" ? partners.length >= 1 : partners.length >= 2)));
  if (!honmei || usable.length === 0) return null;
  const tierCount = [0, 0, 0]; usable.forEach(t => tierCount[t.tier]++);
  const w = usable.map(t => TIER_WEIGHT[t.tier] / tierCount[t.tier]);
  const wsum = w.reduce((a, b) => a + b, 0);
  const plans = [];
  usable.forEach((t, i) => {
    const typeBudget = budget * w[i] / wsum;
    const maxK = Math.min(MIX_MAXPTS[t.id], Math.floor(typeBudget / 100));
    if (maxK < 1) return;
    const combos = mixCombos(t.id, honmei, partners, maxK);
    if (!combos.length) return;
    const each = Math.max(100, Math.floor(typeBudget / combos.length / 100) * 100);
    plans.push({ btId:t.id, tier:t.tier, typeBudget, combos, stakes:combos.map(() => each) });
  });
  if (!plans.length) return null;
  // 端数（100円単位の余り）を、的中重視の券種から順に1点ずつ足す
  let left = budget - plans.reduce((a, pl) => a + pl.stakes.reduce((x, y) => x + y, 0), 0);
  for (let guard = 0; left >= 100 && guard < 200; guard++) {
    for (const pl of plans) for (let j = 0; j < pl.stakes.length && left >= 100; j++) { pl.stakes[j] += 100; left -= 100; }
  }
  const total = plans.reduce((a, pl) => a + pl.stakes.reduce((x, y) => x + y, 0), 0);
  return { plans, total };
}

function MixPlanner({ active, model, honmei, partners, budget, adoptPattern }) {
  const [types, setTypes] = useState(["wide", "umaren", "sanrentan"]);
  const toggle = id => setTypes(t => t.includes(id) ? t.filter(x => x !== id) : [...t, id]);
  const result = planMix(types, budget, honmei, partners, active, model);
  const typeName = id => BET_TYPES.find(b => b.id === id).name;
  const sep = id => BET_TYPES.find(b => b.id === id).ordered ? "→" : "-";
  return (
    <div style={CARD}>
      <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:4 }}>券種を組み合わせる</div>
      <div style={{ fontSize:12, color:"#64748b", marginBottom:10 }}>
        予算 ¥{fmt(budget)} を、的中重視 4割、中間 3割、高配当 3割で分けます。同じ役割の券種は等分です。◎を軸に、相手は券種ごとにずらします。
      </div>
      <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:10 }} role="group" aria-label="組み合わせる券種">
        {MIX_TYPES.map(t => (
          <button key={t.id} style={{ ...btn(types.includes(t.id)), padding:"6px 10px", fontSize:12 }}
            onClick={() => toggle(t.id)} aria-pressed={types.includes(t.id)}>
            {typeName(t.id)}<span style={{ fontSize:10, opacity:0.75 }}> {TIER_NAME[t.tier]}</span>
          </button>
        ))}
      </div>
      {!result && <div style={{ fontSize:12, color:"#94a3b8" }}>券種を選んでください。◎と相手の印が必要です。</div>}
      {result && (
        <>
          {result.plans.map(pl => (
            <div key={pl.btId} style={{ fontSize:12, color:"#475569", padding:"8px 0", borderTop:"1px solid #f1f5f9" }}>
              <div style={{ display:"flex", justifyContent:"space-between", fontWeight:800, marginBottom:4 }}>
                <span>{typeName(pl.btId)}</span>
                <span>¥{fmt(pl.stakes.reduce((a, b) => a + b, 0))}</span>
              </div>
              {pl.combos.map((c, j) => {
                const base = betBase(0, c, pl.btId, model);
                const est = base.oddsEst, odds = Number(base.resultOdds);
                const lo = est ? est.low : odds, hi = est ? est.high : odds;
                return (
                  <div key={j} style={{ marginBottom:3 }}>
                    {c.map(h => h.num).join(sep(pl.btId))}　¥{fmt(pl.stakes[j])}
                    {odds > 0 && (
                      <span style={{ color:"#64748b" }}>
                        　{est ? `${lo}〜${hi}倍` : `${odds}倍`}　払戻 ¥{fmt(calcPayout(lo, pl.stakes[j]))}{est ? `〜${fmt(calcPayout(hi, pl.stakes[j]))}` : ""}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          <div style={{ fontSize:12, color:"#475569", margin:"8px 0", fontWeight:700 }}>
            合計 {result.plans.reduce((a, pl) => a + pl.combos.length, 0)}点　¥{fmt(result.total)}
          </div>
          <div style={{ fontSize:11, color:"#94a3b8", marginBottom:8 }}>払戻は、その1点が当たったときの金額です。オッズは単勝から推定した幅で、実際とはずれます。</div>
          <button style={{ ...btn(true,"#1e40af"), width:"100%", padding:"10px 0", borderRadius:8 }}
            onClick={() => {
              const bets = []; let id = 0;
              for (const pl of result.plans) pl.combos.forEach((combo, j) => bets.push({ ...betBase(id++, combo, pl.btId, model), stake:pl.stakes[j], aiLabel:"券種ミックス" }));
              adoptPattern(bets, result.plans[0].btId);
            }}>
            この組み合わせにする
          </button>
        </>
      )}
    </div>
  );
}

/* ================================================================
   TargetFinder — 絡めたい馬を指定して、目標払戻に届く1点買いを提案
================================================================ */
const PAYBACK_RATE = { tansho:0.8, umaren:0.775, umatan:0.75, wide:0.775, sanrenpuku:0.75, sanrentan:0.725 };
function TargetFinder({ active, model, budget, target, adoptPattern }) {
  const [must, setMust] = useState("");
  const horse = active.find(h => String(h.num) === must);
  if (!model) return (
    <div style={CARD}>
      <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:6 }}>この馬を絡めて買い目を探す</div>
      <div style={{ fontSize:12, color:"#94a3b8" }}>全馬の単勝オッズが必要です。馬入力タブで入れてください。</div>
    </div>
  );
  let rows = [], multis = [], matsu = [];
  if (horse) {
    const all = [];
    const others = active.filter(h => h.num !== horse.num);
    const defs = [];
    if (Number(horse.odds) >= 1 && getMinHorses("tansho") <= active.length) defs.push(["tansho", [[horse]]]);
    if (active.length >= 3) {
      defs.push(["umaren", others.map(o => [horse, o])]);
      defs.push(["wide",   others.map(o => [horse, o])]);
      defs.push(["umatan", [...others.map(o => [horse, o]), ...others.map(o => [o, horse])]]);
    }
    if (active.length >= 4) {
      const pairs = combinations(others, 2);
      defs.push(["sanrenpuku", pairs.map(([a,b]) => [horse, a, b])]);
      defs.push(["sanrentan", [
        ...permutations(others, 2).map(([a,b]) => [horse, a, b]),
        ...permutations(others, 2).map(([a,b]) => [a, horse, b]),
        ...permutations(others, 2).map(([a,b]) => [a, b, horse]),
      ]]);
    }
    for (const [btId, combos] of defs) {
      for (const combo of combos) {
        const base = betBase(0, combo, btId, model);
        const odds = Number(base.resultOdds);
        if (!(odds > 0)) continue;
        const stake = target > 0 ? roundUp100(target / odds) : 0;
        all.push({ btId, combo, base, odds, stake, prob: PAYBACK_RATE[btId] / odds });
      }
    }
    rows = target > 0 ? all.filter(r => !(budget > 0 && r.stake > budget)) : [];
    // 複数買い: 券種ごとに、的中しやすい組み合わせから予算内で足していく
    for (const btId of target > 0 ? ["wide","umaren","umatan","sanrenpuku","sanrentan"] : []) {
      const list = all.filter(r => r.btId === btId).sort((a, b) => b.prob - a.prob);
      const pick = []; let sum = 0;
      for (const r of list) {
        if (pick.length >= 10 || (budget > 0 && sum + r.stake > budget)) break;
        pick.push(r); sum += r.stake;
      }
      if (pick.length >= 2) multis.push({ btId, pick, total:sum, prob:Math.min(0.99, pick.reduce((a, r) => a + r.prob, 0)) });
    }
    // 松竹梅: 払戻の比率が 梅:竹:松 = 1:3:9 になるように、予算内で賭け金を配分する。目標払戻は使わない
    if (budget >= 500) {
      const T = budget, R = [1, 3, 9];
      for (const btId of ["wide","umaren","umatan","sanrenpuku","sanrentan"]) {
        const list = all.filter(r => r.btId === btId).sort((a, b) => a.odds - b.odds);
        if (list.length < 3) continue;
        const pool = list.length <= 40 ? list
          : Array.from({ length:40 }, (_, i) => list[Math.round(i * (list.length - 1) / 39)]);
        let best = null;
        for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) for (let k = j + 1; k < pool.length; k++) {
          const t3 = [pool[i], pool[j], pool[k]];
          const f = t3.reduce((a, r, x) => a + R[x] / r.odds, 0);
          if (f > 1) continue;                       // 梅が元返しにならない
          // 梅の払戻を L とし、予算に収まる最大の L を探す（元返し以上）
          let found = null;
          for (let L = T / f; L >= T; L -= T / 20) {
            const st = t3.map((r, x) => roundUp100(R[x] * L / r.odds));
            if (st.reduce((a, v) => a + v, 0) <= T) { found = st; break; }
          }
          if (!found) continue;
          if (t3[0].odds * found[0] < T) continue;
          const prob = t3.reduce((a, r) => a + r.prob, 0);
          if (!best || prob > best.prob) best = { btId, prob, tiers:t3.map((r, x) => [["梅","竹","松"][x], r, found[x]]) };
        }
        if (best) matsu.push(best);
      }
      matsu.sort((a, b) => b.prob - a.prob);
      matsu = matsu.slice(0, 2);
    }
    multis.sort((a, b) => b.prob - a.prob);
    multis = multis.slice(0, 3);
    rows.sort((a, b) => b.prob - a.prob || a.stake - b.stake);
    rows = rows.slice(0, 8);
  }
  const btName = id => BET_TYPES.find(b => b.id === id).name;
  return (
    <div style={CARD}>
      <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:4 }}>この馬を絡めて買い目を探す</div>
      <div style={{ fontSize:12, color:"#64748b", marginBottom:10 }}>
        絡めたい馬を選ぶと、松竹梅の3点買いを出します。{target > 0 && `目標払戻 ¥${fmt(target)} に届く買い方も、あわせて出します。`}
      </div>
      <select style={INP} value={must} onChange={e => setMust(e.target.value)} aria-label="絡めたい馬">
        <option value="">馬を選んでください</option>
        {active.map(h => <option key={h.num} value={h.num}>{h.num}番 {h.name}</option>)}
      </select>
      {horse && target > 0 && rows.length === 0 && (
        <div style={{ fontSize:12, color:"#dc2626", marginTop:10 }}>
          {budget > 0 ? `予算 ¥${fmt(budget)} で目標に届く買い目がありません。予算を増やすか、目標を下げてください。` : "候補がありません。"}
        </div>
      )}
      {horse && budget < 500 && (
        <div style={{ fontSize:12, color:"#94a3b8", marginTop:10 }}>松竹梅の提案は、予算を500円以上入れると出ます。</div>
      )}
      {horse && budget >= 500 && matsu.length === 0 && (
        <div style={{ fontSize:12, color:"#94a3b8", marginTop:10 }}>この馬では松竹梅を組めません。オッズが高すぎるか、予算が足りません。</div>
      )}
      {matsu.length > 0 && (
        <div style={{ marginTop:14, fontSize:12, fontWeight:700, color:"#475569" }}>
          松竹梅　予算 ¥{fmt(budget)} 以内で、払戻が 梅:竹:松 = 1:3:9
        </div>
      )}
      {matsu.map((m, i) => (
        <div key={"x"+i} style={{ marginTop:10, padding:10, border:"1px solid #fde68a", background:"#fffdf5", borderRadius:8 }}>
          <div style={{ fontWeight:700, fontSize:14, marginBottom:6 }}>{btName(m.btId)}　{horse.num}番を絡める</div>
          {m.tiers.map(([label, r, stake]) => (
            <div key={label} style={{ fontSize:12, color:"#475569", marginBottom:4, display:"flex", gap:8 }}>
              <span style={{ fontWeight:800, width:16 }}>{label}</span>
              <span style={{ flex:1 }}>
                {r.combo.map(h => h.num).join(BET_TYPES.find(b => b.id === m.btId).ordered ? "→" : "-")}　¥{fmt(stake)}　{r.odds}倍
              </span>
              <span style={{ fontWeight:700 }}>
                {`¥${fmt(Math.floor(r.odds * stake / 10) * 10)}`}
              </span>
            </div>
          ))}
          <div style={{ fontSize:12, color:"#475569", margin:"6px 0 8px" }}>
            いずれかが当たる目安 {m.prob >= 0.1 ? Math.round(m.prob*100) : (m.prob*100).toFixed(1)}%
          </div>
          <button style={{ ...btn(true,"#1e40af"), width:"100%", padding:"8px 0", borderRadius:8 }}
            onClick={() => adoptPattern(m.tiers.map(([label, r, stake], j) => ({ ...r.base, id:j, stake, aiLabel:`松竹梅 ${label}` })), m.btId)}>
            この松竹梅にする
          </button>
        </div>
      ))}
      {multis.length > 0 && (
        <div style={{ marginTop:14, fontSize:12, fontWeight:700, color:"#475569" }}>
          複数買い　どの組み合わせで当たっても払戻が目標に届きます
        </div>
      )}
      {multis.map((m, i) => (
        <div key={"m"+i} style={{ marginTop:10, padding:10, border:"1px solid #bfdbfe", background:"#f8fbff", borderRadius:8 }}>
          <div style={{ fontWeight:700, fontSize:14, marginBottom:4 }}>
            {btName(m.btId)} {m.pick.length}点　{horse.num}番を絡める
          </div>
          <div style={{ fontSize:12, color:"#475569", lineHeight:1.7, marginBottom:6 }}>
            {m.pick.map(r => `${r.combo.map(h => h.num).join(BET_TYPES.find(b => b.id === m.btId).ordered ? "→" : "-")} ¥${fmt(r.stake)}`).join("、")}
          </div>
          <div style={{ fontSize:12, color:"#475569", marginBottom:8 }}>
            合計 ¥{fmt(m.total)}　的中の目安 {m.prob >= 0.1 ? Math.round(m.prob*100) : (m.prob*100).toFixed(1)}%
          </div>
          <button style={{ ...btn(true,"#1e40af"), width:"100%", padding:"8px 0", borderRadius:8 }}
            onClick={() => adoptPattern(m.pick.map((r, j) => ({ ...r.base, id:j, stake:r.stake, aiLabel:"目標から提案" })), m.btId)}>
            この買い方にする
          </button>
        </div>
      ))}
      {rows.length > 0 && (
        <div style={{ marginTop:14, fontSize:12, fontWeight:700, color:"#475569" }}>1点買い</div>
      )}
      {rows.map((r, i) => (
        <div key={i} style={{ marginTop:10, padding:10, border:"1px solid #e2e8f0", borderRadius:8 }}>
          <div style={{ fontWeight:700, fontSize:14, marginBottom:4 }}>
            {btName(r.btId)}　{r.combo.map(h => h.num).join(BET_TYPES.find(b => b.id === r.btId).ordered ? "→" : "-")}
            <span style={{ fontWeight:400, fontSize:12, color:"#64748b" }}>　{r.combo.map(h => h.name).filter(Boolean).join(" / ")}</span>
          </div>
          <div style={{ fontSize:12, color:"#475569", marginBottom:8 }}>
            オッズ {r.odds}倍{r.base.oddsEst ? " 推定" : ""}　賭け金 ¥{fmt(r.stake)}　的中の目安 {r.prob >= 0.1 ? Math.round(r.prob*100) : (r.prob*100).toFixed(1)}%
          </div>
          <button style={{ ...btn(true,"#1e40af"), width:"100%", padding:"8px 0", borderRadius:8 }}
            onClick={() => adoptPattern([{ ...r.base, id:0, stake:r.stake, aiLabel:"目標から提案" }], r.btId)}>
            この買い目にする
          </button>
        </div>
      ))}
    </div>
  );
}

function PatternTab({ active, adoptPattern, patternBudget, setPatternBudget, patternTarget, setPatternTarget, stakeMode, setStakeMode }) {
  const [openId, setOpenId] = useState(null);   // 展開中のパターン（1つだけ）
  const budget = Number(patternBudget) || 0;
  const target = Number(patternTarget) || 0;
  const model  = makeOddsModel(active);   // 単勝オッズからの推定（全馬の単勝オッズが必要）
  const hasAnyMark = active.some(h => h.mark);
  let useAutoMark = false;

  // 印ごとの馬リスト（複数頭対応）
  let honmei_list, niban_list, sanban_list, yoban_list, chuui_list;
  if (hasAnyMark) {
    honmei_list = active.filter(h => h.mark==="◎");
    niban_list  = active.filter(h => h.mark==="○");
    sanban_list = active.filter(h => h.mark==="▲");
    yoban_list  = active.filter(h => h.mark==="△");
    chuui_list  = active.filter(h => h.mark==="×");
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
    honmei_list = sorted.slice(0,1); niban_list = sorted.slice(1,2);
    sanban_list = sorted.slice(2,3); yoban_list = sorted.slice(3,4); chuui_list = [];
  }

  const honmei = honmei_list[0];
  const niban  = niban_list[0];
  const sanban = sanban_list[0];
  const yoban  = yoban_list[0];
  // 全相手（◎以外の全印馬）/ ◎○以外の印馬
  const all_partners = [...niban_list,...sanban_list,...yoban_list,...chuui_list];


  const autoMarkMap = useAutoMark
    ? [honmei_list,niban_list,sanban_list,yoban_list].reduce((acc,list,i) => {
        list.forEach(h => { acc[h.num]=MARKS[i]; }); return acc;
      }, {})
    : {};

  const rawPatterns = [
    // ── 印ベース ──────────────────────────────────────────────
    honmei && {
      id:"tansho", name:"◎ 単勝", betTypeId:"tansho", betTypeName:"単勝",
      combos:[[honmei]], tag:"1点向き",
      desc:"本命1頭の単勝。基本の買い方です。",
    },
    honmei && {
      id:"fukusho", name:"◎ 複勝", betTypeId:"fukusho", betTypeName:"複勝",
      combos:[[honmei]], tag:"的中率重視",
      desc:"本命1頭の複勝。的中率は高く、配当は低めです。",
    },
    honmei && niban && {
      id:"umaren_12", name:"◎○ 馬連 1点", betTypeId:"umaren", betTypeName:"馬連",
      combos:[[honmei,niban]], tag:"1点向き",
      desc:"本命と対抗の馬連1点。点数を絞った高回収狙いです。",
    },
    honmei && niban && {
      id:"wide_12", name:"◎○ ワイド 1点", betTypeId:"wide", betTypeName:"ワイド",
      combos:[[honmei,niban]], tag:"1点でも成立",
      desc:"本命と対抗の2頭が3着以内に入れば的中です。",
    },
    honmei && all_partners.length >= 1 && {
      id:"umaren_flow", betTypeId:"umaren", betTypeName:"馬連",
      name:`◎軸 馬連流し ${all_partners.length}点`,
      combos:all_partners.map(p => [honmei,p]), tag:"相手が絞れないとき",
      desc:`◎から印をつけた${all_partners.length}頭への馬連流しです。`,
    },
    honmei && niban && sanban && {
      id:"sanrenpuku_box3", name:"◎○▲ 三連複 1点", betTypeId:"sanrenpuku", betTypeName:"三連複",
      combos:[[honmei,niban,sanban]], tag:"高リスク高回収",
      desc:"3頭に絞った三連複です。的中率は低く、高リスク高回収です。",
    },
    honmei && all_partners.length >= 2 && {
      id:"sanrenpuku_flow", betTypeId:"sanrenpuku", betTypeName:"三連複",
      name:`◎軸 三連複流し ${combinations(all_partners,2).length}点`,
      combos:combinations(all_partners,2).map(([a,b]) => [honmei,a,b]), tag:"相手が絞れないとき",
      desc:`◎を軸に、印をつけた${all_partners.length}頭で組む三連複流しです。`,
    },
  ].filter(Boolean);

  // budgetDesign を直接呼び出すことで SettingTab と同一ロジックを保証
  // → 予算超過なし・不足時は throw（ボタンが disabled なので通常は到達しない）
  function makeBets(pat) {
    const n = pat.combos.length;
    if (target > 0) {
      return pat.combos.map((combo, i) => {
        const base  = betBase(i, combo, pat.betTypeId, model);
        const est   = Number(base.resultOdds) || null;
        const stake = est ? roundUp100(target/est) : (budget > 0 ? Math.floor(budget/n/100)*100 : 100);
        return { ...base, stake, aiLabel:pat.name };
      });
    }
    if (budget > 0) {
      const result = budgetDesign(pat.combos, budget, pat.betTypeId, stakeMode, model);
      return result.bets.map(b => ({ ...b, aiLabel:pat.name }));
    }
    // 予算未設定: 表示用デフォルト100円
    return pat.combos.map((combo, i) => ({ ...betBase(i, combo, pat.betTypeId, model), stake:100, aiLabel:pat.name }));
  }

  return (
    <>
      <div style={{ fontSize:13, fontWeight:700, color:"#475569", margin:"2px 4px 10px" }}>
        買い目パターン <span style={{ fontWeight:400, color:"#94a3b8", fontSize:12 }}>印とオッズから自動作成。タップで詳細</span>
      </div>

      <div style={CARD}>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:12 }}>
          <div>
            <label htmlFor="pat-budget" style={{ fontSize:12, fontWeight:700, color:"#475569", display:"block", marginBottom:6 }}>予算</label>
            <input id="pat-budget" style={INP} type="number" step="500" placeholder="1000"
              value={patternBudget} onChange={e => setPatternBudget(e.target.value)} />
            <div style={{ display:"flex", gap:4, marginTop:6, flexWrap:"wrap" }}>
              {[1000,3000,5000,10000].map(v => (
                <button key={v} style={{ ...btn(Number(patternBudget)===v,"#1e40af"), padding:"4px 8px", fontSize:11 }}
                  onClick={() => setPatternBudget(String(v))} aria-pressed={Number(patternBudget)===v}>
                  {v>=10000?`${v/10000}万`:fmt(v)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="pat-target" style={{ fontSize:12, fontWeight:700, color:"#475569", display:"block", marginBottom:6 }}>目標払戻額</label>
            <input id="pat-target" style={INP} type="number" step="1000" placeholder="未設定"
              value={patternTarget} onChange={e => setPatternTarget(e.target.value)} />
            <div style={{ display:"flex", gap:4, marginTop:6, flexWrap:"wrap" }}>
              {[10000,30000,50000,100000].map(v => (
                <button key={v} style={{ ...btn(Number(patternTarget)===v,"#dc2626"), padding:"4px 8px", fontSize:11 }}
                  onClick={() => setPatternTarget(String(v))} aria-pressed={Number(patternTarget)===v}>
                  {v>=10000?`${v/10000}万`:fmt(v)}
                </button>
              ))}
            </div>
          </div>
        </div>
        {target > 0 && (
          <div style={{ padding:"8px 12px", background:"#fef2f2", borderRadius:8, fontSize:12, color:"#991b1b", marginBottom:12 }}>
            目標払戻 ¥{fmt(patternTarget)} から逆算します。単勝・複勝は入力オッズ、他は推定オッズを使うので、実際とずれます。
          </div>
        )}
        {/* 賭け金配分方法（目標払戻未設定時のみ有効） */}
        {!target && <StakeModeToggle stakeMode={stakeMode} setStakeMode={setStakeMode} />}
      </div>

      <MixPlanner active={active} model={model} honmei={honmei} partners={all_partners} budget={budget > 0 ? budget : 1000} adoptPattern={adoptPattern} />

      {(target > 0 || budget > 0) && <TargetFinder active={active} model={model} budget={budget} target={target} adoptPattern={adoptPattern} />}

      {useAutoMark && (
        <div style={{ background:"#f1f5f9", border:"1px solid #e2e8f0", borderRadius:10, padding:"10px 14px", marginBottom:12, fontSize:12, color:"#475569" }}>
          印がないため、オッズ順の上位{[honmei,niban,sanban,yoban].filter(Boolean).length}頭でパターンを作っています。
        </div>
      )}

      {(() => {
        const visible = rawPatterns.filter(pat => !budget || pat.combos.length * 100 <= budget);
        if (budget > 0 && visible.length === 0) return (
          <div style={{ ...CARD, textAlign:"center", padding:32, color:"#94a3b8" }}>
            <div style={{ fontSize:28, marginBottom:8 }}>💰</div>
            <div>予算 ¥{fmt(budget)} に収まるパターンがありません。</div>
            <div style={{ fontSize:12, marginTop:8 }}>予算を増やすか、印の頭数を減らしてください。</div>
          </div>
        );
        return visible.map(pat => {
        const n        = pat.combos.length;
        // budgetDesign と同じ計算で表示値を出す（超過なし保証）
        const perStake = budget > 0 ? Math.floor(budget/n/100)*100 : 100;
        const total    = perStake * n;

        // 損益分岐: n点を均等購入したとき、1点の的中で元を取るのに必要な最低オッズ
        const breakEven = n;
        const comboStakes = target > 0 ? pat.combos.map(combo => {
          const est = comboOdds(combo, pat.betTypeId, model);
          return est ? roundUp100(target/est) : null;
        }) : null;
        // 推定オッズの範囲表示（単勝・複勝は実オッズなので対象外）
        const ests = model ? pat.combos.map(c => betBase(0, c, pat.betTypeId, model).oddsEst).filter(Boolean) : [];
        const estRange = ests.length
          ? `${Math.min(...ests.map(e => e.mid))}〜${Math.max(...ests.map(e => e.mid))}倍。幅を含めると ${Math.min(...ests.map(e => e.low))}〜${Math.max(...ests.map(e => e.high))}倍`
          : null;
        // 全点のオッズが分かる（単勝）ときだけ目標払戻から逆算できる
        const canBackCalc   = !!comboStakes && comboStakes.every(Boolean);
        const totalRequired = canBackCalc ? comboStakes.reduce((s,v) => s+v, 0) : null;

        const isOpen = openId === pat.id;
        return (
          <div key={pat.id} style={{ ...CARD, padding:0, overflow:"hidden", marginBottom:8 }}>
            <button onClick={() => setOpenId(isOpen ? null : pat.id)} aria-expanded={isOpen}
              style={{ width:"100%", display:"flex", alignItems:"center", gap:8, padding:"13px 14px", background:"transparent",
                border:"none", cursor:"pointer", textAlign:"left" }}>
              <span style={{ flex:1, fontWeight:700, fontSize:14, color:"#1e293b" }}>{pat.name.replace(/\s*\(?\d+点\)?$/, "")}</span>
              <span style={{ fontSize:12, color:"#64748b", whiteSpace:"nowrap" }}>
                {n}点 ・ {canBackCalc ? `必要 ¥${fmt(totalRequired)}` : `¥${fmt(total)}`}
              </span>
              <span style={{ color:"#94a3b8", fontSize:11 }}>{isOpen ? "▲" : "▼"}</span>
            </button>
            {isOpen && (
            <div style={{ padding:"0 14px 14px" }}>
            <div style={{ fontSize:11, color:"#94a3b8", marginBottom:8 }}>{pat.betTypeName} ／ {pat.tag}</div>



            <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:10 }}>
              {[...new Set(pat.combos.flat().map(h => h.num))].map(num => {
                const h  = active.find(x => x.num===num);
                if (!h) return null;
                const dm = h.mark || autoMarkMap[h.num] || null;
                return (
                  <span key={num} style={{
                    padding:"4px 8px", borderRadius:6, fontSize:13, fontWeight:700,
                    display:"flex", gap:4, alignItems:"center",
                    background:dm ? MARK_BG[dm] : "#f1f5f9",
                    border:`1px solid ${dm ? MARK_COLOR[dm] : "#e2e8f0"}`,
                  }}>
                    {dm && <span style={{ color:MARK_COLOR[dm], opacity:h.mark ? 1 : 0.5 }}>{dm}</span>}
                    <span>{h.num}番</span>
                    {h.name && <span style={{ fontWeight:400, color:"#475569" }}>{h.name}</span>}
                    {h.odds && <span style={{ fontSize:11, color:"#94a3b8" }}>{h.odds}倍</span>}
                  </span>
                );
              })}
            </div>

            {canBackCalc ? (
              <>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:6, marginBottom:6 }}>
                  {[["点数",`${n}点`,"#f8fafc","#94a3b8","#1e293b"],
                    ["必要投資",`¥${fmt(totalRequired)}`,"#fef2f2","#991b1b","#dc2626"],
                    ["目標払戻",`¥${fmt(target)}`,"#eff6ff","#2563eb","#1e40af"]
                  ].map(([l,v,bg,lc,vc]) => (
                    <div key={l} style={{ background:bg, borderRadius:8, padding:"8px 10px" }}>
                      <div style={{ fontSize:11, color:lc }}>{l}</div>
                      <div style={{ fontSize:15, fontWeight:800, color:vc }}>{v}</div>
                    </div>
                  ))}
                </div>
                {totalRequired > budget && budget > 0 && (
                  <div role="alert" style={{ padding:"6px 10px", background:"#fef2f2", borderRadius:6, fontSize:12, color:"#dc2626", fontWeight:700, marginBottom:6 }}>
                    予算 ¥{fmt(budget)} を超えています
                  </div>
                )}
              </>
            ) : (
              <>
                {target > 0 && (
                  <div style={{ marginBottom:6, padding:"5px 10px", background:"#f8fafc", borderRadius:6, fontSize:11, color:"#475569" }}>
                    逆算には全馬の単勝オッズが必要です。馬入力タブで入れてください。
                  </div>
                )}
                <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:6, marginBottom:6 }}>
                  {[["点数",`${n}点`,"#f8fafc","#94a3b8","#1e293b"],
                    ["1点",`¥${fmt(perStake)}`,"#f8fafc","#94a3b8","#1e293b"],
                    ["合計",`¥${fmt(total)}`,"#f8fafc","#94a3b8","#1e293b"],
                  ].map(([l,v]) => (
                    <div key={l} style={{ background:"#f8fafc", borderRadius:8, padding:"8px 10px" }}>
                      <div style={{ fontSize:11, color:"#94a3b8" }}>{l}</div>
                      <div style={{ fontSize:14, fontWeight:800 }}>{v}</div>
                    </div>
                  ))}
                  {budget > 0 && (
                    <div style={{ background:"#f8fafc", borderRadius:8, padding:"8px 10px" }}>
                      <div style={{ fontSize:10, color:"#475569", marginBottom:1 }}>損益分岐</div>
                      <div style={{ fontSize:13, fontWeight:800, color:"#334155" }}>{breakEven}倍〜</div>
                    </div>
                  )}
                </div>
                {budget > 0 && n > 1 && (
                  <div style={{ marginBottom:6, padding:"5px 10px", background:"#f8fafc", borderRadius:6, fontSize:11, color:"#475569" }}>
                    均等買いで元を取るには、1点が{breakEven}倍以上で当たる必要があります。
                  </div>
                )}
              </>
            )}

            {estRange && (
              <div style={{ marginBottom:8, padding:"5px 10px", background:"#f8fafc", borderRadius:6, fontSize:11, color:"#475569" }}>
                単勝から推定したオッズ: {estRange}
              </div>
            )}
            <div style={{ fontSize:12, color:"#64748b", marginBottom:10 }}>💬 {pat.desc}</div>
            <button style={{ ...btn(true,"#1e40af"), width:"100%", padding:"10px 0", borderRadius:8 }}
              onClick={() => adoptPattern(makeBets(pat), pat.betTypeId)} aria-label={`${pat.name}を採用する`}>
              この買い目で決定する
            </button>
            </div>
            )}
          </div>
        );
        });
      })()}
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
  const [horses,        setHorses]        = useState(() => Array.isArray(SAVED?.horses) && SAVED.horses.length === 18 ? SAVED.horses : makeHorses());
  const [betType,       setBetType]       = useState(SAVED?.betType ?? "umaren");
  const [partnerMarks,  setPartnerMarks]  = useState(() => new Set((SAVED?.partnerMarks ?? DEFAULT_PARTNER_MARKS).filter(m => m !== "◎")));
  const [bets,          setBets]          = useState(SAVED?.bets ?? null);
  const [designResult,  setDesignResult]  = useState(SAVED?.designResult ?? null);
  const [settingsDirty, setSettingsDirty] = useState(SAVED?.settingsDirty ?? false);
  const [screen,        setScreen]        = useState(SAVED?.screen ?? "input");
  const [patternBudget, setPatternBudget] = useState(SAVED?.patternBudget ?? "1000");
  const [patternTarget, setPatternTarget] = useState(SAVED?.patternTarget ?? "");
  const [stakeMode,     setStakeMode]     = useState(SAVED?.stakeMode ?? "uniform");      // 共有: 設定/パターン両タブで使用

  // 変更のたびに端末へ自動保存（Setは配列に変換）
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        raceName, count, horses, betType, bets, designResult, settingsDirty,
        screen, patternBudget, patternTarget, stakeMode, oddsTime,
        partnerMarks:[...partnerMarks],
      }));
    } catch { /* 容量超過・プライベートモード等は無視 */ }
  }, [raceName, count, horses, betType, bets, designResult, settingsDirty, screen,
      patternBudget, patternTarget, stakeMode, oddsTime, partnerMarks]);

  const resetAll = useCallback(() => {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* noop */ }
    setRaceName(""); setOddsTime(null); setCount(8); setHorses(makeHorses()); setBetType("umaren");
    setPartnerMarks(new Set(DEFAULT_PARTNER_MARKS)); setBets(null); setDesignResult(null);
    setSettingsDirty(false); setPatternBudget("3000");
    setPatternTarget(""); setStakeMode("uniform");
  }, []);

  const active   = useMemo(() => horses.slice(0, count).filter(h => !h.scratched), [horses, count]);   // 取消馬を除く出走馬
  const bt       = useMemo(() => BET_TYPES.find(b => b.id===betType), [betType]);
  const isLegs1  = bt.legs === 1;
  const totalStake = useMemo(() => bets ? bets.reduce((s,b) => s+(Number(b.stake)||0), 0) : 0, [bets]);
  const axisNums   = useMemo(() => new Set(
    isLegs1 ? [] : active.filter(h => h.mark==="◎").map(h => h.num)
  ), [isLegs1, active]);
  const previewCount = useMemo(() => {
    try { return generateCombos(betType, active, partnerMarks).length; }
    catch(_e) { return null; }
  }, [betType, active, partnerMarks]);

  const markDirty = useCallback(() => { setSettingsDirty(true); setDesignResult(null); }, []);

  const changeBetType = useCallback(v => { setBetType(v); markDirty(); }, [markDirty]);

  const togglePartner = useCallback(m => {
    setPartnerMarks(prev => { const s=new Set(prev); s.has(m)?s.delete(m):s.add(m); return s; });
    markDirty();
  }, [markDirty]);

  const setHorseField = useCallback((i, field, val) => {
    setHorses(prev => { const n=[...prev]; n[i]={...n[i],[field]:val}; return n; });
    setSettingsDirty(true);
  }, []);

  const toggleMark = useCallback((i, mark) => {
    setHorses(prev => prev.map((h, j) => {
      if (j===i) return { ...h, mark: h.mark===mark ? "" : mark };
      if (mark==="◎" && h.mark==="◎") return { ...h, mark:"" };
      if (mark==="○" && h.mark==="○") return { ...h, mark:"" };
      return h;
    }));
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
        next[i] = { ...next[i], name:h.name, odds:h.odds, fukuLow:h.fukuLow, fukuHigh:h.fukuHigh,
                    scratched:h.scratched, mark:keep ? old.mark : "" };
      });
      return next;
    });
    setCount(Math.min(18, Math.max(parsed.maxNum, 6)));
    setOddsTime(Date.now());
    setSettingsDirty(true);
  }, []);
  const changeCount = useCallback(v => { setCount(v); setSettingsDirty(true); }, []);
  const replaceBets = useCallback((newBets, meta) => { setBets(newBets); setDesignResult(meta); }, []);

  const setBetField    = useCallback((id, field, val) => setBets(prev => prev.map(b => b.id===id ? {...b,[field]:val} : b)), []);
  const clampBetStake  = useCallback(id => setBets(prev => prev.map(b => b.id===id ? {...b,stake:clampStake(b.stake)} : b)), []);
  const applyAllStakes = useCallback(val => setBets(prev => prev.map(b => ({...b,stake:clampStake(val)}))), []);

  const onBetsReady = useCallback((newBets, meta) => {
    setBets(newBets); setDesignResult(meta);
    setSettingsDirty(false); setScreen("bets");
  }, []);
  const adoptPattern = useCallback((newBets, btId) => {
    if (btId) setBetType(btId);
    setBets(newBets); setDesignResult(null);
    setSettingsDirty(false); setScreen("bets");
  }, []);

  const TABS = [
    { id:"input",   label:"📋 馬入力" },
    { id:"setting", label:"⚙️ 設定" },
    { id:"bets",    label:`🎯 買い目${bets ? ` ${bets.length}` : ""}` },
    { id:"ai",      label:"📊 パターン" },
  ];

  return (
    <div style={{ fontFamily:"system-ui,sans-serif", maxWidth:680, margin:"0 auto", padding:12, background:"#f1f5f9", minHeight:"100vh" }}>
      <header>
        <div style={{ background:"linear-gradient(135deg,#1e3a8a,#2563eb)", color:"#fff", borderRadius:14, padding:"16px 20px", marginBottom:12, display:"flex", alignItems:"center", gap:12 }}>
          <span style={{ fontSize:28 }} aria-hidden="true">🏇</span>
          <div>
            <div style={{ fontWeight:800, fontSize:18 }}>買い目検討アプリ</div>
            <div style={{ fontSize:12, opacity:0.75 }}>{raceName||"レース名未入力"}</div>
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
              onClick={() => setScreen("setting")}>買い目設定へ →</button>
          </>
        )}
        {screen==="setting" && (
          <SettingTab
            betType={betType} partnerMarks={partnerMarks} isLegs1={isLegs1}
            previewCount={previewCount} changeBetType={changeBetType}
            togglePartner={togglePartner} active={active} onBetsReady={onBetsReady}
            count={active.length}
          />
        )}
        {screen==="bets" && (
          <BetsTab
            bets={bets} settingsDirty={settingsDirty} designResult={designResult}
            bt={bt} axisNums={axisNums} totalStake={totalStake}
            setScreen={setScreen} setBetField={setBetField}
            clampBetStake={clampBetStake} applyAllStakes={applyAllStakes}
            onReplaceBets={replaceBets} defaultBudget={designResult?.budget ?? Number(patternBudget) ?? 0}
            defaultTarget={Number(patternTarget) || 0}
          />
        )}
        {screen==="ai" && (
          <PatternTab active={active} adoptPattern={adoptPattern}
            patternBudget={patternBudget} setPatternBudget={setPatternBudget}
            patternTarget={patternTarget} setPatternTarget={setPatternTarget}
            stakeMode={stakeMode} setStakeMode={setStakeMode}
          />
        )}
      </main>
    </div>
  );
}
