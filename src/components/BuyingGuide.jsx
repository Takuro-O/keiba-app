// 保存タブの「買い方」と、コピーのボタン
import { useState } from "react";
import { C, btn } from "../theme.js";
import { fmt, typeName } from "../bets.js";

const price = g => g.points > 1 ? `各¥${fmt(g.stake)} × ${g.points}点 = ¥${fmt(g.stake * g.points)}` : `¥${fmt(g.stake)}`;

/** races: [{ key, label }]、guideOf: レースごとの買い方（buy.js）、total: 保存分の合計金額 */
export default function BuyingGuide({ races, guideOf, total }) {
  const [copied, setCopied] = useState(false);
  function copyAll() {
    const text = races.map(({ key, label }) => [...(races.length > 1 ? [label] : []), ...guideOf(key).map(g =>
      `【${typeName(g.btId)} ${g.way}】 ${g.detail}  ${price(g)}`)].join("\n")).join("\n\n")
      + `\n\n合計 ¥${total.toLocaleString()}`;
    navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); });
  }
  return (
    <>
      <div style={{ background:C.cream, border:`1px solid ${C.creamLine}`, borderRadius:10, padding:"10px 12px", margin:"4px 0 8px" }}>
        <div style={{ fontSize:13, fontWeight:800, color:C.navy }}>買い方</div>
        {races.map(({ key, label }) => (
          <div key={key}>
            {races.length > 1 && <div style={{ fontSize:12, fontWeight:700, color:C.sub, marginTop:8 }}>{label}</div>}
            {guideOf(key).map((g, i) => (
              <div key={i} style={{ marginTop:8 }}>
                <div style={{ fontSize:13, fontWeight:700, color:C.text }}>{typeName(g.btId)}　{g.way}</div>
                <div style={{ fontSize:15, fontWeight:800, color:C.text }}>{g.detail}</div>
                <div style={{ fontSize:12, color:C.sub }}>{price(g)}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <button style={{ ...btn(true, copied ? C.navy : C.sub), width:"100%", padding:"12px 0", borderRadius:10, marginTop:4 }}
        onClick={copyAll} aria-live="polite">{copied ? "コピーしました" : "買い方をコピー"}</button>
    </>
  );
}
