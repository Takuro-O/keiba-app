import { useState, useMemo, useCallback, useEffect } from "react";
import { C, btn, tabStyle } from "./theme.js";
import { makeHorses } from "./bets.js";
import { activeHorses, setHorse, toggleHorseMark, importHorses, shownCount } from "./horses.js";
import { addSet, applyFix, estimateFor, changeStake, removeBet } from "./saved.js";
import { loadState, saveState, clearState, restoreState } from "./storage.js";
import { namesOf, sameRace } from "./races.js";
import HorseInputTab from "./components/HorseInputTab.jsx";
import PlannerTab from "./components/PlannerTab.jsx";
import SavedTab from "./components/SavedTab.jsx";

/* ================================================================
   KeibaApp — メイン
================================================================ */
const INITIAL = restoreState(loadState());   // 保存の読み書きは storage.js

export default function KeibaApp() {
  const [raceName,      setRaceName]      = useState(INITIAL.raceName);
  const [oddsTime,      setOddsTime]      = useState(INITIAL.oddsTime);
  const [count,         setCount]         = useState(INITIAL.count);
  const [horses,        setHorses]        = useState(INITIAL.horses);
  const [screen,        setScreen]        = useState(INITIAL.screen);
  const [saved,         setSaved]         = useState(INITIAL.saved);
  const [patternBudget, setPatternBudget] = useState(INITIAL.patternBudget);   // 合計予算
  const [runBudget,     setRunBudget]     = useState(null);   // 今回使う額。null は残りを自動で使う

  // 変更のたびに端末へ自動保存
  useEffect(() => {
    saveState({ raceName, count, horses, screen, patternBudget, oddsTime, saved });
  }, [raceName, count, horses, screen, patternBudget, oddsTime, saved]);

  const resetAll = useCallback(() => {
    clearState();
    setRaceName(""); setOddsTime(null); setCount(18); setHorses(makeHorses()); setSaved([]);
    setPatternBudget("1000"); setRunBudget(null);
  }, []);

  // 馬の入力・印・取り込み。中身は horses.js
  const active        = useMemo(() => activeHorses(horses, count), [horses, count]);
  const setHorseField = useCallback((i, field, val) => setHorses(prev => setHorse(prev, i, field, val)), []);
  const toggleMark    = useCallback((i, mark) => setHorses(prev => toggleHorseMark(prev, i, mark, Date.now())), []);
  const importRace    = useCallback(parsed => {
    // 別の出馬表なら、前のレース名を残さない
    if (!sameRace(namesOf(horses), namesOf(parsed.horses))) setRaceName("");
    setHorses(prev => importHorses(prev, parsed));
    setCount(shownCount(parsed.maxNum));
    setOddsTime(Date.now());
  }, [horses]);

  // 保存した買い目の操作。中身は saved.js
  const saveSet = (list, axes) => {
    setRunBudget(null);
    setScreen("saved");
    setSaved(prev => addSet(prev, { id:Date.now(), race:raceName, axes, list, runners:namesOf(horses) }));
  };
  const clearSaved       = () => setSaved([]);
  const applySavedFix    = (key, remove, add) => setSaved(prev => applyFix(prev, key, remove, add));
  const estimateSavedFix = (key, add) => estimateFor(saved, { raceName, active }, key, add);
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
        {screen==="saved" && <SavedTab saved={saved} onApply={applySavedFix} estimateFor={estimateSavedFix} onClear={clearSaved} onAmount={changeSavedStake} onRemoveBet={removeSavedBet} total={Number(patternBudget) || 0} onNext={() => setScreen("input")} />}
        {screen==="ai" && (
          <PlannerTab active={active} raceName={raceName} saved={saved} onSave={saveSet} runBudget={runBudget} setRunBudget={setRunBudget}
            patternBudget={patternBudget} setPatternBudget={setPatternBudget}
            
          />
        )}
      </main>
    </div>
  );
}
