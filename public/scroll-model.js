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

function optionStats(dist) {
  const probability = dist[0]+dist[1]+dist[2]+dist[3];
  // E[total rerolls] = E[rerolls on this injection] + P(failure) * E[total rerolls].
  // Once a match is saved we inject without additional rerolls until the phase is met.
  const conversions = dist.reduce((sum,v,i)=>sum+v*(i%4),0)/probability;
  return {probability, conversions, attempts:1/probability};
}

function jointEstimate(dist, start, goal, rerolls) {
  const {probability, conversions, attempts:optionOnly} = optionStats(dist);
  const missing = Array(4).fill(optionOnly);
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
  return {probability, conversions, attempts:missing[0], phaseOnly:saved[0], optionOnly};
}

// A character's saved option grade and the slot's phase are independent
// targets. Only the scroll market asks for both in the same run.
export function optionEstimate(item, ranks, mode, rerolls=0) {
  if (![0,1,2,3].includes(rerolls)) throw RangeError();
  const current = skillLines(item?.infusionEffects, ranks);
  if (!current) return {reason:'옵션 등급 미확인'};
  const text = current.map(x=>(x>=10?'위력 ':'피해 ')+gradeNames[x%5]).join(' · ');
  if (mode==='recreate') {
    if (!current.length) return {reason:'대상 옵션 없음'};
    return {...optionStats(distributionFor(current,rerolls)), text};
  }
  if (!Number.isInteger(mode) || mode<1 || mode>scrollTargets.length) throw RangeError();
  if (matches(scrollTargets[mode-1].required,current))
    return {attempts:0, conversions:0, text};
  return {...optionStats(outcomes(mode,rerolls)), text:text || '대상 옵션 없음'};
}

export function phaseEstimate(phase, mode='next') {
  if (!Number.isInteger(phase) || phase<1 || phase>11) return {reason:'위상 미확인'};
  const start = mode==='recreate' ? 1 : phase;
  const target = mode==='recreate' ? phase : mode==='next' ? Math.min(phase+1,11) : mode;
  if (!Number.isInteger(target) || target<1 || target>11) throw RangeError();
  const goal = Math.max(start,target);
  let attempts=0, cap=0;
  for (let level=start;level<goal;level++) {
    attempts+=phaseCost(level,false).attempts;
    cap+=phaseRule(level).cap;
  }
  return {start,goal,attempts,cap};
}

// A scroll sets an absolute phase. The goal is a minimum, so overshooting
// needs no further injections. Auto mode only considers an actual upgrade.
export function phaseComparison(plan, unit, prices, rank=0) {
  const {start,goal,attempts} = plan;
  if (start===goal) return {reason:'목표 달성'};
  if (!Number.isFinite(unit) || unit<=0) return {reason:'마력핵 시세 미확인'};
  const direct=attempts*unit;
  let best;
  for (const [i,{phase}] of scrollTargets.entries()) {
    if (rank ? rank!==i+1 : phase<=start) continue;
    const price=prices[i];
    if (!Number.isFinite(price) || price<=0) continue;
    const remaining=phaseEstimate(phase,goal);
    const extra=remaining.attempts*unit;
    const total=price+extra;
    if (!best || total<best.total) {
      best={rank:i+1,phase,price,remaining,extra,total,difference:direct-total};
    }
  }
  return best ?? {reason:rank ? '매물 없음' : start>=9 ? '상승 주문서 없음' : '상승 매물 없음'};
}
