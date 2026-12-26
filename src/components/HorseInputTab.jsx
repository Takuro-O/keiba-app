// 馬入力タブ
import { useState } from "react";
import { C, INP, CARD, btn, markBtnStyle } from "../theme.js";
import { parseShutuba } from "../parse.js";
import { MARKS } from "../bets.js";
import { ConfirmDialog, Msg } from "./common.jsx";

function fmtTime(ts) {
  const d = new Date(ts), z = n => String(n).padStart(2, "0");
  const ago = Math.max(0, Math.round((Date.now() - ts) / 60000));
  return `${d.getMonth()+1}/${d.getDate()} ${z(d.getHours())}:${z(d.getMinutes())}・${ago < 1 ? "たった今" : ago < 60 ? `${ago}分前` : `${Math.floor(ago/60)}時間以上前`}`;
}
export default function HorseInputTab({ horses, count, raceName, setRaceName, setHorseField, toggleMark, onReset, onImport, oddsTime }) {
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
      {confirm && <ConfirmDialog message="馬の入力と保存した買い目を、すべて削除します。よろしいですか？"
        onConfirm={() => { setConfirm(false); onReset(); }} onCancel={() => setConfirm(false)} />}

      {showImport ? (
        <div style={{ ...CARD, border:`2px solid ${C.navy}` }}>
          <div style={{ fontSize:13, fontWeight:700, color:C.navy, marginBottom:6 }}>出馬表の取り込み</div>
          <div style={{ fontSize:12, color:C.faint, marginBottom:8 }}>
            ネットケイバで出馬表をコピーして、下のボタンを押します。貼り付けでも取り込めます。
          </div>
          <button style={{ ...btn(true,C.navy), width:"100%", padding:"12px 0", marginBottom:8 }}
            onClick={handleClipboard}>コピーした出馬表を取り込む</button>
          <textarea aria-label="出馬表の貼り付け" value={pasteTxt} rows={3}
            onChange={e => { setPasteTxt(e.target.value); setImpMsg(null); }}
            placeholder="ここに貼り付け…"
            style={{ ...INP, resize:"vertical", fontFamily:"inherit" }} />
          <div style={{ display:"flex", gap:8, marginTop:8 }}>
            <button style={{ ...btn(true,C.navy), flex:1, padding:"10px 0", opacity:pasteTxt.trim() ? 1 : 0.5 }}
              onClick={() => handleImport()} disabled={!pasteTxt.trim()}>取り込む</button>
            {oddsTime && <button style={{ ...btn(false), padding:"10px 14px" }} onClick={() => setShowImport(false)}>閉じる</button>}
          </div>
          <Msg msg={impMsg} />
        </div>
      ) : (
        <div style={{ ...CARD, display:"flex", alignItems:"center", gap:10, padding:"12px 14px" }}>
          <div style={{ flex:1, fontSize:12, color:C.sub, lineHeight:1.6 }}>
            {impMsg?.type === "success" ? impMsg.text : "出馬表を取り込み済み"}
            <div style={{ fontSize:11, color:C.faint }}>
              オッズ取り込み: <strong>{oddsTime ? fmtTime(oddsTime) : "—"}</strong>　発走直前まで変動します
            </div>
          </div>
          <button style={{ ...btn(true,C.navy), padding:"8px 12px", fontSize:12, whiteSpace:"nowrap" }}
            onClick={handleClipboard}>再取り込み</button>
        </div>
      )}

      <div style={CARD}>
        <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
          <input id="race-name" aria-label="レース名" style={{ ...INP, flex:2, minWidth:160 }}
            placeholder="レース名" value={raceName} onChange={e => setRaceName(e.target.value)} />
        </div>
        {rows.some(h => h.scratched) && (
          <div style={{ marginTop:8, fontSize:12, color:C.sub }}>取消を除いて{runners}頭です。</div>
        )}
      </div>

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

      <button style={{ ...btn(false), width:"100%", padding:"10px 0", marginBottom:12, color:C.danger }}
        onClick={() => setConfirm(true)}>すべて消去</button>
    </>
  );
}
