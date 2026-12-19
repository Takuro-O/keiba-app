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
    note:`⚠️ ${count}頭立てでは複勝は原則発売されません（JRA規定）。` };
  if (count <= 7) return { label:"2着以内", level:"warn",
    note:`ℹ️ ${count}頭立てでは複勝の払戻対象は2着以内です（JRA規定）。` };
  return { label:"3着以内", level:"ok", note:null };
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
const FORMS = [
  { id:"box",       name:"ボックス",         desc:"選んだ印の馬を全通り組み合わせ" },
  { id:"nagashi1",  name:"1頭軸流し",        desc:"◎を軸に ○▲△× へ流す" },
  { id:"nagashi2",  name:"2頭軸流し",        desc:"◎○を軸に ▲△× へ流す ▶ 三連系のみ" },
  { id:"formation", name:"フォーメーション", desc:"着順（グループ）別に候補印を指定 ▶ 三連系のみ" },
];
const DEFAULT_PARTNER_MARKS = {
  box:       new Set(["◎","○","▲","△","×"]),
  nagashi1:  new Set(["○","▲","△","×"]),
  nagashi2:  new Set(["▲","△","×"]),
  formation: new Set([]),
};
const DEFAULT_FORMATION_POS = [
  new Set(["◎"]),
  new Set(["◎","○","▲"]),
  new Set(["◎","○","▲","△"]),
];

// 生成時にオッズが分かるのは単勝のみ（馬ごとの入力オッズ）。他券種は買い目ごとに手入力する。
function estimateComboOdds(combo, btId) {
  if (btId === "tansho")  return Number(combo[0]?.odds) || null;
  if (btId === "fukusho") return Number(combo[0]?.fukuLow) || null;   // 複勝は幅の下限（保守的）
  return null;
}
// 買い目1点の基本情報（単勝=単勝オッズ／複勝=複勝の下限／他=単勝オッズからの推定[幅つき]）
function betBase(id, combo, btId, model) {
  const actual = estimateComboOdds(combo, btId);
  if (actual) return { id, combo, resultOdds:String(actual), oddsEst:null };
  const est = model ? model(combo, btId) : null;
  return { id, combo, resultOdds: est ? String(est.mid) : "", oddsEst: est };
}
const comboOdds = (combo, btId, model) => Number(betBase(0, combo, btId, model).resultOdds) || null;

const TAG_COLOR = {
  シンプル:"#0ea5e9", 堅い:"#10b981", "1点":"#8b5cf6",
  的中広め:"#f59e0b", 流し:"#6366f1", 絞り:"#dc2626",
  広め:"#64748b", "2頭軸":"#0891b2", 全馬:"#0f766e",
};
const makeHorses = () =>
  Array.from({ length:18 }, (_, i) => ({ num:i+1, name:"", odds:"", mark:"" }));

/* ================================================================
   STATIC STYLES
================================================================ */
const INP  = { border:"1px solid #e2e8f0", borderRadius:6, padding:"6px 8px", fontSize:14, width:"100%", boxSizing:"border-box", background:"#fff" };
const CARD = { background:"#fff", borderRadius:12, padding:16, marginBottom:12, boxShadow:"0 1px 4px rgba(0,0,0,.08)" };
const OVERLAY = { position:"fixed", inset:0, background:"rgba(0,0,0,.5)", zIndex:1000, display:"flex", alignItems:"center", justifyContent:"center", padding:20 };
const MSG_COLORS = {
  success:{ bg:"#f0fdf4", color:"#065f46", border:"#86efac" },
  warn:   { bg:"#fefce8", color:"#713f12", border:"#fde68a" },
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
function generateCombos(betTypeId, form, active, partnerMarks, opts = {}) {
  const { umatanBidirectional = false, formationPos = DEFAULT_FORMATION_POS } = opts;
  const bt = BET_TYPES.find(b => b.id === betTypeId);

  // ── BOX ──────────────────────────────────────────────────────
  if (form === "box") {
    const sel = active.filter(h => partnerMarks.has(h.mark));
    if (sel.length < bt.legs)
      throw new Error(`${bt.name}には${bt.legs}頭以上が必要です（現在${sel.length}頭）`);
    return bt.ordered ? permutations(sel, bt.legs) : combinations(sel, bt.legs);
  }

  // ── 1頭軸流し ────────────────────────────────────────────────
  if (form === "nagashi1") {
    const axis     = active.find(h => h.mark === "◎");
    const partners = active.filter(h => ["○","▲","△","×"].includes(h.mark) && partnerMarks.has(h.mark));
    if (!axis) throw new Error("◎の馬を入力してください");
    if (bt.legs === 1) return [[axis]];
    if (!partners.length) throw new Error("相手の馬（○▲△×）を設定してください");
    if (bt.legs === 2) {
      // 馬単: 両方向ONのときのみ「相手→◎」も生成
      return (bt.ordered && umatanBidirectional)
        ? partners.flatMap(p => [[axis, p], [p, axis]])
        : partners.map(p => [axis, p]);
    }
    if (bt.legs === 3) {
      if (partners.length < 2) throw new Error("三連には相手が2頭以上必要です");
      return bt.ordered
        ? permutations(partners, 2).map(([p1, p2]) => [axis, p1, p2])
        : combinations(partners, 2).map(([p1, p2]) => [axis, p1, p2]);
    }
  }

  // ── 2頭軸流し ────────────────────────────────────────────────
  if (form === "nagashi2") {
    const ax1      = active.find(h => h.mark === "◎");
    const ax2      = active.find(h => h.mark === "○");
    const partners = active.filter(h => ["▲","△","×"].includes(h.mark) && partnerMarks.has(h.mark));
    if (!ax1) throw new Error("◎の馬を入力してください");
    if (!ax2) throw new Error("○の馬を入力してください");
    if (bt.legs === 1) return [[ax1], [ax2]];
    if (bt.legs === 2) {
      return (bt.ordered && umatanBidirectional)
        ? [[ax1, ax2], [ax2, ax1]]
        : [[ax1, ax2]];
    }
    if (bt.legs === 3) {
      if (!partners.length) throw new Error("相手（▲△×）を設定してください");
      return bt.ordered
        ? [[ax1, ax2], [ax2, ax1]].flatMap(([a1, a2]) => partners.map(p => [a1, a2, p]))
        : partners.map(p => [ax1, ax2, p]);
    }
  }

  // ── フォーメーション（三連系のみ）────────────────────────────
  if (form === "formation") {
    if (bt.legs !== 3) throw new Error("フォーメーションは三連複・三連単のみ使用できます");
    const pos = formationPos.map(markSet => active.filter(h => markSet.has(h.mark)));
    if (!pos[0].length) throw new Error("グループAに馬がいません（印を設定してください）");
    if (!pos[1].length) throw new Error("グループBに馬がいません（印を設定してください）");
    if (!pos[2].length) throw new Error("グループCに馬がいません（印を設定してください）");
    if (bt.ordered) {
      const result = [];
      pos[0].forEach(h1 => pos[1].forEach(h2 => {
        if (h2.num === h1.num) return;
        pos[2].forEach(h3 => {
          if (h3.num === h1.num || h3.num === h2.num) return;
          result.push([h1, h2, h3]);
        });
      }));
      if (!result.length) throw new Error("有効な組み合わせがありません。各グループに異なる馬を設定してください");
      return result;
    } else {
      const result = [], seen = new Set();
      pos[0].forEach(h1 => pos[1].forEach(h2 => {
        if (h2.num === h1.num) return;
        pos[2].forEach(h3 => {
          if (h3.num === h1.num || h3.num === h2.num) return;
          const key = [h1.num, h2.num, h3.num].sort().join("-");
          if (seen.has(key)) return;
          seen.add(key);
          result.push([h1, h2, h3].sort((a, b) => a.num - b.num));
        });
      }));
      if (!result.length) throw new Error("有効な組み合わせがありません。各グループに異なる馬を設定してください");
      return result;
    }
  }

  return [];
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
    throw new Error(`予算が不足しています。${count}点を買うには最低 ¥${minRequired.toLocaleString()} 必要です（現在 ¥${budget.toLocaleString()}）`);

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
    if (budget < n * 100) throw new Error(`予算が不足しています。${n}点には最低 ¥${(n*100).toLocaleString()} 必要です`);
  }
  if (mode === "uniform") {
    const per = Math.floor(budget / n / 100) * 100;
    return bets.map(b => ({ ...b, stake:per }));
  }
  const oddsArr = bets.map(b => Number(b.resultOdds));
  const missing = oddsArr.filter(o => !(o > 0)).length;
  if (missing) throw new Error(`オッズ未入力の買い目が${missing}点あります。全点のオッズを入力してください`);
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
      <div style={{ fontSize:12, fontWeight:700, color:"#475569", marginBottom:8 }}>⚖️ 賭け金配分方法</div>
      <div style={{ display:"flex", gap:8 }}>
        <button
          style={{ ...btn(stakeMode==="uniform","#2563eb"), flex:1 }}
          onClick={() => setStakeMode("uniform")}
          aria-pressed={stakeMode==="uniform"}>
          均等配分
        </button>
        <button
          style={{ ...btn(stakeMode==="inverse","#7c3aed"), flex:1 }}
          onClick={() => setStakeMode("inverse")}
          aria-pressed={stakeMode==="inverse"}>
          オッズ逆比例
        </button>
      </div>
      <div style={{ marginTop:8, fontSize:11, color:"#94a3b8", lineHeight:1.5 }}>
        {stakeMode==="inverse"
          ? "低オッズに多く、高オッズに少なく配分し、的中時の払戻を揃えます。単勝以外のオッズは、全馬の単勝オッズからの推定値を使います（推定できないときは均等配分）。"
          : "全買い目に同じ金額を配分。最もシンプルな方法。"}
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
    const sep   = bt.ordered ? "→" : "－";
    const lines = bets.map((b, i) => {
      const nums = b.combo.map(h => `${h.num}番${h.name ? " " + h.name : ""}`).join(sep);
      return `${i + 1}. 【${bt.name}】 ${nums}  ¥${Number(b.stake).toLocaleString()}`;
    });
    const total = bets.reduce((s, b) => s + Number(b.stake), 0);
    const text  = lines.join("\n") + `\n\n合計: ${bets.length}点  ¥${total.toLocaleString()}`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true); setTimeout(() => setCopied(false), 2500);
    });
  }
  return (
    <button
      style={{ ...btn(copied, copied ? "#10b981" : "#475569"), width:"100%", padding:"12px 0", borderRadius:10, marginBottom:8 }}
      onClick={handleCopy} aria-live="polite">
      {copied ? "✅ コピーしました！" : "📋 買い目をクリップボードにコピー"}
    </button>
  );
}

