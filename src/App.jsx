import { useState, useMemo, useCallback, useEffect } from "react";
import { C, btn, tabStyle } from "./theme.js";
import { makeHorses } from "./bets.js";
import { restoreHorses, activeHorses, setHorse, toggleHorseMark, importHorses, shownCount } from "./horses.js";
import { addSet, applyFix, estimateFor, changeStake, removeBet } from "./saved.js";
import HorseInputTab from "./components/HorseInputTab.jsx";
import PatternTab from "./components/PlannerTab.jsx";
import SavedSets from "./components/SavedTab.jsx";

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
  const [count,         setCount]         = useState(SAVED?.oddsTime ? SAVED.count : 18);   // 表示する馬番の数
  const [horses,        setHorses]        = useState(() => restoreHorses(SAVED?.horses));
  const [screen,        setScreen]        = useState({ ai:"ai", saved:"saved", bets:"saved" }[SAVED?.screen] ?? "input");
  const [saved,         setSaved]         = useState(SAVED?.saved ?? []);
  const [patternBudget, setPatternBudget] = useState(SAVED?.patternBudget ?? "1000");   // 合計予算
  const [runBudget,     setRunBudget]     = useState(null);   // 今回使う額。null は残りを自動で使う

  // 変更のたびに端末へ自動保存（Setは配列に変換）
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        raceName, count, horses,
        screen, patternBudget, oddsTime, saved,
      }));
    } catch { /* 容量超過・プライベートモード等は無視 */ }
  }, [raceName, count, horses, screen,
      patternBudget, oddsTime, saved]);

  const resetAll = useCallback(() => {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* noop */ }
    setRaceName(""); setOddsTime(null); setCount(18); setHorses(makeHorses()); setSaved([]);
    setPatternBudget("1000"); setRunBudget(null);
  }, []);

  // 馬の入力・印・取り込み。中身は horses.js
  const active        = useMemo(() => activeHorses(horses, count), [horses, count]);
  const setHorseField = useCallback((i, field, val) => setHorses(prev => setHorse(prev, i, field, val)), []);
  const toggleMark    = useCallback((i, mark) => setHorses(prev => toggleHorseMark(prev, i, mark, Date.now())), []);
  const importRace    = useCallback(parsed => {
    setHorses(prev => importHorses(prev, parsed));
    setCount(shownCount(parsed.maxNum));
    setOddsTime(Date.now());
  }, []);

  // 保存した買い目の操作。中身は saved.js
  const saveSet = (list, axes) => {
    setRunBudget(null);
    setScreen("saved");
    setSaved(prev => addSet(prev, { id:Date.now(), race:raceName, axes, list }));
  };
  const clearSaved       = () => setSaved([]);
  const applySavedFix    = (race, remove, add) => setSaved(prev => applyFix(prev, race, remove, add));
  const estimateSavedFix = (race, add) => estimateFor(saved, { raceName, active }, race, add);
  const changeSavedStake = (id, j, d) => setSaved(prev => changeStake(prev, id, j, d));
  const removeSavedBet   = (id, j) => setSaved(prev => removeBet(prev, id, j));

  const TABS = [
    { id:"input",   label:"馬入力" },
    { id:"ai",      label:"買い目を作る" },
    { id:"saved",   label:`保存${saved.length ? ` ${saved.reduce((n, x) => n + x.bets.length, 0)}点` : ""}` },
  ];

  return (
    <div style={{ fontFamily:"system-ui,sans-serif", fontVariantNumeric:"tabular-nums", maxWidth:680, margin:"0 auto", padding:12, background:C.bg, minHeight:"100vh" }}>
      <header>
        <div style={{ background:C.navy, color:C.white, borderRadius:10, padding:"16px 20px", marginBottom:12, borderBottom:`3px solid ${C.gold}` }}>
          <div style={{ fontFamily:"Georgia,'Times New Roman',serif", fontSize:22, letterSpacing:"0.08em" }}>KAIME <span style={{ color:C.goldLight }}>Lab</span></div>
          {raceName && <div style={{ fontSize:12, opacity:0.75 }}>{raceName}</div>}
        </div>
      </header>
      <nav aria-label="タブ">
        <div style={{ display:"flex", background:C.white, borderRadius:12, marginBottom:12, overflow:"hidden", boxShadow:"0 1px 4px rgba(0,0,0,.08)" }} role="tablist">
          {TABS.map(t => (
            <button key={t.id} role="tab" aria-selected={screen===t.id}
              style={{ ...tabStyle(screen===t.id), position:"relative", whiteSpace:"nowrap", fontSize:12, padding:"11px 0" }} onClick={() => setScreen(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
      <main>
        {screen==="input" && (
          <>
            <HorseInputTab
              horses={horses} count={count} raceName={raceName}
              setRaceName={setRaceName}
              setHorseField={setHorseField} toggleMark={toggleMark} onReset={resetAll}
              onImport={importRace} oddsTime={oddsTime}
            />
            <button style={{ ...btn(true), width:"100%", padding:"13px 0", fontSize:15, borderRadius:12 }}
              onClick={() => setScreen("ai")}>買い目を作る →</button>
          </>
        )}
        {screen==="saved" && <SavedSets saved={saved} onApply={applySavedFix} estimateFor={estimateSavedFix} onClear={clearSaved} onAmount={changeSavedStake} onRemoveBet={removeSavedBet} total={Number(patternBudget) || 0} onNext={() => setScreen("input")} />}
        {screen==="ai" && (
          <PatternTab active={active} raceName={raceName} saved={saved} onSave={saveSet} runBudget={runBudget} setRunBudget={setRunBudget}
            patternBudget={patternBudget} setPatternBudget={setPatternBudget}
            
          />
        )}
      </main>
    </div>
  );
}
