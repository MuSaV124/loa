export const STAT_NAMES = ['치명','특화','신속','기량'];
export const PET_POINTS = 160;
const numeric = v => typeof v === 'number' ? v : typeof v === 'string' && /^\d+(,\d{3})*$/.test(v) ? Number(v.replaceAll(',','')) : NaN;
const snapshots = new WeakMap();

// The profile only reports totals. Estimate the source for switching pets,
// never modify those totals based on the estimate alone.
export function petProfile(data) {
  const stats = data.profile?.Stats, allocation = data.arkPassive?.Stats;
  if (data.part2?.legacy || !Array.isArray(stats) || !Array.isArray(allocation)) return null;
  const points = STAT_NAMES.map(n => numeric(allocation.find(s => s?.Name === n)?.Point));
  const values = STAT_NAMES.map(n => numeric(stats.find(s => s?.Type === n)?.Value));
  if (!points.every(p => Number.isInteger(p) && p>=0 && p<=16) ||
      points.reduce((a,b)=>a+b,0)!==32 || !values.every(Number.isSafeInteger)) return null;
  const residual = values.map((v,i) => v - 100*points[i]);
  if (residual.some(v => v<0)) return null;
  const possible = STAT_NAMES.filter((_,i) => residual[i]>=PET_POINTS);
  // The observed non-pet residual is below one point of allocation.
  const clear = residual.every(v => v<100 || (v>=PET_POINTS && v<PET_POINTS+100));
  const source = clear && possible.length<=1 ? possible[0] ?? '' : null;
  return {possible,source,values,points};
}

// Settings are scoped to this specific character lookup. Refreshing the API
// snapshot must also discard overrides for the previous loadout.
export function petSettings(data) {
  return snapshots.get(data) ?? {from:petProfile(data)?.source ?? null, to:null, mainPct:1, attackPct:1};
}

export function setPetSettings(data, options) {
  const profile = petProfile(data);
  const {from,to,mainPct,attackPct} = options;
  if (!profile || !(from==='' || profile.possible.includes(from) || (from===null && to===null)) ||
      !(to===null || to==='' || STAT_NAMES.includes(to)) ||
      ![0,.4,.7,1].includes(mainPct) || ![0,.4,.7,1].includes(attackPct)) return false;
  snapshots.set(data,{from,to,mainPct,attackPct});
  return true;
}

export function petDelta({from,to}) {
  return STAT_NAMES.map(n => from==null || to==null ? 0 : PET_POINTS*(Number(n===to)-Number(n===from)));
}
