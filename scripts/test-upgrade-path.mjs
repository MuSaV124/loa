import assert from 'node:assert/strict';
import {reference, referencePrices} from './upgrade-fixture.mjs';
import {buildControls, simulate} from '../public/build-model.js';
import {infusionSlots, rollDistribution} from '../public/infusion-rolls.js';
import {controllerCurve} from '../public/infusion-controllers.js';
import {baseline, candidates, project, cost, honingStep, phaseRule, phaseCost} from '../public/upgrade.js';
import {phaseTrace,phaseTransitions} from '../public/infusion-phases.js';
import {planUpgrades, pathPriceKeys, improvement, missThroughPhases} from '../public/upgrade-path.js';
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
    if (step.kind==='승급') assert.deepEqual([step.after,step.gain,step.gold],[previous,0,0]);
    else assert.ok(step.after>previous);
    previous=step.after;
    if(goldOnly) assert.ok(step.gold>0 && ['보석','재련','마력 주입'].includes(step.kind));
  }
  assert.equal(gold,plan.gold);
  assert.equal(plan.manuals===0,goldOnly);
  assert.equal(plan.silver===0,goldOnly);
}
for (const [type,name,unit] of [['상의','상의',4500],['귀걸이','귀걸이 2',4500],['무기','무기',15000],['인장','인장',15000]]) {
  const sample=structuredClone(reference);
  Object.assign(sample.part2.gear.filter(g=>g.type===type).at(-1),{grade:'유물',polishLevel:5,itemLevel:1800});
  const rows=candidates(sample).filter(r=>r.promotion?.name===name || (r.kind==='승급' && r.name===name));
  assert.equal(rows.length,2);
  assert.equal(run(99999,true,rows).steps.length,0);
  const full=run(99999,false,rows);
  assert.deepEqual(full.steps.map(s=>s.step),['유물 5 → 고대 0','0 → 1','1 → 2','2 → 3','3 → 4','4 → 5']);
  const control=buildControls(sample).find(i=>i.name===name).controls.find(c=>c.name==='연마');
  assert.equal(control.level,'유물 5');
  for (const [i,step] of full.steps.entries()) {
    const sim=simulate(base,[control],{[control.id]:i+1},prices);
    assert.equal(sim.picked[0].level,'고대 '+i);
    assert.equal(step.cumulative,i*unit);
    assert.equal(step.after,sim.result.after);
    assert.equal(sim.gold,i*unit);
  }
  assert.equal(full.steps[0].after,base.power);
  assert.equal(run(base.power+.01,false,rows).steps.length,2);
}
const far=run(99999,true);
assert.equal(far.after,13901.31);
assert.equal(far.steps.length,123);
assert.ok(far.steps.filter(x=>x.name==='투구').every(x=>x.kind==='재련'));
const belt=far.steps.filter(x=>x.name==='허리띠');
assert.deepEqual(belt.map(s=>s.step),['19 → 20','20 → 21','21 → 22','22 → 23','23 → 24','24 → 25']);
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
// Honing uses percentage points. Verify both strategies independently by
// summing the probability of paying for each attempt through the guarantee.
const caps = {30:9,20:12,10:23,8:28,6:37,3:73,2:109,1:217};
for (const type of ['무기','완갑','투구']) {
  let amp = 0;
  for (let level=0;level<25;level++) {
    const step = honingStep(type,4,level);
    const rate = type === '완갑' ? [30,20,10,6,3][Math.floor(level/5)] :
      level<5 ? 30 : level<11 ? 20 : level<13 ? 10 : level<16 ? 8 : level<19 ? 6 : level<21 ? 3 : level<23 ? 2 : 1;
    assert.equal(step.chance,rate);
    assert.equal(step.pity,caps[rate]);
    assert.equal(step.boosted.chance,rate*2);
    amp += step.change.amp;
    for (const choice of [step,step.boosted]) {
      let attempts=0;
      for(let n=0;n<choice.pity;n++) attempts+=(1-choice.chance/100)**n;
      assert.ok(Math.abs(attempts-choice.attempts)<1e-9);
      assert.ok(choice.needs.every(([,count])=>count>0));
    }
    const normal = cost({...step,boosted:null},prices);
    const full = cost(step.boosted,prices);
    const withMarket = run(99999,true,[{...step,name:type,kind:'재련',tier:4,from:level}]);
    assert.equal(withMarket.steps[0].gold, Math.min(normal,full));
    assert.equal(withMarket.steps.length,25-level);
    assert.equal(cost(step,{...prices,[step.boosted.needs.at(-1)[0]]:null}),normal);
  }
  assert.equal(amp,type==='투구'?892:2679);
}
for (const level of [-1,.5,25,NaN]) assert.equal(honingStep('무기',4,level),null);
assert.equal(honingStep('팔찌',4,5),null);
assert.equal(honingStep('완갑',3,5),null);
assert.equal(honingStep('무기',4,24).needs[0][1]/honingStep('무기',4,24).attempts,1036);
assert.equal(honingStep('완갑',4,24).chance,3);

