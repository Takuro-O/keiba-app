// 保存した買い目を、買うときの方式（通常・ながし・ボックス・フォーメーション）にまとめる。
// 買っていない組み合わせは足さない。1回の申し込みは全点同じ金額なので、金額ごとに分ける
const LEGS = { tansho:1, wide:2, umaren:2, umatan:2, sanrenpuku:3, sanrentan:3 };
const ORDERED = { umatan:true, sanrentan:true };
const sorted = ns => [...ns].sort((a, b) => a - b);
const keyOf = (btId, nums) => (ORDERED[btId] ? nums : sorted(nums)).join("-");

/** 列ごとの馬（cols）から作られる組み合わせのキー */
export function expand(btId, cols) {
  const out = new Set();
  const rec = cur => {
    if (cur.length === cols.length) { out.add(keyOf(btId, cur)); return; }
    for (const n of cols[cur.length]) if (!cur.includes(n)) rec([...cur, n]);
  };
  rec([]);
  return out;
}

// 種になる1点から、残っている買い目の範囲で列を広げていく。box は全列に同じ馬を足す
function grow(btId, seed, horses, left, box, first) {
  let cols = box ? seed.map(() => sorted(seed)) : seed.map(n => [n]);
  const order = seed.map((_, i) => (i + first) % seed.length);
  const fits = next => {
    const keys = expand(btId, next);
    return keys.size > expand(btId, cols).size && [...keys].every(k => left.has(k));
  };
  // 表裏（1着と2着の入れ替えなど）は2列を同時に足さないと広がらないので、2列の追加も試す
  const addTo = (base, i, h) => base.map((c, j) => (j === i && !c.includes(h) ? sorted([...c, h]) : c));
  for (let moved = true; moved;) {
    moved = false;
    for (const i of box ? [0] : order) for (const h of horses) {
      if (cols[i].includes(h)) continue;
      const next = cols.map((c, j) => (box || j === i ? sorted([...c, h]) : c));
      if (fits(next)) { cols = next; moved = true; }
    }
    if (moved || box) continue;
    for (const i of order) for (const j of order) for (const g of horses) for (const h of horses) {
      if (moved || i >= j) continue;
      const next = addTo(addTo(cols, i, g), j, h);
      if (fits(next)) { cols = next; moved = true; }
    }
  }
  return cols;
}

// 列の形から、呼び方と書き方を決める
function describe(btId, cols) {
  const same = (a, b) => a.join() === b.join();
  const list = a => a.join("・");
  if (cols.every(c => c.length === 1)) return { way:"通常", detail:cols.map(c => c[0]).join(ORDERED[btId] ? "→" : "-") };
  if (cols.every(c => same(c, cols[0]))) return { way:"ボックス", detail:list(cols[0]) };
  const fixed = cols.map((c, i) => (c.length === 1 ? i : -1)).filter(i => i >= 0);
  const rest = cols.filter(c => c.length > 1);
  const axis = fixed.map(i => cols[i][0]);
  if (fixed.length && rest.every(c => same(c, rest[0])) && !axis.some(a => rest[0].includes(a))) {
    if (!ORDERED[btId]) return { way:"ながし", detail:`軸 ${list(axis)} － 相手 ${list(rest[0])}` };
    return { way:`${fixed.map(i => i + 1).join("・")}着ながし`, detail:`軸 ${axis.join("→")} － 相手 ${list(rest[0])}` };
  }
  const name = ORDERED[btId] ? i => `${i + 1}着` : i => `${i + 1}頭目`;
  return { way:"フォーメーション", detail:cols.map((c, i) => `${name(i)} ${list(c)}`).join(" ／ ") };
}

/** bets: [{ btId, nums, stake }] → [{ btId, way, detail, cols, points, stake }] */
export function buyingGuide(bets) {
  const merged = new Map();   // 同じ買い目は金額を足す
  for (const b of bets) {
    const k = `${b.btId}:${keyOf(b.btId, b.nums)}`;
    const cur = merged.get(k);
    if (cur) cur.stake += b.stake; else merged.set(k, { ...b });
  }
  const groups = new Map();
  for (const b of merged.values()) {
    const g = `${b.btId}:${b.stake}`;
    groups.set(g, [...(groups.get(g) || []), b]);
  }
  const out = [];
  for (const list of groups.values()) {
    const { btId, stake } = list[0];
    const left = new Map(list.map(b => [keyOf(btId, b.nums), b.nums]));
    const horses = sorted([...new Set(list.flatMap(b => b.nums))]);
    while (left.size) {
      let best = null, size = 0;
      for (const nums of left.values()) {
        const tries = [grow(btId, nums, horses, left, true, 0)];
        for (let first = 0; first < LEGS[btId]; first++) tries.push(grow(btId, nums, horses, left, false, first));
        for (const cols of tries) {
          const keys = expand(btId, cols);
          // ボックスの種が買い目の範囲外なら使わない
          if (keys.size > size && [...keys].every(k => left.has(k))) { best = cols; size = keys.size; }
        }
      }
      // 1点だけなら、元の並びのまま「通常」にする
      if (size === 1) best = left.get([...expand(btId, best)][0]).map(n => [n]);
      expand(btId, best).forEach(k => left.delete(k));
      out.push({ btId, ...describe(btId, best), cols:best, points:size, stake });
    }
  }
  return out;
}
