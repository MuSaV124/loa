import { phaseRule, phaseCost } from './upgrade.js';

// Each line is type * 5 + grade. Keep low and middle distinct for actual equipment.
const types = [.885, .07, .045]; // other, damage, power
const grades = [.32, .28, .24, .105, .055];
const gradeNames = ['최하','하','중','상','최상'];
const lines = types.flatMap(t => grades.map(g => t*g));
export const scrollTargets = [
  {phase:9, text:'위력 최상 + 피해 상 + 피해 상', required:[14,8,8]},
  {phase:8, text:'위력 최상 + 위력 최상', required:[14,14]},
  {phase:7, text:'위력 상 + 피해 상 + 피해 상', required:[13,8,8]},
  {phase:5, text:'위력 최상 + 위력 하', required:[14,11]},
  {phase:3, text:'위력 상 + 위력 하', required:[13,11]},
];

// Assign the most restrictive power requirements first. A power line can
// replace damage only when it has sufficient grade and has not been used.
function matches(required, roll) {
  let used = 0;
  for (const need of required) {
    let pick = -1;
    for (let i=0;i<roll.length;i++) {
      const x = roll[i];
      if (used & (1<<i) || x < need || x%5 < need%5) continue;
      if (pick < 0 || x%5 < roll[pick]%5) pick = i;
    }
    if (pick < 0) return false;
    used |= 1<<pick;
  }
  return true;
}

function skillLines(effects, ranks) {
  if (effects?.length !== 3 || ranks?.length !== 3) return null;
  const result = [];
  for (const [i,line] of effects.entries()) {
    const type = line.match(/^스킬\s*(위력|피해)/)?.[1];
    if (!type) continue;
    const grade = gradeNames.indexOf(ranks[i]);
    if (grade < 0) return null;
    if (grade > 0) result.push((type === '위력' ? 10 : 5) + grade);
  }
  return result.sort((a,b)=>b-a);
}

// Index 0..3 = success with k rerolls, 4..7 = failure with k rerolls.
// A reroll changes only one type OR one grade. Maximize the chance of
// success per injection, stopping when no rerolls can lead to success.
const distributions = new Map();
export function outcomes(rank, rerolls) {
  if (!Number.isInteger(rank) || rank < 1 || rank > 5 || ![0,1,2,3].includes(rerolls)) throw RangeError();
  return distributionFor(scrollTargets[rank-1].required,rerolls);
}

function distributionFor(required,rerolls) {
  const key = required.join(',') + ':' + rerolls;
  if (distributions.has(key)) return distributions.get(key);
  const memo = new Map();
  function solve(roll, left) {
    roll.sort((a,b)=>a-b);
    const id = roll.reduce((id,x)=>id*15+x,left);
    if (memo.has(id)) return memo.get(id);
    let best = new Float64Array(8), chance = 0, controllers = 0;
    if (matches(required,roll)) best[0] = 1;
    else {
      best[4] = 1;
      if (left) for (let i=0;i<3;i++) {
        if (roll[i] === roll[i-1]) continue;
        for (const probabilities of [types,grades]) {
          const distribution = new Float64Array(8);
          probabilities.forEach((weight,j)=>{
            const next = [...roll];
            next[i] = probabilities === types ? j*5 + roll[i]%5 : roll[i]-roll[i]%5+j;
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
  return jointEstimate(dist, start, scrollTargets[rank-1].phase, rerolls);
}

function jointEstimate(dist, start, goal, rerolls) {
  const probability = dist[0]+dist[1]+dist[2]+dist[3];
  // E[total rerolls] = E[rerolls on this injection] + P(failure) * E[total rerolls].
  // Once a match is saved we inject without additional rerolls until the phase is met.
  const conversions = dist.reduce((sum,v,i)=>sum+v*(i%4),0)/probability;
  const missing = Array(4).fill(1/probability);
  const saved = Array(4).fill(0);
  for (let level=goal-1;level>=start;level--) {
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

// "recreate" starts empty at phase 1. Other modes measure remaining work,
// preserving the equipped roll when it already qualifies for the target.
export function equipmentEstimate(item, ranks, mode, rerolls=0) {
  const start = item?.phase;
  if (!Number.isInteger(start) || start < 1 || start > 11) return {reason:'위상 미확인'};
  if (![0,1,2,3].includes(rerolls)) throw RangeError();
  const phaseOnly = goal => {
    let attempts = 0;
    for (let i=start;i<goal;i++) attempts += phaseCost(i,false).attempts;
    return {attempts, conversions:0, goal:Math.max(start,goal)};
  };
  if (mode === 'next') return phaseOnly(Math.min(start+1,11));
  const current = skillLines(item.infusionEffects, ranks);
  if (!current) return {reason:'옵션 등급 미확인'};
  if (mode === 'recreate') {
    if (!current.length) return {reason:'대상 옵션 없음'};
    const text = current.map(x=>(x>=10?'위력 ':'피해 ')+gradeNames[x%5]).join(' · ');
    return { ...jointEstimate(distributionFor(current,rerolls),1,start,rerolls), goal:start, text };
  }
  if (!Number.isInteger(mode) || mode<1 || mode>5) throw RangeError();
  const {required,phase} = scrollTargets[mode-1];
  if (matches(required,current)) return {...phaseOnly(phase), text:'옵션 충족'};
  return {...scrollEstimate(mode,start,rerolls), goal:Math.max(start,phase), text:'옵션 필요'};
}
