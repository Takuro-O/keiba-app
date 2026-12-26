// 手で直した買い目の固定。画面に依存しない純粋な関数（テストは pins.test.js）
// pins: { 券種: { sig:固定したときの条件, rows:[{ nums:[馬番], stake }] } }

const numsOf = combo => combo.map(h => h.num);

/** いま表示している内容の写し */
export function snapshot(plans, sigOf) {
  const out = {};
  for (const pl of plans) out[pl.btId] = { sig:sigOf(pl.btId), rows:pl.combos.map((c, i) => ({ nums:numsOf(c), stake:pl.stakes[i] })) };
  return out;
}

/** 固定した内容を、表示用の形に戻す。条件が変わったか、馬がいなくなっていれば null */
export function restore(pins, btId, sig, active) {
  const pin = pins[btId];
  if (!pin || pin.sig !== sig) return null;
  const combos = pin.rows.map(r => r.nums.map(n => active.find(h => h.num === n)));
  if (!combos.every(c => c.every(Boolean))) return null;
  return { btId, combos, stakes:pin.rows.map(r => r.stake) };
}

/** 条件が変わった券種の固定を捨てる。変化がなければ、同じオブジェクトを返す */
export function prune(pins, sigOf) {
  const keep = Object.fromEntries(Object.entries(pins).filter(([id, pin]) => pin.sig === sigOf(id)));
  return Object.keys(keep).length === Object.keys(pins).length ? pins : keep;
}