// Phase rates are fractions. The last injection supplies the remaining XP.
for(const relic of [true,false]) {
  const type = relic ? '성물' : '목걸이';
  const gear = [{type,phase:1,phaseEffects:[],infusionEffects:[]}];
  const rows = candidates({part2:{gear,books:[],gems:[]}});
  const path = run(99999,true,rows);
  assert.equal(path.steps.length,10);
  assert.equal(+(path.steps.reduce((s,x)=>s+x.change.bonus,0)).toFixed(2),relic?2.33:.78);
  for (let level=1;level<=10;level++) {
    const p = level<5 ? .027 : level<8 ? .018 : .01;
    const cap = Math.ceil((9000+level*1000)/(level<5?180:level<8?140:100));
    let attempts=0;
    for(let n=0;n<cap;n++) attempts+=(1-p)**n;
    const unit = (relic?3000:1000) + 10*prices[MATERIALS[relic?5:6]];
    assert.ok(Math.abs(path.steps[level-1].gold-unit*attempts)<1e-6);
  }
}
const controls = buildControls(reference).flatMap(x=>x.controls);
const max = Object.fromEntries(controls.filter(c=>['위상','재련'].includes(c.name)&&c.choices.length)
  .map(c=>[c.id,c.choices.length]));
const sim = simulate(base,controls,max,prices);
const limited = run(99999,true,pieces.filter(r=>r.kind!=='보석'));
assert.equal(sim.result.after,limited.after);
assert.ok(Math.abs(sim.gold-limited.gold)<1e-6);

// All secondary defensive rolls have zero power here. Ties must not count.
for (const relic of [false,true]) {
  const slot={name:relic?'인장':'반지 1',phase:11,relic,saved:{fixed:0,main:0,skill:0}};
  assert.ok(Math.abs(rollDistribution(relic).reduce((s,r)=>s+r.p,0)-1)<1e-12);
  const quote=improvement(base,slot);
  assert.ok(Math.abs(quote.probability-(1-.6**3))<1e-12);
  assert.ok(Math.abs(quote.attempts*quote.probability-1)<1e-12);
  assert.equal(improvement(base,{...slot,saved:null}).reason,'등급 미확인');
  const best={...slot,saved:{...slot.saved,skill:relic?15.18:5.07}};
  assert.equal(improvement(base,best).probability,0);
  const endgame=planUpgrades(base,[],[],prices,99999,true,[slot]);
  assert.equal(endgame.steps.length,1);
  assert.equal(endgame.steps[0].kind,'마력 주입 옵션');
  assert.equal(endgame.gold,cost(quote,prices));
  assert.equal(planUpgrades(base,[],[],{},99999,true,[slot]).steps.length,0);
  assert.equal(planUpgrades(base,[],[],prices,99999,true,[{...slot,phase:10}]).steps.length,0);
  assert.equal(planUpgrades(base,[],[],prices,99999,true,[best]).steps.length,0);
}
assert.equal(missThroughPhases(11,.3),1);
assert.equal(missThroughPhases(1,1),0);
const p=.003, q=(1-p)*.99;
assert.ok(Math.abs(missThroughPhases(10,p)-(.01*(1-p)*(1-q**189)/(1-q)+q**189*(1-p)))<1e-12);
const supportRows=rollDistribution(false,true);
assert.equal(Math.max(...supportRows.map(s=>s.skill)),5.04);
assert.equal(Math.max(...rollDistribution(false).map(s=>s.skill)),5.07);
const options=infusionSlots(reference);
assert.equal(options.length,8);
const extended=planUpgrades(base,pieces,reference.equipment,prices,14000,true,options);
assert.ok(extended.after>=14000 && extended.steps.at(-2).after<14000);
assert.equal(extended.steps.at(-1).kind,'재련');
assert.equal(extended.steps.filter(s=>s.kind==='마력 주입 옵션').length,1);
assert.ok(extended.steps.some(s=>s.kind==='마력 주입' && s.detail.includes('누적 개선 확률')));
assert.ok(extended.steps.every((s,i)=>i===0 || s.after>extended.steps[i-1].after));
assert.deepEqual(candidates(reference),pieces);