/* ================================================================
   HorseInputTab
================================================================ */
function fmtTime(ts) {
  const d = new Date(ts), z = n => String(n).padStart(2, "0");
  const ago = Math.max(0, Math.round((Date.now() - ts) / 60000));
  return `${d.getMonth()+1}/${d.getDate()} ${z(d.getHours())}:${z(d.getMinutes())}（${ago < 1 ? "たった今" : ago < 60 ? `${ago}分前` : `${Math.floor(ago/60)}時間以上前`}）`;
}
function HorseInputTab({ horses, count, raceName, setRaceName, setCount, setHorseField, toggleMark, onReset, onImport, oddsTime }) {
  const [confirm,  setConfirm]  = useState(false);
  const [pasteTxt, setPasteTxt] = useState("");
  const [impMsg,   setImpMsg]   = useState(null);
  const rows    = horses.slice(0, count);
  const runners = rows.filter(h => !h.scratched).length;

  function handleImport() {
    try {
      const parsed = parseShutuba(pasteTxt);
      onImport(parsed);
      setPasteTxt("");
      setImpMsg({ type: parsed.withOdds ? "success" : "warn",
        text:`✅ ${parsed.horses.length}頭を取り込みました（出走${parsed.runners}頭${parsed.scratched ? `・取消${parsed.scratched}頭` : ""}、オッズ${parsed.withOdds}頭分）` +
             (parsed.withOdds ? "" : "　※オッズが読み取れませんでした") });
    } catch(e) { setImpMsg({ type:"error", text:`❌ ${e.message}` }); }
  }

  return (
    <>
      {confirm && <ConfirmDialog message="入力した馬・買い目・設定をすべて消去します。よろしいですか？"
        onConfirm={() => { setConfirm(false); onReset(); }} onCancel={() => setConfirm(false)} />}

      <div style={{ ...CARD, border:"2px solid #6366f1" }}>
        <div style={{ fontSize:13, fontWeight:700, color:"#4338ca", marginBottom:6 }}>📥 出馬表を貼り付けて取り込み</div>
        <div style={{ fontSize:12, color:"#94a3b8", marginBottom:8, lineHeight:1.6 }}>
          ネットケイバの出馬表（馬番・馬名・単勝・複勝オッズの表）をコピーして貼り付けてください。
          馬名・単勝オッズ・複勝オッズ・取消馬が自動入力されます（印は同じ馬なら引き継ぎ）。
        </div>
        <textarea aria-label="出馬表の貼り付け" value={pasteTxt} rows={4}
          onChange={e => { setPasteTxt(e.target.value); setImpMsg(null); }}
          placeholder="ここに貼り付け…"
          style={{ ...INP, resize:"vertical", fontFamily:"inherit" }} />
        <button style={{ ...btn(true,"#6366f1"), width:"100%", padding:"10px 0", marginTop:8, opacity:pasteTxt.trim() ? 1 : 0.5 }}
          onClick={handleImport} disabled={!pasteTxt.trim()}>取り込む</button>
        <Msg msg={impMsg} />
        <div style={{ marginTop:8, fontSize:11, color:"#94a3b8" }}>
          {oddsTime ? <>🕒 オッズ取り込み時刻: <strong>{fmtTime(oddsTime)}</strong>　</> : null}
          ⚠️ オッズは発走直前まで変動します。買う前に最新のものを取り込み直してください。
        </div>
      </div>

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
          <div style={{ marginTop:8, fontSize:12, color:"#92400e" }}>ℹ️ 取消を除く出走頭数は {runners}頭（券種・複勝の規定はこの頭数で判定します）</div>
        )}
      </div>

      <div style={CARD}>
        <div style={{ display:"grid", gridTemplateColumns:"30px 1fr 68px auto", gap:6, marginBottom:8, fontSize:11, color:"#94a3b8" }}>
          <div style={{ textAlign:"center" }}>番</div><div>馬名</div>
          <div style={{ textAlign:"center" }}>オッズ</div>
          <div style={{ textAlign:"center", fontSize:10 }}>◎○▲△×</div>
        </div>
        {rows.map((h, i) => (
          <div key={h.num} style={{ display:"grid", gridTemplateColumns:"30px 1fr 68px auto", gap:6, marginBottom:7, alignItems:"center", opacity:h.scratched ? 0.45 : 1 }}>
            <div style={{ textAlign:"center", fontWeight:800, fontSize:13, color:"#fff", background:"#334155", borderRadius:6, padding:"5px 0" }}>{h.num}</div>
            <div>
              <input aria-label={`${h.num}番 馬名`} disabled={h.scratched}
                style={{ ...INP, background:h.name ? "#fff" : "#f8fafc", textDecoration:h.scratched ? "line-through" : "none" }}
                placeholder="馬名" value={h.name} onChange={e => setHorseField(i, "name", e.target.value)} />
              {h.fukuLow && !h.scratched && <div style={{ fontSize:10, color:"#94a3b8", marginTop:2 }}>複勝 {h.fukuLow}〜{h.fukuHigh}倍</div>}
            </div>
            {h.scratched
              ? <div style={{ textAlign:"center", fontSize:12, fontWeight:700, color:"#dc2626" }}>取消</div>
              : <input aria-label={`${h.num}番 オッズ`} style={INP} type="number" inputMode="decimal" step="0.1" min="1"
                  placeholder="倍" value={h.odds} onChange={e => setHorseField(i, "odds", e.target.value)} />}
            <div style={{ display:"flex", gap:2 }} role="group" aria-label={`${h.num}番の印`}>
              {MARKS.map(m => (
                <button key={m} disabled={h.scratched} style={{ ...markBtnStyle(m, h.mark===m), minWidth:30, padding:"5px 6px", fontSize:13 }}
                  onClick={() => toggleMark(i, m)} aria-pressed={h.mark===m} aria-label={`${h.num}番に${m}`}>{m}</button>
              ))}
            </div>
          </div>
        ))}
        <div style={{ marginTop:8, fontSize:11, color:"#94a3b8" }}>
          ◎○は1頭のみ / ▲△×は複数頭につけられます。入力内容はこの端末に自動保存されます。
        </div>
      </div>

      <button style={{ ...btn(false), width:"100%", padding:"10px 0", marginBottom:12, color:"#dc2626" }}
        onClick={() => setConfirm(true)}>🗑 すべて消去してリセット</button>
    </>
  );
}

