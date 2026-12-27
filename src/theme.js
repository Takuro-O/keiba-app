// 色と、画面で共通の見た目。色を変えるときは、ここだけ直す
export const C = {
  navy:"#14213d",
  gold:"#b08d3e",
  goldLight:"#d4b466",
  goldFill:"#9a7b2f",
  goldText:"#8a6a1f",
  white:"#fff",
  text:"#1b1b1f",
  sub:"#4a4a50",
  muted:"#6d6b66",
  faint:"#8f8c84",
  disabled:"#c9c5bb",
  line:"#e6e2d8",
  bg:"#f4f2ec",
  panel:"#faf9f6",
  cream:"#faf7ef",
  creamDark:"#efe9da",
  creamLine:"#e2d8bd",
  navySoft:"#e7e9ef",
  goldSoft:"#f3ead2",
  danger:"#dc2626",
  dangerDark:"#a12b2b",
  dangerSoft:"#f6e7e4",
  dangerBg:"#fef2f2",
  dangerLine:"#fca5a5",
  warn:"#b45309",
  warnDark:"#92400e",
  warnBg:"#fffbeb",
  warnLine:"#fcd34d",
};

export const INP  = { border:`1px solid ${C.line}`, borderRadius:6, padding:"6px 8px", fontSize:14, width:"100%", boxSizing:"border-box", background:C.white };
export const CARD = { background:C.white, borderRadius:12, padding:16, marginBottom:12, boxShadow:"0 1px 4px rgba(0,0,0,.08)" };
export const OVERLAY = { position:"fixed", inset:0, background:"rgba(0,0,0,.5)", zIndex:1000, display:"flex", alignItems:"center", justifyContent:"center", padding:20 };
export const MSG_COLORS = {
  success:{ bg:C.cream, color:C.navy, border:C.creamLine },
  warn:   { bg:C.panel, color:C.sub, border:C.line },
  error:  { bg:C.dangerBg, color:C.danger, border:C.dangerLine },
};
export const btn = (on, color=C.navy) => ({
  padding:"8px 14px", borderRadius:8, border:"none", cursor:"pointer", fontSize:13, fontWeight:600,
  background:on ? color : C.line, color:on ? C.white : C.sub,
});
export const stepBtn = { ...btn(false), padding:"2px 12px", fontSize:16, lineHeight:"24px" };   // −と＋のボタン
export const markBtnStyle = (m, sel) => ({
  padding:"5px 10px", borderRadius:6, fontWeight:700, fontSize:14, cursor:"pointer", minWidth:34, textAlign:"center",
  border:`2px solid ${sel ? MARK_COLOR[m] : C.line}`,
  background:sel ? MARK_BG[m] : C.panel, color:sel ? MARK_COLOR[m] : C.disabled,
});
export const tabStyle = on => ({
  flex:1, padding:"11px 0", border:"none", cursor:"pointer", fontSize:13, fontWeight:600, background:"transparent",
  borderBottom:`3px solid ${on ? C.navy : "transparent"}`,
  color:on ? C.navy : C.faint,
});

export const MARK_COLOR = { "◎":C.goldText,"○":C.navy };
export const MARK_BG    = { "◎":C.goldSoft,"○":C.navySoft };

export const TIER_STYLE = {
  "松":    { color:C.white, background:C.goldFill },
  "竹":    { color:C.white, background:C.navy },
  "梅":    { color:C.navy, background:C.navySoft },
  "元割れ": { color:C.dangerDark, background:C.dangerSoft },
};
