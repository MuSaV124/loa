import { phaseRule } from './upgrade.js';

// KR 2026-12-23. One line = (type, grade). Combine grades with identical
// eligibility. The displayed lowest-grade third line is not required.
export const scrollTargets = [
  {phase:9, text:'위력 최상 + 피해 상 + 피해 상'},
  {phase:8, text:'위력 최상 + 위력 최상'},
  {phase:7, text:'위력 상 + 피해 상 + 피해 상'},
  {phase:5, text:'위력 최상 + 위력 하 + 피해 최하'},
  {phase:3, text:'위력 상 + 위력 하 + 피해 최하'},
];
const types = [.885, .07, .045]; // other, skill damage, skill power
const grades = [.32, .52, .105, .055]; // lowest, low/mid, high, highest
const lines = types.flatMap(t => grades.map(g => t*g));
function matches(rank, roll) {
  let best = 0, high = 0, usable = 0, attacks = 0;
  for (const x of roll) {
    if (x >= 4 && x%4 >= 2) attacks++;
    if (x >= 9) usable++;
    if (x >= 10) high++;
    if (x === 11) best++;
  }
  switch (rank) {
    case 1: return best >= 1 && attacks === 3;
    case 2: return best >= 2;
    case 3: return high >= 1 && attacks === 3;
    case 4: return best >= 1 && usable >= 2;
    case 5: return high >= 1 && usable >= 2;
  }
}

// Index 0..3 = success with k rerolls, 4..7 = failure with k rerolls.
// A reroll changes only one type OR one grade. Maximize the chance of
// success per injection, stopping when no rerolls can lead to success.
const distributions = new Map();
export function outcomes(rank, rerolls) {
  if (!Number.isInteger(rank) || rank < 1 || rank > 5 || ![0,1,2,3].includes(rerolls)) throw RangeError();
  const key = rank*4 + rerolls;
  if (distributions.has(key)) return distributions.get(key);
  const memo = new Map();
  function solve(roll, left) {
    roll.sort((a,b)=>a-b);
    const id = roll.reduce((id,x)=>id*12+x,left);
    if (memo.has(id)) return memo.get(id);
    let best = new Float64Array(8), chance = 0, controllers = 0;
    if (matches(rank,roll)) best[0] = 1;
    else {
      best[4] = 1;
      if (left) for (let i=0;i<3;i++) {
        if (roll[i] === roll[i-1]) continue;
        for (const probabilities of [types,grades]) {
          const distribution = new Float64Array(8);
          probabilities.forEach((weight,j)=>{
            const next = [...roll];
            next[i] = probabilities === types ? j*4 + roll[i]%4 : roll[i]-roll[i]%4+j;
            const result = solve(next,left-1);
            for (let k=0;k<left;k++) {
              distribution[k+1] += weight*result[k];
              distribution[k+5] += weight*result[k+4];
            }
          });
          const p = distribution[1]+distribution[2]+distribution[3];
          // Equal success odds can require different numbers of rerolls.
          const uses = distribution.reduce((sum,v,n)=>sum+v*(n%4),0);
          if (p > chance + 1e-14 || (Math.abs(p-chance) <= 1e-14 && uses < controllers)) {
            best = distribution;
            chance = p;
            controllers = uses;
          }
        }
      }
    }
    memo.set(id,best);
    return best;
  }
  const total = Array(8).fill(0);
  lines.forEach((a,i)=>lines.forEach((b,j)=>lines.forEach((c,k)=>{
    solve([i,j,k],rerolls).forEach((v,n)=>{ total[n]+=a*b*c*v; });
  })));
  distributions.set(key,Object.freeze(total));
  return total;
}

// Work backwards in 1/4 injection XP units. Every action advances at
// least one unit, and instant success wipes the remaining XP. Keep a
// saved match while finishing the phase by ordinary injections.
export function scrollEstimate(rank, start=1, rerolls=0) {
  if (!Number.isInteger(start) || start<1 || start>11) throw RangeError();
  const dist = outcomes(rank,rerolls);
  const probability = dist[0]+dist[1]+dist[2]+dist[3];
  // E[total rerolls] = E[rerolls on this injection] + P(failure) * E[total rerolls].
  // Once a match is saved we inject without additional rerolls until the phase is met.
  const conversions = dist.reduce((sum,v,i)=>sum+v*(i%4),0)/probability;
  const missing = Array(4).fill(1/probability);
  const saved = Array(4).fill(0);
  for (let level=scrollTargets[rank-1].phase-1;level>=start;level--) {
    const {p,rerollP,units} = phaseRule(level);
    // Each table stores the expected remaining injections before k
    // conversions. Crossing a phase retains the conversions still pending.
    const makeTable = () => Array.from({length:4},()=>new Float64Array(units));
    const fail = makeTable(), hit = makeTable();
    for (let x=units-1;x>=0;x--) {
      const inject = (arr,k,base) => p*base[k] + (1-p)*(arr[k][x+4] ?? base[k]);
      hit[0][x] = 1 + inject(hit,0,saved);
      let count = 1;
      for (let k=0;k<=rerolls;k++) {
        count += dist[k]*inject(hit,k,saved) + dist[k+4]*inject(fail,k,missing);
      }
      fail[0][x] = count;
      const convert = (arr,k,base) => rerollP*base[k] + (1-rerollP)*(arr[k][x+1] ?? base[k]);
      for (let k=1;k<=rerolls;k++) {
        fail[k][x] = convert(fail,k-1,missing);
        hit[k][x] = convert(hit,k-1,saved);
      }
    }
    for (let k=0;k<=rerolls;k++) {
      saved[k] = hit[k][0];
      missing[k] = fail[k][0];
    }
  }
  return {probability, conversions, attempts:missing[0], phaseOnly:saved[0], optionOnly:1/probability};
}