// Fractional probabilities. With no positive lines saved, only three dead
// types fail. Rerolling one type succeeds with probability 0.40.
const empty={name:'반지 1',phase:11,relic:false,saved:{fixed:0,main:0,skill:0}};
const curve=controllerCurve(base,empty,{},improvement(base,empty),4);
assert.equal(curve.length,5);
assert.ok(Math.abs(curve[1].attempts-(1+.6**4*curve[0].attempts))<1e-10);
assert.ok(Math.abs(curve[1].used-.6**3)<1e-10);
for(let n=1;n<=4;n++){
  assert.ok(curve[n].attempts<curve[n-1].attempts);
  assert.ok(curve[n].used>0 && curve[n].used<=n);
  assert.match(curve[n].example,/종류 변성/);
}
assert.ok(Math.abs(curve[4].attempts-(1+.6**6*curve[1].attempts))<1e-10);
const endBase={power:25101.53,orb:0,gemEffect:79.09,observed:1332944,main:2381323,mainPct:9,
  weapon:620503,weaponPct:7.98,critical:260,mastery:40,fixed:26273,bonus:27.94,chaos:900,amp:10710,stats:3663,skill:38.9};
for (const [skill,fixed,one,three] of [[11.57,0,4664816388,3482928313],[7.49,4325,49276049,37460783]]) {
  const slot={phase:11,relic:true,saved:{skill,fixed,main:0}};
  const series=controllerCurve(endBase,slot,{},improvement(endBase,slot),3);
  assert.equal(Math.round(series[1].attempts*9950),one);
  assert.equal(Math.round(series[3].attempts*9950),three);
}
const withStock=(inventory,target=14000,only=true)=>planUpgrades(base,pieces,reference.equipment,prices,target,only,options,inventory);
assert.deepEqual(withStock({relic:-1,accessory:.5}),extended);
assert.deepEqual(withStock({relic:0,accessory:0}),extended);
const stocked=withStock({relic:1,accessory:3});
assert.ok(stocked.after>=14000 && stocked.gold<extended.gold);
assert.notDeepEqual(stocked.steps.map(s=>s.name),extended.steps.map(s=>s.name));
for (const plan of [stocked,withStock({relic:1,accessory:3},99999),withStock({relic:1,accessory:3},99999,false)]) {
  const total={relic:0,accessory:0};
  for (const s of plan.steps.filter(s=>s.controller)) {
    const c=s.controller;
    assert.equal(c.pool,['인장','성물'].includes(s.slot)?'relic':'accessory');
    assert.ok(c.used>0 && c.used<=c.count && c.saved>0);
    total[c.pool]+=c.count;
    const previous=plan.steps.slice(0,plan.steps.indexOf(s));
    assert.equal(previous.filter(p=>p.slot===s.slot).length,0);
    assert.equal(s.kind,'마력 주입');
  }
  assert.ok(total.relic<=1 && total.accessory<=3);
}
assert.equal(planUpgrades(base,[],[],{},14000,true,[empty],{accessory:2}).missing,1);
assert.equal(planUpgrades(base,[],[],prices,14000,true,[{...empty,saved:null}],{accessory:2}).unknown,1);
assert.equal(withStock({accessory:2},base.power).steps.length,0);

