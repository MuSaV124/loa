import assert from 'node:assert/strict';
import { expectedGold } from '../public/view-helpers.js';
import { optionEstimate, phaseEstimate, phaseComparison, outcomes, scrollEstimate } from '../public/scroll-model.js';
import { phaseCost, cost, injectionCost } from '../public/upgrade.js';

for (const [amount,grade] of [
  [0,'최하'],[50_000_000,'최하'],[50_000_001,'중'],[100_000_000,'중'],
  [100_000_001,'상'],[1_000_000_000,'상'],[1_000_000_001,'최상'],
  [4_999_999_999,'최상'],[5_000_000_000,'에스더'],[5_000_000_001,'에스더'],
]) assert.ok(expectedGold(amount).includes('data-cost-grade="'+grade+'"'));
assert.equal(expectedGold(null),'시세 미확인');

function near(a,b) {
  assert.ok(Math.abs(a-b) < 1e-9*Math.max(1,b), a+' vs '+b);
}

// Published XP and instant phase chances as percentages, independent of phaseRule.
const rules = [
  [10000,180,2.7,45,.65], [11000,180,2.7,45,.65],
  [12000,180,2.7,45,.65], [13000,180,2.7,45,.65],
  [14000,140,1.8,35,.45], [15000,140,1.8,35,.45], [16000,140,1.8,35,.45],
  [17000,100,1,25,.25], [18000,100,1,25,.25], [19000,100,1,25,.25],
];
for (const [i,[cap,xp,p]] of rules.entries()) {
  let expected = 0;
  for (let n=0;n*xp<cap;n++) expected += (1-p/100)**n;
  near(phaseEstimate(i+1).attempts,expected);
  near(phaseCost(i+1,true).gold,expected*3000);
  near(cost(injectionCost(expected,false),{'장신구 마력핵':251}),expected*3510);
}
assert.equal(cost(injectionCost(1,true),{'장신구 마력핵':251}),null);

// Independent forward propagation of probability mass in actual XP. On reaching
// the phase goal the residual wait for an unsaved option is geometric.
function forward(rank, start, goal, k) {
  const dist = outcomes(rank,k);
  const chance = dist.slice(0,4).reduce((a,b)=>a+b);
  let attempts = 0;
  let states = new Map([[start*100000,1]]);
  while (states.size) {
    const next = new Map();
    function advance(level,xp,saved,left,mass,inject) {
      if (!mass) return;
      const [cap,gain,p,increment,q] = rules[level-1];
      const after = xp + (inject ? gain : increment);
      const up = after>=cap ? 1 : (inject?p:q)/100;
      function send(l,x,weight) {
        if (!weight) return;
        if (l===goal) {
          if (!saved) attempts += weight/chance;
        } else if (left) advance(l,x,saved,left-1,weight,false);
        else {
          const id=l*100000+x*2+Number(saved);
          next.set(id,(next.get(id)||0)+weight);
        }
      }
      send(level+1,0,mass*up);
      send(level,after,mass*(1-up));
    }
    for (const [id,mass] of states) {
      const level=Math.floor(id/100000), xp=Math.floor((id%100000)/2);
      attempts += mass;
      if (id%2) advance(level,xp,true,0,mass,true);
      else dist.forEach((weight,i)=>advance(level,xp,i<4,i%4,mass*weight,true));
    }
    states=next;
  }
  return attempts;
}
for (const [rank,start,goal] of [[5,1,3],[4,3,5],[3,5,7],[2,7,8],[1,7,9]]) {
  for (const k of [0,3]) near(scrollEstimate(rank,start,k).attempts,forward(rank,start,goal,k));
}

const item = {phase:5,infusionEffects:['스킬 위력 지원','스킬 피해 지원','스킬 위력 지원']};
const ranks = ['하','최하','최상'];
for (const k of [0,3]) {
  const recreate = optionEstimate(item,ranks,'recreate',k);
  const comparable = scrollEstimate(4,1,k);
  near(recreate.attempts,comparable.optionOnly);
  near(recreate.conversions,comparable.conversions);
  assert.equal(optionEstimate(item,ranks,4,k).attempts,0);
  near(optionEstimate(item,ranks,2,k).attempts,scrollEstimate(2,1,k).optionOnly);
  const saved=optionEstimate({...item,phase:4},ranks,4,k);
  assert.equal(saved.attempts,0);
  for (const phase of [undefined,1,7,11]) {
    assert.deepEqual(optionEstimate({...item,phase},ranks,'recreate',k),recreate);
  }
  assert.equal(saved.conversions,0);
}
const single = {phase:1,infusionEffects:['최대 마나','스킬 피해','기본 공격력']};
near(optionEstimate(single,['상','중','상'],'recreate').probability,1-(1-.115*.4)**3);
near(optionEstimate(single,['상','하','상'],'recreate').probability,1-(1-.115*.68)**3);
assert.equal(optionEstimate(item,['상','상','최상'],1).attempts,0);
assert.ok(optionEstimate(item,['상','중','최상'],1).attempts>0);
assert.equal(phaseEstimate(11).attempts,0);
assert.ok(phaseEstimate(0).reason);
assert.equal(phaseEstimate(9,5).attempts,0);
assert.equal(phaseEstimate(1,'recreate').attempts,0);
assert.equal(phaseEstimate(1,3).cap,56+62);
near(phaseEstimate(4,6).attempts,phaseCost(4,false).attempts+phaseCost(5,false).attempts);
assert.deepEqual(phaseEstimate(11,'recreate'),phaseEstimate(1,11));
assert.throws(()=>phaseEstimate(1,12));
assert.ok(optionEstimate(item,[],'recreate').reason);
assert.ok(optionEstimate(item,['최하','최하','최하'],'recreate').reason);
assert.throws(()=>optionEstimate(item,ranks,4,4));
// Compare identical minimum goals using unrounded unit costs.
const plan=phaseEstimate(5,11);
const unit=3510;
const quotes=[9900000,160000,100000,12000,4000];
const best=phaseComparison(plan,unit,quotes);
assert.equal(best.rank,2);
near(best.extra,unit*phaseEstimate(8,11).attempts);
near(best.total,160000+best.extra);
near(best.difference,phaseEstimate(5,8).attempts*unit-160000);
const skip=phaseComparison(phaseEstimate(5,6),unit,quotes);
assert.equal(skip.rank,3);
assert.equal(skip.extra,0);
near(skip.difference,phaseCost(5,false).attempts*unit-100000);
const lower=phaseComparison(plan,unit,quotes,5);
near(lower.difference,-4000-phaseEstimate(3,5).attempts*unit);
near(phaseComparison(plan,unit,quotes,4).difference,-12000);
assert.ok(phaseComparison(phaseEstimate(9,11),unit,quotes).reason);
assert.ok(phaseComparison(phaseEstimate(11),unit,quotes).reason);
assert.ok(phaseComparison(plan,null,quotes).reason);
assert.ok(phaseComparison(plan,unit,[0,NaN,null]).reason);
console.log('Infusion: 10 phase rules, 5 grades, joint forward XP and equipped rolls passed');
