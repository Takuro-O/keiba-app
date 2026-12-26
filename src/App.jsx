import { useState, useMemo, useCallback, useEffect } from "react";
import { C, btn, tabStyle } from "./theme.js";
import { makeOddsModel } from "./oddsModel.js";
import { makeHorses } from "./bets.js";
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
  const [horses,        setHorses]        = useState(() => Array.isArray(SAVED?.horses) && SAVED.horses.length === 18 ? SAVED.horses.map(h => h.mark && h.mark !== "◎" ? { ...h, mark:"○" } : h) : makeHorses());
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

  // 出走馬。取消馬と、何も入力していない行は除く
  const active   = useMemo(() => horses.slice(0, count).filter(h => !h.scratched && (h.name || h.odds || h.mark)), [horses, count]);
  const setHorseField = useCallback((i, field, val) => {
    setHorses(prev => { const n=[...prev]; n[i]={...n[i],[field]:val}; return n; });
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
  }, []);

  const saveSet   = (list, axes) => { setRunBudget(null); setScreen("saved"); setSaved(prev => [...prev, {
    id: Date.now(), race: raceName, axes,
    bets: list.map(b => ({ btId:b.btId, stake:Number(b.stake), odds:b.odds, combo:b.combo.map(h => ({ num:h.num, name:h.name })) })),
  }]); };
  const clearSaved = () => setSaved([]);
  // 指摘の直し方を反映する。番号は、そのレースの保存分を順に並べたもの
  const applyFix = (race, remove, add) => setSaved(prev => {
    let n = 0;
    return prev.map(x => {
      if (x.race !== race) return x;
      const bets = x.bets.flatMap(b => {
        const i = n++;
        if (!remove.includes(i)) return [b];
        if (!add || i !== remove[0]) return [];
        const combo = add.nums.map(num => ({ num, name:x.bets.flatMap(y => y.combo).find(h => h.num === num)?.name ?? "" }));
        return [{ btId:add.btId, stake:add.stake, odds:add.odds, combo }];
      });
      return { ...x, bets };
    }).filter(x => x.bets.length > 0);
  });
  // 置き換え先の目安オッズ。いま取り込んでいるレースの馬と一致するときだけ出す
  const estimateFor = (race, add) => {
    if (race !== raceName) return null;
    const names = new Map(saved.filter(x => x.race === race).flatMap(x => x.bets.flatMap(b => b.combo)).map(h => [h.num, h.name]));
    const combo = add.nums.map(n => active.find(h => h.num === n && h.name === names.get(n)));
    if (!combo.every(Boolean)) return null;
    return makeOddsModel(active)?.(combo, add.btId)?.mid ?? null;
  };
  const changeSavedStake = (id, j, d) => setSaved(prev => prev.map(x => x.id !== id ? x
    : { ...x, bets:x.bets.map((b, i) => i === j ? { ...b, stake:Math.max(100, b.stake + d) } : b) }));
  // 最後の1点を消したら、その保存ごとなくす
  const removeSavedBet = (id, j) => setSaved(prev => prev
    .map(x => x.id !== id ? x : { ...x, bets:x.bets.filter((_, i) => i !== j) })
    .filter(x => x.bets.length > 0));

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
        {screen==="saved" && <SavedSets saved={saved} onApply={applyFix} estimateFor={estimateFor} onClear={clearSaved} onAmount={changeSavedStake} onRemoveBet={removeSavedBet} total={Number(patternBudget) || 0} onNext={() => setScreen("input")} />}
        {screen==="ai" && (
          <PatternTab active={active} raceName={raceName} saved={saved} onSave={saveSet} runBudget={runBudget} setRunBudget={setRunBudget}
            patternBudget={patternBudget} setPatternBudget={setPatternBudget}
            
          />
        )}
      </main>
    </div>
  );
}
