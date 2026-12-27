// 出馬表の取り込み。取り込み済みなら、取り込んだ時刻と再取り込みのボタンだけを出す
import { useState } from "react";
import { C, INP, CARD, btn } from "../theme.js";
import { parseShutuba } from "../parse.js";
import { Msg } from "./common.jsx";

function fmtTime(ts) {
  const d = new Date(ts), z = n => String(n).padStart(2, "0");
  const ago = Math.max(0, Math.round((Date.now() - ts) / 60000));
  return `${d.getMonth()+1}/${d.getDate()} ${z(d.getHours())}:${z(d.getMinutes())}・${ago < 1 ? "たった今" : ago < 60 ? `${ago}分前` : `${Math.floor(ago/60)}時間以上前`}`;
}
export default function ImportPanel({ onImport, oddsTime }) {
  const [pasteTxt, setPasteTxt] = useState("");
  const [impMsg,   setImpMsg]   = useState(null);
  const [showImport, setShowImport] = useState(!oddsTime);   // 取り込み済みなら畳んで表示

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

  if (showImport) return (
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
  );
  return (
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
  );
}
