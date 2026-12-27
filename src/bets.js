// 馬券の種類と、買い目の小さな道具


export const fmt        = n => Math.floor(Number(n)).toLocaleString();
// ◎は軸（2頭まで）/ ○は相手に入れたい馬（何頭でも）
export const MARKS      = ["◎", "○"];
export const BET_TYPES = [
  { id:"tansho",     name:"単勝",   legs:1, ordered:false },
  { id:"umaren",     name:"馬連",   legs:2, ordered:false },
  { id:"umatan",     name:"馬単",   legs:2, ordered:true  },
  { id:"wide",       name:"ワイド", legs:2, ordered:false },
  { id:"sanrenpuku", name:"三連複", legs:3, ordered:false },
  { id:"sanrentan",  name:"三連単", legs:3, ordered:true  },
];
// 単勝は馬ごとのオッズをそのまま使う。他の券種は、単勝オッズからの推定（目安）
export function comboOdds(combo, btId, model) {
  if (btId === "tansho") return Number(combo[0]?.odds) || null;
  return model?.(combo, btId)?.mid ?? null;
}

export const makeHorses = () =>
  Array.from({ length:18 }, (_, i) => ({ num:i+1, name:"", odds:"", mark:"" }));
export const betTypeOf   = b => BET_TYPES.find(x => x.id === b.btId) || BET_TYPES[1];
export const betNums     = b => b.combo.map(h => h.num).join(betTypeOf(b).ordered ? "→" : "-");
export const sumStake    = list => list.reduce((s, b) => s + (Number(b.stake) || 0), 0);
export const forCheck = b => ({ btId:b.btId, nums:b.combo.map(h => h.num), stake:Number(b.stake), odds:b.odds });
export const typeName   = id => BET_TYPES.find(b => b.id === id).name;
// 買い目の馬番と馬名の書き方。順番のある券種は → でつなぐ
const isOrdered         = id => BET_TYPES.find(b => b.id === id)?.ordered;
export const comboNums  = (combo, id) => combo.map(h => h.num).join(isOrdered(id) ? "→" : "-");
export const comboNames = (combo, id) => combo.map(h => h.name || `${h.num}番`).join(isOrdered(id) ? "→" : "・");