// Probabilities are fractions. One injection is 4 XP units and a
// conversion is 1. A gain on the injection resets XP before rerolling.
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol, a+' != '+b);
for (const [level,xp,instant] of [[1,45,.0065],[4,45,.0065],[5,35,.0045],[7,35,.0045],[8,25,.0025],[10,25,.0025]]) {
  const rule=phaseRule(level);
  assert.equal(rule.rerollXp,xp);
  assert.equal(rule.rerollP,instant);
  const stay=phaseTransitions(level,0,1).states.find(s=>s.level===level);
  assert.equal(stay.x,5);
  close(stay.p,(1-rule.p)*(1-instant));
  const cap=phaseTransitions(level,rule.units-5,1);
  close(cap.states.reduce((sum,s)=>sum+s.p,0),1);
  assert.ok(cap.states.every(s=>s.level>level));
}
for (const [from,p] of [[4,.0045],[7,.0025]]) {
  const crossing=phaseTransitions(from,phaseRule(from).units-4,1);
  close(crossing.states.find(s=>s.level===from+2 && s.x===0).p,p);
  close(crossing.states.find(s=>s.level===from+1 && s.x===1).p,1-p);
}
assert.deepEqual(phaseTransitions(10,756,3).states,[{level:11,x:0,p:1}]);
assert.equal(phaseTransitions(10,756,3).activity.length,0);
assert.throws(()=>phaseTransitions(5,0,4),RangeError);
assert.throws(()=>phaseTransitions(11,0,1),RangeError);
const sample=options[0], direct=improvement(base,sample,{},11);
const series=controllerCurve(base,sample,{},direct,6);
const noItems=phaseTrace(sample.phase,series,0);
const ordinary=Array.from({length:11-sample.phase},(_,i)=>phaseCost(sample.phase+i,false).attempts).reduce((a,b)=>a+b);
close(noItems.miss,missThroughPhases(sample.phase,direct.probability));
close(noItems.attempts,ordinary+noItems.miss*direct.attempts);
for(const [n,q] of series.entries()) {
  close(q.batch.reduce((sum,b)=>sum+b.hit+b.miss,0),1);
  assert.ok(q.batch.length<=Math.min(n,3)+1);
  const t=phaseTrace(sample.phase,series,n);
  close(t.hit+t.miss,1);
  // Rejoining the terminal policy must reproduce its eventual first
  // improvement, including the joint distribution of types and inventory.
  close(t.used,q.used);
  for(const key of ['skill','fixed','main']) close(t.change[key],q.change[key],1e-6);
  close(t.stages.at(-1).used+t.tailUsed,t.used);
  close(t.stages.at(-1).attempts+t.extra,t.attempts);
  if (n) {
    assert.ok(t.early>0 && t.early<t.used && t.used<=n);
    assert.ok(t.stages.at(-1).attempts<ordinary);
    assert.ok(t.extra<noItems.extra && t.hit>noItems.hit);
  }
}
const short=withStock({relic:1,accessory:3},9200);
assert.ok(short.steps.some(s=>s.controller && s.kind==='마력 주입'));
assert.ok(!short.steps.some(s=>s.kind==='마력 주입 옵션'));
const onlySlot=pieces.filter(r=>r.name===sample.name+' 위상');
const path=planUpgrades(base,onlySlot,[],prices,99999,true,[sample],{accessory:3});
const plainPath=planUpgrades(base,onlySlot,[],prices,99999,true,[sample]);
close(path.gold,path.steps.reduce((sum,s)=>sum+s.gold,0));
close(path.steps[0].controller.saved,plainPath.gold-path.gold);
assert.equal(path.steps.filter(s=>s.controller).length,1);
assert.equal(path.steps.length,12-sample.phase);
assert.ok(path.steps[0].controller.used>0);
console.log('목표별 순서, 누적 전투력, 거래소 재료, 귀속 보석과 시세 누락 검증 통과');
