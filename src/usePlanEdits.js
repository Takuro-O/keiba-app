// 自動で作った買い目に、手で直した内容を重ねる。
// 手で変えたら、その時点の全部の買い目と金額を固定する（ほかの買い目が自動の内容に戻らないように）
import { useState, useEffect } from "react";
import { MIX_TYPES } from "./logic.js";
import { snapshot, restore, prune } from "./pins.js";

export function usePlanEdits({ planned, types, active, sigOf }) {
  const [pins, setPins] = useState({});

  const plans = MIX_TYPES.filter(t => types.includes(t.id))
    .map(t => restore(pins, t.id, sigOf(t.id), active) || planned?.plans.find(x => x.btId === t.id)).filter(Boolean);
  const result = plans.length ? {
    plans,
    skipped: (planned?.skipped || []).filter(x => !plans.some(pl => pl.btId === x.btId)),
    total: plans.reduce((a, pl) => a + pl.stakes.reduce((x, y) => x + y, 0), 0),
  } : null;

  // 条件が変わって無効になった固定は捨てる（戻しても復活させない）
  const conditions = MIX_TYPES.map(t => sigOf(t.id)).join("/");
  useEffect(() => { setPins(v => prune(v, sigOf)); }, [conditions]);

  // いまの内容を固定して、1つの券種の行を書き換える
  const change = (btId, update) => {
    const next = snapshot(plans, sigOf);
    next[btId] = { sig:sigOf(btId), rows:update(next[btId]?.rows ?? []) };
    setPins(next);
  };

  return {
    result,
    isPinned: id => !!restore(pins, id, sigOf(id), active),
    editRow:  (btId, j, patch) => change(btId, rows => rows.map((r, i) => (i === j ? { ...r, ...patch } : r))),
    addRow:   (btId, row) => change(btId, rows => [...rows, row]),
    removeLastRow: btId => change(btId, rows => rows.slice(0, -1)),
    unpin:    id => setPins(v => { const n = { ...v }; delete n[id]; return n; }),
  };
}
