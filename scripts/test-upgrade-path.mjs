import assert from 'node:assert/strict';
import {reference, referencePrices} from './upgrade-fixture.mjs';
import {baseline, candidates, project} from '../public/upgrade.js';
import {planUpgrades, pathPriceKeys} from '../public/upgrade-path.js';
import {gemName, MATERIALS} from '../public/part2-rules.js';

const base=baseline(reference), pieces=candidates(reference);
const prices={...referencePrices,...Object.fromEntries([8,9,10,11,12].map(l=>[gemName(l),500000]))};
const run=(target, goldOnly, rows=pieces, units=prices)=>planUpgrades(base,rows,reference.equipment,units,target,goldOnly);
assert.ok(pathPriceKeys(pieces).includes(gemName(12)));
assert.equal(new Set(pathPriceKeys(pieces)).size,pathPriceKeys(pieces).length);
for(const goal of [0,-1,NaN,Infinity,base.power,base.power-1]) assert.equal(run(goal,true).steps.length,0);
assert.equal(planUpgrades({...base,orb:NaN},pieces,[],prices,10000).unavailable,true);
for(const goldOnly of [true,false]) {
  const plan=run(11000,goldOnly);
  assert.ok(plan.steps.length>5);
  assert.ok(plan.after>=11000 && plan.steps.at(-2).after<11000);
  let gold=0, previous=base.power;
  const applied=[];
  for(const step of plan.steps) {
    applied.push(step.change);
    assert.equal(step.after,project(base,applied).after);
    assert.equal(step.cumulative,gold+=step.gold);
    assert.ok(step.after>previous);
    previous=step.after;
    if(goldOnly) assert.ok(step.gold>0 && ['보석','재련','마력 주입'].includes(step.kind));
  }
  assert.equal(gold,plan.gold);
  assert.equal(plan.manuals===0,goldOnly);
  assert.equal(plan.silver===0,goldOnly);
}
const far=run(99999,true);
assert.equal(far.after,11514.01);
assert.equal(far.steps.length,59);
assert.ok(far.steps.filter(x=>x.name==='투구').every(x=>x.kind==='재련'));
const belt=far.steps.filter(x=>x.name==='허리띠');
assert.deepEqual(belt.map(s=>s.step),['19 → 20','20 → 21','21 → 22']);
const absent=run(99999,true,pieces,{});
assert.ok(absent.missing>0 && !absent.steps.length);
const nonMarket={kind:'마력 주입',name:'시험 위상',gold:100,attempts:1,needs:[['장신구 마력 제어기',1]],change:{bonus:1}};
assert.equal(run(99999,true,[nonMarket],{'장신구 마력 제어기':1}).steps.length,0);
assert.equal(run(99999,true,[{...nonMarket,needs:[[MATERIALS[5],1]]}],{[MATERIALS[5]]:0}).steps.length,0);
const missingStone=run(99999,true,pieces,{...prices,[MATERIALS[1]]:null});
assert.ok(missingStone.missing>0 && missingStone.steps.length>5);
assert.ok(!missingStone.steps.some(s=>s.name==='허리띠'));
const gem=bound=>candidates({part2:{gear:[],books:[],gems:[{level:10,skill:'돌풍',name:bound?'귀속':'',slot:'피해'}]}});
// Starting from one 10, buy two more for 11 and three for the second 11.
const ten={[gemName(10)]:100};
assert.deepEqual(run(99999,true,gem(false),ten).steps.map(s=>s.gold),[200,300]);
assert.deepEqual(run(99999,true,gem(true),ten).steps.map(s=>s.gold),[300,300]);
const mixed=run(99999,true,gem(false),{...ten,[gemName(11)]:180,[gemName(12)]:400});
assert.deepEqual(mixed.steps.map(s=>s.gold),[180,180]);
assert.equal(mixed.steps[0].detail,'완제품 구매');
assert.match(mixed.steps[1].detail,/11레벨 1개/);
const books=run(99999,false,pieces.filter(row=>row.kind==='각인'));
assert.equal(books.steps.length,21);
assert.equal(books.manuals,3*(100+140+180+240+300+360+450));
assert.equal(books.silver,3*(50000+100000+200000+500000+1000000+2000000+5000000));
assert.equal(run(99999,true,pieces.filter(row=>row.kind==='각인')).steps.length,0);
assert.deepEqual(candidates(reference),pieces);
console.log('목표별 순서, 누적 전투력, 거래소 재료, 귀속 보석과 시세 누락 검증 통과');