/* ================================================================
   SettingTab
================================================================ */
function SettingTab({ betType, form, partnerMarks, defStake, setDefStake,
                      isLegs1, availablePartnerMarks, previewCount,
                      changeBetType, changeForm, togglePartner, active, onBetsReady,
                      designMode, setDesignMode, designBudget, setDesignBudget,
                      stakeMode, setStakeMode,
                      umatanBidirectional, setUmatanBidirectional,
                      formationPos, toggleFormationMark, count }) {
  const [error,   setError]   = useState(null);
  const [confirm, setConfirm] = useState(null);
  const bt = BET_TYPES.find(b => b.id === betType);
  const showBidirectional = bt?.ordered && bt?.legs === 2 && (form==="nagashi1" || form==="nagashi2");
  const fukushoRule = betType === "fukusho" ? getFukushoRule(count) : null;
  const posLabels = bt?.ordered
    ? ["1着候補（グループA）","2着候補（グループB）","3着候補（グループC）"]
    : ["絞り込み（グループA）","ヒモ（グループB）","ヒモ（グループC）"];

  function showConfirm(msg) { return new Promise(resolve => setConfirm({ message:msg, resolve })); }
  function closeConfirm(v)  { if (confirm) { confirm.resolve(v); setConfirm(null); } }

  async function generate() {
    setError(null);
    try {
      const combos = generateCombos(betType, form, active, partnerMarks, { umatanBidirectional, formationPos });
      if (!combos.length) { setError("買い目が生成できませんでした"); return; }
      if (combos.length > 120) { const ok = await showConfirm(`${combos.length}通り生成されます。続けますか？`); if (!ok) return; }
      const model = makeOddsModel(active);
      onBetsReady(combos.map((combo, i) => ({ ...betBase(i, combo, betType, model), stake:defStake })), null);
    } catch(e) { setError(e.message); }
  }

  async function generateDesign() {
    const budget = Number(designBudget);
    if (!budget || budget <= 0) { setError("予算を入力してください"); return; }
    setError(null);
    try {
      const combos = generateCombos(betType, form, active, partnerMarks, { umatanBidirectional, formationPos });
      if (!combos.length) { setError("買い目が生成できませんでした"); return; }
      if (combos.length > 120) { const ok = await showConfirm(`${combos.length}通り生成されます。続けますか？`); if (!ok) return; }
      const result = budgetDesign(combos, budget, betType, stakeMode, makeOddsModel(active));
      onBetsReady(result.bets, { budget, ...result });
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
                  title={disabled ? `${minH}頭以上のレースが必要です（JRA規定）` : undefined}
                  disabled={disabled}>
                  {b.name}
                </button>
                {disabled && (
                  <div style={{ position:"absolute", top:-6, right:-6, background:"#ef4444", color:"#fff", borderRadius:10, fontSize:9, padding:"1px 4px", fontWeight:700 }}>{minH}頭〜</div>
                )}
              </div>
            );
          })}
        </div>
        {count < 4 && (
          <div style={{ marginTop:8, fontSize:11, color:"#94a3b8" }}>
            ⚠️ 三連複・三連単は4頭以上、馬連・馬単・ワイドは3頭以上が必要です（JRA規定）
          </div>
        )}
        {/* 複勝の出走頭数によるJRA規定 */}
        {fukushoRule && fukushoRule.note && (
          <div role="alert" style={{ marginTop:10, padding:"8px 12px", borderRadius:8, fontSize:12, fontWeight:600,
            background: fukushoRule.level==="error" ? "#fef2f2" : "#fefce8",
            color:       fukushoRule.level==="error" ? "#dc2626"  : "#92400e",
            border:     `1px solid ${fukushoRule.level==="error" ? "#fca5a5" : "#fde68a"}` }}>
            {fukushoRule.note}
          </div>
        )}
        {betType === "fukusho" && (
          <div style={{ marginTop:6, fontSize:11, color:"#94a3b8" }}>
            複勝の払戻対象: 8頭以上→3着以内 / 6〜7頭→2着以内 / 5頭以下→原則発売なし（JRA規定）
          </div>
        )}
      </div>

      {/* ワイドの注意 */}
      {betType === "wide" && (
        <div style={{ ...CARD, background:"#fffbeb", border:"1px solid #fde68a" }}>
          <div style={{ fontSize:12, color:"#92400e" }}>
            ℹ️ ワイドのオッズは実際には幅（最低〜最高）があります。入力したオッズは参考値であり、実際の払戻と異なる場合があります。
          </div>
        </div>
      )}

      {/* ② フォーム */}
      <div style={{ ...CARD, opacity:isLegs1 ? 0.5 : 1, pointerEvents:isLegs1 ? "none" : "auto" }}>
        <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:4 }}>② フォーム</div>
        {isLegs1 && <div style={{ fontSize:11, color:"#94a3b8", marginBottom:8 }}>単勝・複勝はフォーム選択不要です</div>}
        <div style={{ display:"flex", flexDirection:"column", gap:8 }} role="radiogroup" aria-label="フォーム">
          {FORMS.map(f => {
            const needsLegs3 = f.id === "formation" || f.id === "nagashi2";
            const disabled   = (needsLegs3 && bt?.legs !== 3);
            return (
              <label key={f.id} style={{
                display:"flex", alignItems:"center", gap:12, padding:"10px 14px", borderRadius:10,
                cursor:disabled ? "not-allowed" : "pointer", opacity:disabled ? 0.4 : 1,
                border:`2px solid ${form===f.id ? "#2563eb" : "#e2e8f0"}`,
                background:form===f.id ? "#eff6ff" : "#f8fafc",
              }}>
                <input type="radio" name="form" checked={form===f.id}
                  onChange={() => !disabled && changeForm(f.id)}
                  disabled={disabled} style={{ accentColor:"#2563eb" }} />
                <div>
                  <div style={{ fontWeight:700, fontSize:14, color:form===f.id ? "#2563eb" : "#1e293b" }}>{f.name}</div>
                  <div style={{ fontSize:12, color:"#94a3b8" }}>{f.desc}</div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* 馬単 両方向トグル */}
      {showBidirectional && (
        <div style={{ ...CARD, border:"1px solid #bfdbfe" }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <div>
              <div style={{ fontSize:13, fontWeight:700, color:"#1e40af" }}>↔ 馬単 両方向（マルチ）</div>
              <div style={{ fontSize:12, color:"#94a3b8", marginTop:2 }}>
                {umatanBidirectional
                  ? "◎→相手 と 相手→◎ の両方向で生成（点数2倍）"
                  : "◎1着固定のみ（片方向）"}
              </div>
            </div>
            <button role="switch" aria-checked={umatanBidirectional}
              aria-label="馬単両方向を切り替え"
              onClick={() => setUmatanBidirectional(p => !p)}
              style={{ width:44, height:24, borderRadius:12, border:"none", cursor:"pointer", flexShrink:0, position:"relative",
                background:umatanBidirectional ? "#2563eb" : "#cbd5e1", transition:"background .2s" }}>
              <div style={{ position:"absolute", top:2, left:umatanBidirectional ? 22 : 2, width:20, height:20,
                borderRadius:"50%", background:"#fff", transition:"left .2s", boxShadow:"0 1px 3px rgba(0,0,0,.3)" }} />
            </button>
          </div>
        </div>
      )}

      {/* ③ 印選択 OR フォーメーション設定 */}
      {!isLegs1 && form !== "formation" && (
        <div style={CARD}>
          <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:10 }}>
            ③ {form==="box" ? "対象印" : "相手の印"}
          </div>
          {form !== "box" && (
            <div style={{ marginBottom:8, padding:"8px 12px", background:"#f0fdf4", borderRadius:8, fontSize:12, color:"#065f46" }}>
              {form==="nagashi1" ? "◎ = 軸（固定）　／　○▲△× = 相手（下で選択）" : "◎○ = 軸（固定）　／　▲△× = 相手（下で選択）"}
            </div>
          )}
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }} role="group" aria-label="対象印">
            {availablePartnerMarks.map(m => (
              <button key={m} style={markBtnStyle(m, partnerMarks.has(m))}
                onClick={() => togglePartner(m)} aria-pressed={partnerMarks.has(m)}>{m}</button>
            ))}
          </div>
        </div>
      )}

      {!isLegs1 && form==="formation" && bt?.legs===3 && (
        <div style={CARD}>
          <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:6 }}>③ フォーメーション設定</div>
          <div style={{ fontSize:12, color:"#64748b", marginBottom:12 }}>
            {bt.ordered
              ? "1着・2着・3着のそれぞれに入ると予想される馬の印を選択します。"
              : "3つのグループそれぞれから1頭ずつ選ばれます。重複する組み合わせは自動除去されます。"}
          </div>
          {posLabels.map((label, posIdx) => {
            const horsesInPos = active.filter(h => formationPos[posIdx].has(h.mark));
            return (
              <div key={posIdx} style={{ marginBottom:14, padding:"10px 12px", background:"#f8fafc", borderRadius:10 }}>
                <div style={{ fontSize:12, fontWeight:700, color:"#475569", marginBottom:8 }}>
                  {label}
                  <span style={{ marginLeft:8, fontSize:11, fontWeight:400, color:"#94a3b8" }}>
                    → {horsesInPos.length > 0 ? horsesInPos.map(h => `${h.num}番${h.name ? " "+h.name : ""}`).join("・") : "馬なし"}
                  </span>
                </div>
                <div style={{ display:"flex", gap:8 }}>
                  {MARKS.map(m => (
                    <button key={m} style={{ ...markBtnStyle(m, formationPos[posIdx].has(m)), minWidth:34, fontSize:13 }}
                      onClick={() => toggleFormationMark(posIdx, m)}
                      aria-pressed={formationPos[posIdx].has(m)}>{m}</button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ④ デフォルト賭け金 */}
      <div style={CARD}>
        <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:10 }}>④ デフォルト賭け金（円/点）</div>
        <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
          <input aria-label="デフォルト賭け金" style={{ ...INP, width:110 }} type="number" step="100" min="100"
            value={defStake} onChange={e => setDefStake(Math.max(100, Number(e.target.value)))} />
          {[100,200,500,1000].map(v => (
            <button key={v} style={{ ...btn(defStake===v), padding:"6px 12px", fontSize:13 }}
              onClick={() => setDefStake(v)} aria-pressed={defStake===v}>{fmt(v)}円</button>
          ))}
        </div>
      </div>

      {previewCount !== null && (
        <div style={{ ...CARD, background:previewCount>50 ? "#fef3c7" : "#f0fdf4", border:`1px solid ${previewCount>50 ? "#fde68a" : "#86efac"}` }}>
          <div style={{ fontSize:14, fontWeight:700, color:previewCount>50 ? "#92400e" : "#065f46" }}>
            {previewCount > 0 ? `📊 この設定では ${previewCount}点 生成されます（合計 ¥${fmt(previewCount*defStake)}）` : "⚠️ 印の条件を満たしていません"}
          </div>
        </div>
      )}

      {error && (
        <div role="alert" style={{ padding:"10px 14px", borderRadius:10, background:"#fef2f2", color:"#dc2626",
          border:"1px solid #fca5a5", marginBottom:12, fontSize:14, fontWeight:600 }}>⚠️ {error}</div>
      )}

      <button style={{ ...btn(true), width:"100%", padding:"14px 0", fontSize:16, borderRadius:12 }} onClick={generate}>
        🎯 買い目を生成する（通常）
      </button>

      <div style={{ ...CARD, border:"2px solid #8b5cf6", marginTop:4 }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:designMode ? 12 : 0 }}>
          <div>
            <div style={{ fontSize:13, fontWeight:700, color:"#6d28d9" }}>💰 予算から賭け金を自動配分</div>
            <div style={{ fontSize:12, color:"#94a3b8" }}>予算を入力すると各買い目に自動配分</div>
          </div>
          <button role="switch" aria-checked={designMode} aria-label="予算配分モードを切り替え"
            onClick={() => setDesignMode(p => !p)}
            style={{ width:44, height:24, borderRadius:12, border:"none", cursor:"pointer", flexShrink:0, position:"relative",
              background:designMode ? "#8b5cf6" : "#cbd5e1", transition:"background .2s" }}>
            <div style={{ position:"absolute", top:2, left:designMode ? 22 : 2, width:20, height:20,
              borderRadius:"50%", background:"#fff", transition:"left .2s", boxShadow:"0 1px 3px rgba(0,0,0,.3)" }} />
          </button>
        </div>
        {designMode && (
          <>
            <div style={{ marginBottom:10 }}>
              <label htmlFor="design-budget" style={{ fontSize:12, color:"#6d28d9", fontWeight:600, display:"block", marginBottom:6 }}>💰 予算（円）</label>
              <input id="design-budget" aria-label="予算金額" style={{ ...INP, borderColor:"#c4b5fd" }}
                type="number" step="500" placeholder="例: 3000"
                value={designBudget} onChange={e => setDesignBudget(e.target.value)} />
            </div>
            {/* 賭け金配分方法 */}
            <StakeModeToggle stakeMode={stakeMode} setStakeMode={setStakeMode} />
            <button style={{ ...btn(true,"#8b5cf6"), width:"100%", padding:"12px 0", borderRadius:10, marginTop:12 }}
              onClick={generateDesign}>
              💰 予算配分で生成する
            </button>
          </>
        )}
      </div>
    </>
  );
}

/* ================================================================
   RedistributePanel — 入力済みオッズで賭け金を再配分
================================================================ */
function RedistributePanel({ bets, defaultBudget, defaultTarget, onApply }) {
  const [budget, setBudget] = useState(defaultBudget ? String(defaultBudget) : "");
  const [target, setTarget] = useState(defaultTarget ? String(defaultTarget) : "");
  const [msg,    setMsg]    = useState(null);
  const filled = bets.filter(b => Number(b.resultOdds) > 0).length;

  function run(mode) {
    try {
      const next  = redistribute(bets, mode, Number(budget), Number(target));
      const total = next.reduce((s, b) => s + b.stake, 0);
      onApply(next, { budget: Number(budget) > 0 ? Number(budget) : total, count:next.length, stakeMode:mode, perStake:null, total });
      setMsg({ type:"success", text:`✅ 再配分しました（合計 ¥${fmt(total)}）` });
    } catch(e) { setMsg({ type:"error", text:`❌ ${e.message}` }); }
  }

  return (
    <div style={{ ...CARD, border:"2px solid #8b5cf6" }}>
      <div style={{ fontSize:13, fontWeight:700, color:"#6d28d9", marginBottom:4 }}>⚖️ オッズ入力後に賭け金を再配分</div>
      <div style={{ fontSize:12, color:"#94a3b8", marginBottom:10 }}>
        各買い目のオッズを入力済み：<strong style={{ color:filled === bets.length ? "#065f46" : "#dc2626" }}>{filled}/{bets.length}点</strong>
        （推定オッズも使用。実際のオッズに直すと精度が上がります）
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:10 }}>
        <div>
          <label htmlFor="re-budget" style={{ fontSize:11, color:"#6d28d9", fontWeight:600, display:"block", marginBottom:4 }}>予算（円）</label>
          <input id="re-budget" style={INP} type="number" inputMode="numeric" step="500" placeholder="例: 3000"
            value={budget} onChange={e => { setBudget(e.target.value); setMsg(null); }} />
        </div>
        <div>
          <label htmlFor="re-target" style={{ fontSize:11, color:"#dc2626", fontWeight:600, display:"block", marginBottom:4 }}>目標払戻額（円）</label>
          <input id="re-target" style={INP} type="number" inputMode="numeric" step="1000" placeholder="未設定"
            value={target} onChange={e => { setTarget(e.target.value); setMsg(null); }} />
        </div>
      </div>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        <button style={{ ...btn(true,"#2563eb"), flex:1, minWidth:90 }} onClick={() => run("uniform")}>均等配分</button>
        <button style={{ ...btn(true,"#7c3aed"), flex:1, minWidth:90 }} onClick={() => run("inverse")}>オッズ逆比例</button>
        <button style={{ ...btn(true,"#dc2626"), flex:1, minWidth:90 }} onClick={() => run("target")}>目標払戻で逆算</button>
      </div>
      <Msg msg={msg} />
    </div>
  );
}

/* ================================================================
   BetsTab
================================================================ */
function BetsTab({ bets, settingsDirty, designResult, bt, form, axisNums, totalStake, setScreen, setBetField, clampBetStake, applyAllStakes, onReplaceBets, defaultBudget, defaultTarget }) {
  if (!bets || !bets.length) {
    return (
      <div style={{ ...CARD, textAlign:"center", padding:40 }}>
        <div style={{ fontSize:40, marginBottom:10 }} aria-hidden="true">🎯</div>
        <p style={{ color:"#94a3b8", margin:0 }}>「設定」タブで買い目を生成してください</p>
      </div>
    );
  }

  return (
    <>
      {settingsDirty && (
        <div role="alert" style={{ background:"#fef3c7", border:"2px solid #f59e0b", borderRadius:12, padding:"12px 16px", marginBottom:12, display:"flex", justifyContent:"space-between", alignItems:"center", gap:10 }}>
          <div>
            <div style={{ fontWeight:700, color:"#92400e", fontSize:13 }}>⚠️ 設定または馬の入力が変更されました</div>
            <div style={{ fontSize:12, color:"#b45309" }}>表示中の買い目は変更前の内容です。必要なら再生成してください。</div>
          </div>
          <button style={{ ...btn(true,"#d97706"), whiteSpace:"nowrap", fontSize:12 }} onClick={() => setScreen("setting")}>設定へ</button>
        </div>
      )}

      {designResult ? (
        <div style={{ ...CARD, background:"linear-gradient(135deg,#4c1d95,#7c3aed)", color:"#fff" }}>
          <div style={{ fontSize:12, opacity:0.8, marginBottom:8 }}>
            💰 予算配分モード（{({ inverse:"オッズ逆比例配分", target:"目標払戻で逆算" })[designResult.stakeMode] || "均等配分"}）
          </div>
          <div style={{ display:"flex", justifyContent:"space-around", textAlign:"center" }}>
            {[["予算",`¥${fmt(designResult.budget)}`],["点数",`${designResult.count}点`],
              ["合計",`¥${fmt(totalStake)}`]].map(([l,v]) => (
              <div key={l}><div style={{ fontSize:11, opacity:0.8, marginBottom:2 }}>{l}</div><div style={{ fontWeight:800, fontSize:18 }}>{v}</div></div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ ...CARD, background:"linear-gradient(135deg,#1e3a8a,#2563eb)", color:"#fff" }}>
          <div style={{ display:"flex", justifyContent:"space-around", textAlign:"center" }}>
            <div>
              <div style={{ fontSize:11, opacity:0.8, marginBottom:2 }}>馬券種</div>
              <div style={{ fontWeight:800, fontSize:18 }}>{bt.name}</div>
              <div style={{ fontSize:11, opacity:0.7 }}>{FORMS.find(f => f.id===form)?.name}</div>
            </div>
            <div><div style={{ fontSize:11, opacity:0.8, marginBottom:2 }}>点数</div><div style={{ fontWeight:800, fontSize:22 }}>{bets.length}点</div></div>
            <div><div style={{ fontSize:11, opacity:0.8, marginBottom:2 }}>合計投資</div><div style={{ fontWeight:800, fontSize:22 }}>¥{fmt(totalStake)}</div></div>
          </div>
        </div>
      )}

      <RedistributePanel bets={bets} defaultBudget={defaultBudget} defaultTarget={defaultTarget} onApply={onReplaceBets} />

      <div style={CARD}>
        <div style={{ fontSize:12, color:"#94a3b8", marginBottom:8 }}>全点一括変更</div>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
          {[100,200,500,1000].map(v => (
            <button key={v} style={{ ...btn(false), padding:"6px 12px" }} onClick={() => applyAllStakes(v)}>{fmt(v)}円</button>
          ))}
        </div>
      </div>

      <div style={CARD}>
        <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:6 }}>買い目一覧</div>
        {bets.some(b => b.oddsEst && Number(b.resultOdds) === b.oddsEst.mid) && (
          <div style={{ fontSize:12, color:"#92400e", background:"#fefce8", border:"1px solid #fde68a", padding:"8px 12px", borderRadius:8, marginBottom:12, lineHeight:1.6 }}>
            ⚠️ オッズは<strong>単勝オッズからの推定値</strong>（控除率反映）で、幅を付けて表示しています。実際の払戻とは大きくずれることがあるので、買う前に実際のオッズを入力し直すと精度が上がります。
          </div>
        )}
        {bets.some(b => b.aiLabel) && (
          <div style={{ fontSize:12, color:"#1e40af", background:"#eff6ff", padding:"8px 12px", borderRadius:8, marginBottom:12 }}>
            📊 パターンから採用した買い目です
          </div>
        )}
        {bets.map((bet, idx) => {
          const payout     = calcPayout(bet.resultOdds, bet.stake);
          // 全体回収率: この1点が当たったとき「全投資額」に対して何%回収できるか
          const roi        = (payout && totalStake) ? (payout / totalStake * 100).toFixed(0) : null;
          const profitable = roi && Number(roi) >= 100;
          // 推定オッズ（未編集のとき）は払戻・回収率を幅で表示
          const est      = bet.oddsEst && Number(bet.resultOdds) === bet.oddsEst.mid ? bet.oddsEst : null;
          const payLow   = est ? calcPayout(est.low,  bet.stake) : null;
          const payHigh  = est ? calcPayout(est.high, bet.stake) : null;
          const roiOf    = v => (v && totalStake) ? (v / totalStake * 100).toFixed(0) : "—";
          return (
            <div key={bet.id} style={{ border:`1px solid ${profitable ? "#86efac" : "#e2e8f0"}`, borderRadius:10, padding:12, marginBottom:10, background:profitable ? "#f0fdf4" : "#fff" }}>
              <div style={{ display:"flex", gap:6, marginBottom:10, flexWrap:"wrap", alignItems:"center" }}>
                <span style={{ fontSize:11, color:"#94a3b8", minWidth:22 }}>#{idx+1}</span>
                {bet.combo.map((h, j) => (
                  <span key={j} style={{ display:"flex", alignItems:"center", gap:4 }}>
                    {j > 0 && <span style={{ color:"#94a3b8", fontWeight:700 }}>{bt.ordered ? "→" : "—"}</span>}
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
                {bet.aiLabel && <span style={{ fontSize:11, background:"#eef2ff", color:"#4338ca", borderRadius:6, padding:"2px 6px", fontWeight:600 }}>{bet.aiLabel}</span>}
                {profitable && <span style={{ marginLeft:"auto", fontSize:11, color:"#065f46", fontWeight:700, background:"#dcfce7", padding:"3px 8px", borderRadius:6 }}>✓ 全体黒字</span>}
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:8 }}>
                <div>
                  <label htmlFor={`stake-${bet.id}`} style={{ fontSize:11, color:"#94a3b8", display:"block", marginBottom:4 }}>賭け金 (円)</label>
                  <input id={`stake-${bet.id}`} style={INP} type="number" step="100" min="100"
                    value={bet.stake} onChange={e => setBetField(bet.id,"stake",e.target.value)} onBlur={() => clampBetStake(bet.id)} />
                </div>
                <div>
                  <label htmlFor={`odds-${bet.id}`} style={{ fontSize:11, color:"#94a3b8", display:"block", marginBottom:4 }}>オッズ (倍)</label>
                  <input id={`odds-${bet.id}`} style={INP} type="number" step="0.1" min="1"
                    placeholder="—" value={bet.resultOdds} onChange={e => setBetField(bet.id,"resultOdds",e.target.value)} />
                  {est && <div style={{ fontSize:10, color:"#b45309", marginTop:3 }}>推定 {est.low}〜{est.high}倍</div>}
                </div>
                <div>
                  <div style={{ fontSize:11, color:"#94a3b8", marginBottom:4 }}>払戻 / 全体回収率</div>
                  <div style={{
                    padding:"6px 8px", borderRadius:6, fontSize:13, fontWeight:payout ? 700 : 400,
                    background:profitable ? "#dcfce7" : payout ? "#fef3c7" : "#f8fafc",
                    color:profitable ? "#065f46" : payout ? "#92400e" : "#94a3b8",
                    border:`1px solid ${profitable ? "#86efac" : payout ? "#fde68a" : "#e2e8f0"}`,
                  }}>
                    {payout
                      ? (est ? `¥${fmt(payLow)}〜${fmt(payHigh)} (${roiOf(payLow)}〜${roiOf(payHigh)}%)` : `¥${fmt(payout)} (${roi}%)`)
                      : "—"}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div style={CARD}>
        <div style={{ fontSize:13, fontWeight:700, color:"#475569", marginBottom:10 }}>📊 サマリー</div>
        {[
          ["合計点数",   `${bets.length}点`],
          ["合計投資額", `¥${fmt(totalStake)}`],
          ["1点平均",   `¥${fmt(Math.round(totalStake / bets.length))}`],
          ...(designResult && designResult.budget > totalStake ? [["端数（未使用）",`¥${fmt(designResult.budget-totalStake)}`]] : []),
        ].map(([l,v]) => (
          <div key={l} style={{ display:"flex", justifyContent:"space-between", fontSize:14, padding:"6px 0", borderBottom:"1px solid #f1f5f9" }}>
            <span style={{ color:"#64748b" }}>{l}</span><strong>{v}</strong>
          </div>
        ))}
        {designResult && totalStake > designResult.budget && (
          <div role="alert" style={{ marginTop:10, padding:"8px 12px", background:"#fef2f2", borderRadius:8, fontSize:12, color:"#dc2626", fontWeight:700 }}>
            ⚠️ 点数が多いため予算(¥{fmt(designResult.budget)})を ¥{fmt(totalStake-designResult.budget)} 超過しています
          </div>
        )}
        <div style={{ marginTop:10, padding:"8px 12px", background:"#f0f9ff", borderRadius:8, fontSize:11, color:"#0369a1" }}>
          💡 回収率は全投資額対比（この1点が当たった場合）。払戻は10円単位切り捨て。<br />
          1点だけ当たっても全体が黒字とは限りません。複数点買いの場合は合計投資額を意識してください。
        </div>
      </div>

      {/* クリップボードコピー */}
      <CopyBetsButton bets={bets} bt={bt} />
    </>
  );
}

/* ================================================================
   PatternTab
================================================================ */
function PatternTab({ active, adoptPattern, patternBudget, setPatternBudget, patternTarget, setPatternTarget, stakeMode, setStakeMode }) {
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
  const sub_partners = [...sanban_list,...yoban_list,...chuui_list];

  const allNamed  = active.filter(h => h.name).sort((a,b) => (Number(a.odds)||999)-(Number(b.odds)||999));
  const allOthers = allNamed.filter(h => honmei && h.num !== honmei.num);

  const autoMarkMap = useAutoMark
    ? [honmei_list,niban_list,sanban_list,yoban_list].reduce((acc,list,i) => {
        list.forEach(h => { acc[h.num]=MARKS[i]; }); return acc;
      }, {})
    : {};

  const rawPatterns = [
    // ── 印ベース ──────────────────────────────────────────────
    honmei && {
      id:"tansho", name:"◎ 単勝", betTypeId:"tansho", betTypeName:"単勝",
      combos:[[honmei]], tag:"シンプル",
      desc:"本命1頭に単勝。期待値が最も読みやすい基本形。",
    },
    honmei && {
      id:"fukusho", name:"◎ 複勝", betTypeId:"fukusho", betTypeName:"複勝",
      combos:[[honmei]], tag:"堅い",
      desc:"本命1頭に複勝。的中率は高いが配当は低め。8頭以上→3着以内、6〜7頭→2着以内、5頭以下→原則発売なし（JRA規定）。",
    },
    honmei && niban && {
      id:"umaren_12", name:"◎○ 馬連 1点", betTypeId:"umaren", betTypeName:"馬連",
      combos:[[honmei,niban]], tag:"1点",
      desc:"本命×対抗の馬連1点。点数を絞り込んだ高回収狙い。",
    },
    honmei && niban && {
      id:"wide_12", name:"◎○ ワイド 1点", betTypeId:"wide", betTypeName:"ワイド",
      combos:[[honmei,niban]], tag:"的中広め",
      desc:"本命×対抗のワイド（2頭が3着以内に入れば的中）。ワイドのオッズには実際には幅（最低〜最高）があります。",
    },
    honmei && all_partners.length >= 1 && {
      id:"umaren_flow", betTypeId:"umaren", betTypeName:"馬連",
      name:`◎軸 馬連流し ${all_partners.length}点`,
      combos:all_partners.map(p => [honmei,p]), tag:"流し",
      desc:`◎を軸に印の付いた全${all_partners.length}頭への馬連流し。`,
    },
    honmei && niban && sanban && {
      id:"sanrenpuku_box3", name:"◎○▲ 三連複 1点", betTypeId:"sanrenpuku", betTypeName:"三連複",
      combos:[[honmei,niban,sanban]], tag:"絞り",
      desc:"3頭に絞り込んだ三連複。的中率は低いが、外れリスクを承知で点数を圧縮する戦略。「鉄板」ではなく高リスク高回収の選択。",
    },
    honmei && all_partners.length >= 2 && {
      id:"sanrenpuku_flow", betTypeId:"sanrenpuku", betTypeName:"三連複",
      name:`◎軸 三連複流し ${combinations(all_partners,2).length}点`,
      combos:combinations(all_partners,2).map(([a,b]) => [honmei,a,b]), tag:"流し",
      desc:`◎を軸に印の付いた馬${all_partners.length}頭の三連複流し。`,
    },
    honmei && niban && sanban && yoban && {
      id:"sanrenpuku_box4", betTypeId:"sanrenpuku", betTypeName:"三連複",
      name:`◎○▲△ 三連複BOX ${combinations([honmei,niban,sanban,yoban],3).length}点`,
      combos:combinations([honmei,niban,sanban,yoban],3), tag:"広め",
      desc:"上位4頭のBOX。カバー重視だが点数が多い分、1点あたりの投資が薄くなりやすい。",
    },
    honmei && niban && sub_partners.length >= 1 && {
      id:"sanrenpuku_2jiku", betTypeId:"sanrenpuku", betTypeName:"三連複",
      name:`◎○軸 三連複流し ${sub_partners.length}点`,
      combos:sub_partners.map(p => [honmei,niban,p]), tag:"2頭軸",
      desc:"◎○が両方3着以内に入る前提での三連複流し。2頭の信頼度が高い場合に有効。",
    },
    // ── 全頭ベース ──────────────────────────────────────────
    honmei && allOthers.length >= 1 && {
      id:"umaren_all", betTypeId:"umaren", betTypeName:"馬連",
      name:`◎軸 馬連流し 全頭 (${allOthers.length}点)`,
      combos:allOthers.map(p => [honmei,p]), tag:"全馬",
      desc:"◎を軸に全出走馬への馬連流し。",
    },
    honmei && allOthers.length >= 1 && {
      id:"wide_all", betTypeId:"wide", betTypeName:"ワイド",
      name:`◎軸 ワイド流し 全頭 (${allOthers.length}点)`,
      combos:allOthers.map(p => [honmei,p]), tag:"全馬",
      desc:"◎を軸に全出走馬へのワイド流し。ワイドのオッズには幅があります。",
    },
    honmei && allOthers.length >= 2 && {
      id:"sanrenpuku_all", betTypeId:"sanrenpuku", betTypeName:"三連複",
      name:`◎軸 三連複流し 全頭 (${combinations(allOthers,2).length}点)`,
      combos:combinations(allOthers,2).map(([a,b]) => [honmei,a,b]), tag:"全馬",
      desc:"◎を軸に全馬の三連複流し。",
    },
    allNamed.length >= 2 && {
      id:"umaren_box_all", betTypeId:"umaren", betTypeName:"馬連",
      name:`全${allNamed.length}頭 馬連BOX (${combinations(allNamed,2).length}点)`,
      combos:combinations(allNamed,2), tag:"全馬",
      desc:"出走全馬の馬連BOX。JRAの控除率（約20%）の影響で期待値はマイナス確定。参考用途のみ推奨。",
    },
    allNamed.length >= 3 && {
      id:"sanrenpuku_box_all", betTypeId:"sanrenpuku", betTypeName:"三連複",
      name:`全${allNamed.length}頭 三連複BOX (${combinations(allNamed,3).length}点)`,
      combos:combinations(allNamed,3), tag:"全馬",
      desc:"出走全馬の三連複BOX。点数が膨大で控除率の影響により期待値は確実にマイナス。参考用途のみ。",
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
      <div style={{ ...CARD, background:"linear-gradient(135deg,#0f172a,#1e40af)", color:"#fff" }}>
        <div style={{ fontWeight:800, fontSize:15, marginBottom:4 }}>📊 買い目パターン提案</div>
        <div style={{ fontSize:12, opacity:0.8 }}>印・オッズから複数パターンを生成します。</div>
      </div>

      <div style={CARD}>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:12 }}>
          <div>
            <label htmlFor="pat-budget" style={{ fontSize:12, fontWeight:700, color:"#475569", display:"block", marginBottom:6 }}>💰 予算（円）</label>
            <input id="pat-budget" style={INP} type="number" step="500" placeholder="3000"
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
            <label htmlFor="pat-target" style={{ fontSize:12, fontWeight:700, color:"#475569", display:"block", marginBottom:6 }}>🏆 目標払戻額（円）</label>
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
            🎯 目標払戻 ¥{fmt(patternTarget)}：単勝・複勝は入力オッズ、他の券種は単勝オッズからの推定値で逆算します（推定は実際とずれます）。
          </div>
        )}
        {/* 賭け金配分方法（目標払戻未設定時のみ有効） */}
        {!target && <StakeModeToggle stakeMode={stakeMode} setStakeMode={setStakeMode} />}
      </div>

      {useAutoMark && (
        <div style={{ background:"#fef3c7", border:"1px solid #fde68a", borderRadius:10, padding:"10px 14px", marginBottom:12, fontSize:12, color:"#92400e" }}>
          ℹ️ 印が未設定のため、オッズ順の上位{[honmei,niban,sanban,yoban].filter(Boolean).length}頭でパターンを自動生成しています。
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
        const isNegEV  = pat.id.endsWith("_all") && pat.betTypeId !== "wide" && n > 30;

        // 損益分岐: n点を均等購入したとき、1点の的中で元を取るのに必要な最低オッズ
        const breakEven = n;
        const comboStakes = target > 0 ? pat.combos.map(combo => {
          const est = comboOdds(combo, pat.betTypeId, model);
          return est ? roundUp100(target/est) : null;
        }) : null;
        // 推定オッズの範囲表示（単勝・複勝は実オッズなので対象外）
        const ests = model ? pat.combos.map(c => betBase(0, c, pat.betTypeId, model).oddsEst).filter(Boolean) : [];
        const estRange = ests.length
          ? `${Math.min(...ests.map(e => e.mid))}〜${Math.max(...ests.map(e => e.mid))}倍（幅を含めると ${Math.min(...ests.map(e => e.low))}〜${Math.max(...ests.map(e => e.high))}倍）`
          : null;
        // 全点のオッズが分かる（単勝）ときだけ目標払戻から逆算できる
        const canBackCalc   = !!comboStakes && comboStakes.every(Boolean);
        const totalRequired = canBackCalc ? comboStakes.reduce((s,v) => s+v, 0) : null;

        return (
          <div key={pat.id} style={{ ...CARD, border:`1px solid ${isNegEV ? "#fde68a" : "#e2e8f0"}` }}>
            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:isNegEV ? 6 : 10, flexWrap:"wrap" }}>
              <span style={{ fontWeight:700, fontSize:15 }}>{pat.name}</span>
              <span style={{ fontSize:11, fontWeight:700, borderRadius:20, padding:"2px 8px",
                background:TAG_COLOR[pat.tag]||"#64748b", color:"#fff" }}>{pat.tag}</span>
              <span style={{ fontSize:12, color:"#94a3b8", marginLeft:"auto" }}>{pat.betTypeName}</span>
            </div>

            {isNegEV && (
              <div style={{ marginBottom:10, padding:"6px 10px", background:"#fef3c7", borderRadius:6, fontSize:12, color:"#92400e", fontWeight:700 }}>
                ⚠️ 全頭BOXはJRAの控除率（約20%）により期待値がマイナスになります
              </div>
            )}

            {/* 複勝パターンのJRA規定注意 */}
            {pat.betTypeId === "fukusho" && (
              <div style={{ marginBottom:10, padding:"6px 10px", background:"#f0f9ff", borderRadius:6, fontSize:11, color:"#0369a1" }}>
                ℹ️ 出走頭数によって払戻対象が変わります（8頭以上→3着以内 / 6〜7頭→2着以内 / 5頭以下→原則発売なし）
              </div>
            )}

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
                    ["目標払戻",`¥${fmt(target)}`,"#f0fdf4","#16a34a","#15803d"]
                  ].map(([l,v,bg,lc,vc]) => (
                    <div key={l} style={{ background:bg, borderRadius:8, padding:"8px 10px" }}>
                      <div style={{ fontSize:11, color:lc }}>{l}</div>
                      <div style={{ fontSize:15, fontWeight:800, color:vc }}>{v}</div>
                    </div>
                  ))}
                </div>
                {totalRequired > budget && budget > 0 && (
                  <div role="alert" style={{ padding:"6px 10px", background:"#fef2f2", borderRadius:6, fontSize:12, color:"#dc2626", fontWeight:700, marginBottom:6 }}>
                    ⚠️ 予算 (¥{fmt(budget)}) 超過
                  </div>
                )}
              </>
            ) : (
              <>
                {target > 0 && (
                  <div style={{ marginBottom:6, padding:"5px 10px", background:"#fefce8", borderRadius:6, fontSize:11, color:"#92400e" }}>
                    ℹ️ 全馬の単勝オッズが未入力のため、オッズを推定できず逆算できません。馬入力タブで単勝オッズを入れてください。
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
                    <div style={{ background:"#f0f9ff", borderRadius:8, padding:"8px 10px" }}>
                      <div style={{ fontSize:10, color:"#0369a1", marginBottom:1 }}>損益分岐</div>
                      <div style={{ fontSize:13, fontWeight:800, color:"#0c4a6e" }}>{breakEven}倍〜</div>
                    </div>
                  )}
                </div>
                {budget > 0 && n > 1 && (
                  <div style={{ marginBottom:6, padding:"5px 10px", background:"#f0f9ff", borderRadius:6, fontSize:11, color:"#0369a1" }}>
                    💡 均等買いでは、1点だけの的中で元を取るのに{breakEven}倍以上のオッズが必要です。買い目タブで各点のオッズを入力すると実際の回収率を確認できます。
                  </div>
                )}
              </>
            )}

            {estRange && (
              <div style={{ marginBottom:8, padding:"5px 10px", background:"#fefce8", borderRadius:6, fontSize:11, color:"#92400e" }}>
                📈 推定オッズ（単勝から算出）: {estRange}
              </div>
            )}
            <div style={{ fontSize:12, color:"#64748b", marginBottom:10 }}>💬 {pat.desc}</div>
            <button style={{ ...btn(true,"#1e40af"), width:"100%", padding:"10px 0", borderRadius:8 }}
              onClick={() => adoptPattern(makeBets(pat))} aria-label={`${pat.name}を採用する`}>
              📋 この買い目で決定する
            </button>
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
  const [form,          setForm]          = useState(SAVED?.form ?? "box");
  const [partnerMarks,  setPartnerMarks]  = useState(() => new Set(SAVED?.partnerMarks ?? ["◎","○","▲","△","×"]));
  const [defStake,      setDefStake]      = useState(SAVED?.defStake ?? 100);
  const [bets,          setBets]          = useState(SAVED?.bets ?? null);
  const [designResult,  setDesignResult]  = useState(SAVED?.designResult ?? null);
  const [settingsDirty, setSettingsDirty] = useState(SAVED?.settingsDirty ?? false);
  const [screen,        setScreen]        = useState(SAVED?.screen ?? "input");
  const [designMode,    setDesignMode]    = useState(SAVED?.designMode ?? false);
  const [designBudget,  setDesignBudget]  = useState(SAVED?.designBudget ?? "");
  const [patternBudget, setPatternBudget] = useState(SAVED?.patternBudget ?? "3000");
  const [patternTarget, setPatternTarget] = useState(SAVED?.patternTarget ?? "");
  const [stakeMode,     setStakeMode]     = useState(SAVED?.stakeMode ?? "uniform");      // 共有: 設定/パターン両タブで使用
  const [umatanBidirectional, setUmatanBidirectional] = useState(SAVED?.umatanBidirectional ?? false);
  const [formationPos,        setFormationPos]        = useState(() =>
    Array.isArray(SAVED?.formationPos) && SAVED.formationPos.length === 3
      ? SAVED.formationPos.map(a => new Set(a))
      : DEFAULT_FORMATION_POS.map(s => new Set(s)));

  // 変更のたびに端末へ自動保存（Setは配列に変換）
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        raceName, count, horses, betType, form, defStake, bets, designResult, settingsDirty,
        screen, designMode, designBudget, patternBudget, patternTarget, stakeMode, umatanBidirectional, oddsTime,
        partnerMarks:[...partnerMarks], formationPos:formationPos.map(s => [...s]),
      }));
    } catch { /* 容量超過・プライベートモード等は無視 */ }
  }, [raceName, count, horses, betType, form, defStake, bets, designResult, settingsDirty, screen,
      designMode, designBudget, patternBudget, patternTarget, stakeMode, umatanBidirectional, oddsTime, partnerMarks, formationPos]);

  const resetAll = useCallback(() => {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* noop */ }
    setRaceName(""); setOddsTime(null); setCount(8); setHorses(makeHorses()); setBetType("umaren"); setForm("box");
    setPartnerMarks(new Set(["◎","○","▲","△","×"])); setDefStake(100); setBets(null); setDesignResult(null);
    setSettingsDirty(false); setDesignMode(false); setDesignBudget(""); setPatternBudget("3000");
    setPatternTarget(""); setStakeMode("uniform"); setUmatanBidirectional(false);
    setFormationPos(DEFAULT_FORMATION_POS.map(s => new Set(s)));
  }, []);

  const active   = useMemo(() => horses.slice(0, count).filter(h => !h.scratched), [horses, count]);   // 取消馬を除く出走馬
  const bt       = useMemo(() => BET_TYPES.find(b => b.id===betType), [betType]);
  const isLegs1  = bt.legs === 1;
  const availablePartnerMarks =
    form==="nagashi2" ? ["▲","△","×"] :
    form==="nagashi1" ? ["○","▲","△","×"] : ["◎","○","▲","△","×"];
  const totalStake = useMemo(() => bets ? bets.reduce((s,b) => s+(Number(b.stake)||0), 0) : 0, [bets]);
  const axisNums   = useMemo(() => new Set(
    form==="nagashi1" ? active.filter(h => h.mark==="◎").map(h => h.num) :
    form==="nagashi2" ? active.filter(h => ["◎","○"].includes(h.mark)).map(h => h.num) : []
  ), [form, active]);
  const previewCount = useMemo(() => {
    if (isLegs1) return null;
    try { return generateCombos(betType, form, active, partnerMarks, { umatanBidirectional, formationPos }).length; }
    catch(_e) { return null; }
  }, [betType, form, active, partnerMarks, isLegs1, umatanBidirectional, formationPos]);

  const markDirty = useCallback(() => { setSettingsDirty(true); setDesignResult(null); }, []);

  const changeBetType = useCallback(v => {
    setBetType(v);
    const newBt = BET_TYPES.find(b => b.id===v);
    let nextForm = form;
    if (newBt.legs === 1) nextForm = "box";
    else if (newBt.legs !== 3 && (form==="formation" || form==="nagashi2")) nextForm = "box";
    if (nextForm !== form || newBt.legs === 1) {
      setForm(nextForm);
      setPartnerMarks(new Set(DEFAULT_PARTNER_MARKS[nextForm])); // 前のフォームの対象印が残らないようにする
    }
    markDirty();
  }, [markDirty, form]);

  const changeForm = useCallback(v => {
    setForm(v);
    setPartnerMarks(new Set(DEFAULT_PARTNER_MARKS[v] || DEFAULT_PARTNER_MARKS.box));
    markDirty();
  }, [markDirty]);

  const togglePartner = useCallback(m => {
    setPartnerMarks(prev => { const s=new Set(prev); s.has(m)?s.delete(m):s.add(m); return s; });
    markDirty();
  }, [markDirty]);

  const toggleFormationMark = useCallback((posIdx, mark) => {
    setFormationPos(prev => {
      const next = prev.map(s => new Set(s));
      next[posIdx].has(mark) ? next[posIdx].delete(mark) : next[posIdx].add(mark);
      return next;
    });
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
  const adoptPattern = useCallback(newBets => {
    setBets(newBets); setDesignResult(null);
    setSettingsDirty(false); setScreen("bets");
  }, []);

  const TABS = [
    { id:"input",   label:"📋 馬入力" },
    { id:"setting", label:"⚙️ 設定" },
    { id:"bets",    label:`🎯 買い目${bets ? ` (${bets.length}点)` : ""}` },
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
              style={tabStyle(screen===t.id)} onClick={() => setScreen(t.id)}>
              {t.label}
              {t.id==="bets" && bets && settingsDirty && (
                <span style={{ marginLeft:4, fontSize:10, background:"#ef4444", color:"#fff", borderRadius:10, padding:"1px 5px" }} aria-label="設定変更あり">!</span>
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
            betType={betType} form={form} partnerMarks={partnerMarks}
            defStake={defStake} setDefStake={setDefStake}
            isLegs1={isLegs1} availablePartnerMarks={availablePartnerMarks}
            previewCount={previewCount}
            changeBetType={changeBetType} changeForm={changeForm}
            togglePartner={togglePartner} active={active} onBetsReady={onBetsReady}
            designMode={designMode} setDesignMode={setDesignMode}
            designBudget={designBudget} setDesignBudget={setDesignBudget}
            stakeMode={stakeMode} setStakeMode={setStakeMode}
            umatanBidirectional={umatanBidirectional} setUmatanBidirectional={setUmatanBidirectional}
            formationPos={formationPos} toggleFormationMark={toggleFormationMark}
            count={active.length}
          />
        )}
        {screen==="bets" && (
          <BetsTab
            bets={bets} settingsDirty={settingsDirty} designResult={designResult}
            bt={bt} form={form} axisNums={axisNums} totalStake={totalStake}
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
