import {buildControls,simulate} from '../public/build-model.js';
import {reference,referencePrices} from './upgrade-fixture.mjs';
import assert from 'node:assert/strict';
import {phaseProjection,infusionScore} from "../public/upgrade-growth.js";
import {orbEffect,orbEstimate,stage,phaseCost,baseline,candidates,groupedCandidates,project,cost,evaluate} from '../public/upgrade.js';
import {MATERIALS, gemName, gemPlan} from '../public/part2-rules.js';

const highSlots=candidates({part2:{gear:[],gems:[],books:[3,4,5,6,7,-1,3.5].map(enhanceLevel=>({enhanceLevel,grade:'유물',level:4}))}});
assert.deepEqual(highSlots.map(x=>x.step),['3 → 4','4 → 5','5 → 6','6 → 7']);
let manuals=180,silver=200000;
assert.deepEqual(highSlots.map(row=>{
  const [m,s]=row.requirement.replaceAll(',','').match(/\d+/g).map(Number);
  assert.equal(row.gold,0);
  assert.ok(row.note.includes(row.requirement));
  return [manuals+=m,silver+=s];
}),[[420,700000],[720,1700000],[1080,3700000],[1530,8700000]]);
const near=(n,expected,epsilon=.005)=>assert.ok(Math.abs(n-expected)<epsilon,n+' vs '+expected);
const base={power:8921.96,orb:90.280987,amp:7969,main:2051272,weapon:545116,fixed:4280,
  bonus:14.37,chaos:0,skill:16.74,stats:3667,gemEffect:55.75};
assert.equal(stage(9599.99),6);
assert.equal(stage(9600),7);
assert.equal(stage(16100),9);
assert.equal(project({...base,orb:NaN},[]),null);
const unknown={...base,orb:NaN};
const quote={gold:50,needs:[['stone',10]],change:{ratio:1.02}};
const relative=evaluate(unknown,quote,{stone:5});
near(relative.percent,2);
near(relative.efficiency,50);
assert.equal(relative.after,undefined);
assert.equal(evaluate(unknown,quote,{}).efficiency,null);
assert.equal(evaluate(unknown,{...quote,change:{orb:5}},{}).percent,undefined);
assert.equal(evaluate({...base,orb:-1},quote,{}).percent,undefined);
assert.equal(project(base,[{orb:-100}]),null);
assert.equal(project(base,[{weapon:-545116}]),null);
near(project(base,[]).gain,0);
near(project(base,[{ratio:1.01}]).gain,88.31679);
near(project(base,[{amp:53},{amp:55}]).gain,project(base,[{amp:108}]).gain);
near(project(base,[{bonus:.2,gemEffect:.65},{bonus:.2,gemEffect:.68}]).gain,
  project(base,[{bonus:.4,gemEffect:1.33}]).gain);
for(const [level,want] of [[1,29.04],[4,32.02],[5,46.52],[6,47.74],[10,85.19]]) near(phaseCost(level,false).attempts,want);
assert.equal(phaseCost(11,true),null);
near(cost(phaseCost(4,true),{'보구 마력핵':697}),319190.28);
const fixture={part2:{gear:[{type:'완갑',enhanceTier:4,enhanceLevel:18,polishLevel:2,grade:'고대'},
  {type:'투구',enhanceTier:4,enhanceLevel:20},{type:'장갑',enhanceTier:4,enhanceLevel:25},
  {type:'반지',phase:5},{type:'반지',phase:11}],
  gems:[{level:8,skill:'기술',slot:'피해'},{level:12}], books:[{grade:'유물',level:4,enhanceLevel:0,name:'돌격대장'}]}};
const rows=candidates(fixture);
assert.equal(rows.filter(x=>x.kind==='재련').length,2);
assert.equal(rows.filter(x=>x.kind==='마력 주입').length,1);
assert.equal(rows.filter(x=>x.kind==='보석').length,1);
assert.equal(rows.find(x=>x.kind==='연마').gold,45000);
const prices=Object.fromEntries(MATERIALS.map((k,i)=>[k,[26,2,111,524,310,697,251][i]]));
const glove=rows.find(x=>x.name==='완갑');
assert.equal(evaluate(base,glove,{}).efficiency,null);
near(evaluate(base,glove,prices).gain,51.05);
near(evaluate(base,glove,prices).gold,461649.6,.1);
const helm=evaluate(base,rows.find(x=>x.name==='투구'),prices);
near(helm.gain,21.31);
near(helm.gold,286183.03,.05);
near(helm.efficiency,1198176,1);
const book=evaluate(base,rows.find(x=>x.kind==='각인'),prices);
near(book.gain,56.13);
assert.equal(book.efficiency,0);
assert.equal(evaluate(base,{gold:0,change:{ratio:1}},{}).efficiency,null);
assert.equal(evaluate(base,{gold:null,change:{ratio:1.01}},{}).efficiency,null);
assert.equal(evaluate(base,{gold:1,sale:2,change:{ratio:1.01}},{}).efficiency,null);
const books=[2,1,0].map(enhanceLevel=>({grade:'유물',level:4,enhanceLevel}));
const slots=candidates({part2:{books,gear:[],gems:[]}}).map(x=>evaluate({...base,power:16354.39,orb:152.404192},x,{}));
assert.deepEqual(slots.map(x=>x.gain),[101.69,102.33,102.98]);
assert.deepEqual(slots.map(x=>x.efficiency),[0,0,0]);
assert.deepEqual(slots.map(x=>x.requirement),['비법서 180개 · 200,000 실링','비법서 140개 · 100,000 실링','비법서 100개 · 50,000 실링']);
assert.equal(cost({gold:100,sale:25},{}),75);
assert.equal(cost({gold:null},{}),null);
assert.equal(baseline({profile:{CombatPower:'1,234.50'},equipment:[{Type:'보주',Tooltip:'invalid'}],
  part2:{stats:[],gear:[],gems:[]}}).power,1234.5);
console.log('Part 2 power ratios, reference costs, caps and missing data passed');

const sun={Type:'보주',Name:'타오르는 태양의 보주',Tooltip:{effect:{type:'ItemPartBox',value:{Element_001:
  '[햇빛향기] 폭발합니다. 304,808,384의 고정 피해를 주고 10,000만큼 회복합니다.(재사용 대기시간 40초)'}}}};
near(orbEstimate(sun),152.404192,1e-8);
const sunAt=damage=>orbEstimate({...sun,Tooltip:JSON.stringify(sun.Tooltip).replace('304,808,384',String(damage))});
near(sunAt(331423232),165.711616,1e-8);
near(sunAt(108000000)-sunAt(21600000),43.2);
near(16354.39-sunAt(304808384)+sunAt(21600000),16212.79);
near(9300.87-sunAt(331423232)+sunAt(21600000),9145.96);
assert.ok(Number.isNaN(orbEstimate({...sun,Tooltip:JSON.stringify(sun.Tooltip).replace('40초','20초')})));
assert.ok(Number.isNaN(orbEstimate({...sun,Name:'다른 보주'})));
assert.ok(Number.isNaN(orbEstimate({...sun,Tooltip:JSON.stringify(sun.Tooltip).replace('40초','0초')})));
assert.equal(orbEstimate(null),0);
const support=(phase,before,lines)=>({phase,phaseEffects:['기본 공격력 +'+before+'%'],
  infusionEffects:lines.map(x=>typeof x==='string'?x:'스킬 위력 지원 +'+x+'%')});
for(const [level,before,lines,relic,bonus,skill,partial] of [
  [7,.47,[.22,'스킬 피해 지원 +0.22%','스킬 피해 지원 +0.22%'],false,.07,.18,false],
  [5,.31,['스킬 위력 지원 +0.27%','스킬 위력 지원 +0.08%','스킬 피해 지원 +0.04%'],false,.08,.15,false],
  [4,.23,[.17,.07,'스킬 피해 지원 +0.04%'],false,.08,.11,false],
  [6,.39,['스킬 피해 지원 +0.21%','기본 공격력 +297',.29],false,.08,.16,false],
  [5,.93,['스킬 피해 지원 +0.22%','물리 방어력 +464',.59],true,.23,.29,false]
]){
  const x=support(level,before,lines);
  const result=phaseProjection(x,relic);
  assert.deepEqual(result.change,{bonus,skill,...(level===6?{fixed:26}:{})});
  assert.equal(result.partial,partial);
  assert.equal(phaseProjection({...x,phaseEffects:[]},relic).change,null);
  assert.equal(phaseProjection(x,!relic).change,null);
}
assert.equal(phaseProjection(support(6,.39,[.21,.29,'기본 공격력 +298']),false).partial,true);
assert.equal(phaseProjection(support(5,.31,[.27,.08,.04]),false).partial,true);
assert.equal(infusionScore([support(8,.54,[.24,.24,.24])]),.72);
assert.equal(phaseProjection(support(11,.78,[.3,.3,.3]),false).change,null);
const b=baseline(reference);
assert.equal(b.weapon,545116);
assert.equal(b.weaponPct,4.5);
assert.equal(b.mainPct,9);
assert.equal(b.skill,16.74);
assert.equal(b.observed,855532);
const pieces=candidates(reference);
assert.equal(pieces.length,53);
assert.ok(pieces.every(r=>Number.isFinite(evaluate(b,r,referencePrices).gain)));
assert.equal(pieces.find(r=>r.name==='허리띠' && r.kind==='옵션 변환').gold,0);
const grouped=groupedCandidates(pieces).map(r=>evaluate(b,r,referencePrices));
assert.equal(grouped.length,30);
assert.equal(grouped.filter(r=>r.efficiency===0).length,1);
const priced=grouped.filter(r=>r.efficiency>0).sort((a,b)=>a.efficiency-b.efficiency);
assert.deepEqual(priced.map(r=>r.gain),[122.47,45.77,256.27,19.54,219.69,79.49,63.64,60.89,26.2,55.58,
  40.82,18.59,51.05,17.38,17.38,17.38,17.38,17.38,48.4,21.31,21.31,21.31,17.29,22.11,22.11]);
assert.deepEqual(priced.map(r=>Math.round(r.efficiency)),[14206,14620,38644,41094,42033,43774,82715,131434,
  132808,143991,697649,804270,806821,838248,838248,838248,838248,838248,854998,1198176,1198176,1198176,1413493,1839761,1839761]);
assert.deepEqual(grouped.filter(r=>r.efficiency===null).map(r=>r.gain).sort((a,b)=>a-b),[0,51.99,53.69,55.96]);
const swap=grouped.find(r=>r.kind==='승급');
assert.deepEqual([swap.step,swap.gold,swap.gain,swap.efficiency],['2부위 · 유물 5 → 고대 0',0,0,null]);
const firstPolish=grouped.find(r=>r.name==='장비 고대 교체 후 연마');
assert.deepEqual([firstPolish.step,firstPolish.gold],['2부위 · 고대 0 → 1',9000]);
const gem=grouped.find(x=>x.gain===51.99);
assert.equal(gem.upperGain,52.37);
assert.equal(project({...b,observed:0},[gem.change]).gain,52.37);
assert.equal(project({...b,observed:0,bonus:13.37},[gem.change]).gain,52.5);
assert.equal(project(b,[{main:-b.main}]),null);
assert.equal(project(b,[{weaponPct:-105}]),null);
const extended=structuredClone(reference);
const necklace=extended.part2.gear.find(x=>x.type==='목걸이');
Object.assign(necklace,{polishLevel:4,grade:'고대',polishEffects:['기본 공격력 +200','기본 공격력 +200','기본 공격력 +200','가호 +45']});
const scoped=candidates(extended).find(x=>x.kind==='옵션 변환'&&x.name==='목걸이');
assert.equal(scoped.change.fixed,-600);
assert.equal(scoped.change.mastery,15);
assert.equal(scoped.options.length,4);
assert.equal(scoped.change.critical,-45);
assert.equal(cost({gold:577000,saleKey:'old'},{old:191110}),395446);
assert.equal(cost({gold:577000,saleKey:'old'},{old:null}),null);
assert.equal(cost({gold:577000,saleKey:'old',sale:0},{}),577000);
const tradeData={skills:[{Name:'예시',HasteGem:{Tooltip:'거래가능'}}],part2:{gems:[{level:10,skill:'예시',slot:'가속'}],gear:[],books:[]}};
const tradePrices={'10레벨 광휘의 보석':1734000,'11레벨 성휘의 보석':4940000};
const tradable=candidates(tradeData)[0];
assert.equal(cost(tradable, tradePrices),3468000);
assert.equal(cost({...tradable,...tradable.direct},tradePrices),3292700);
tradeData.skills[0].HasteGem.Tooltip='거래불가';
assert.equal(cost(candidates(tradeData)[0],tradePrices),5202000);
assert.equal(cost(candidates(tradeData)[0],{'11레벨 성휘의 보석':4940000}),null);
for (const level of [1,2,3,4,5,6,7,8,9,10,11]) {
  const gem={skill:'예시',level,slot:'가속',name:gemName(level)};
  const unitPrices={[gem.name]:100};
  for(const bound of [false,true]){
    const data={part2:{gear:[],books:[],gems:[{...gem,name:gem.name+(bound?' (귀속)':'')}]}};
    const controls=buildControls(data)[0].controls;
    let total=1;
    for(let target=level+1; target<=12; target++){
      total*=target===12?2:3;
      const expected=(total-(bound?0:1))*100;
      const forecast=simulate(base,controls,{0:target-level},unitPrices);
      assert.equal(forecast.gold,expected);
      if(level<8) assert.equal(forecast.result,null);
      if(target===level+1) assert.equal(cost(candidates(data)[0],unitPrices),expected);
    }
  }
}
const mixedGems = groupedCandidates(candidates({part2:{gear:[],books:[],gems:[
  {level:11,skill:'하나',slot:'피해',name:'11레벨 성휘의 보석'},
  {level:11,skill:'둘',slot:'가속',name:'11레벨 성휘의 보석 (귀속)'},
]}}));
assert.deepEqual(mixedGems.map(row => cost(row, tradePrices)), [4940000,9880000]);
assert.equal(gemPlan(12,13),null);
assert.equal(gemPlan(10,10),null);
assert.equal(gemPlan(10,12).needs[0][1],5);
const bracelet=phaseProjection({phase:9,phaseEffects:['기본 공격력 +0.62%'],infusionEffects:['힘 / 민첩 / 지능 +3102','스킬 피해 +0.81%','스킬 위력 +1.10%']},false);
assert.deepEqual(bracelet.change,{bonus:.08,main:211,skill:.15});
const partial=structuredClone(reference);
partial.part2.gear.find(x=>x.type==='목걸이').infusionEffects=['스킬 위력 +9%'];
assert.equal(candidates(partial).find(x=>x.name==='목걸이 위상').change,null);
console.log('53 item rows, 30 grouped gains and 26 ranked costs passed');

// Match each guide row against the corresponding simulator controls.
const lab = buildControls(reference);
const controls = lab.flatMap(item => item.controls);
for (const row of pieces) {
  const name = row.kind === '각인' ? row.name.split(' · ')[1] : row.name.split(' · ')[0].replace(/ 위상$/, '');
  const item = lab.find(x => x.name === name && (row.kind !== '보석' || row.name.endsWith(x.controls[0].name)));
  const field = {'마력 주입':'위상', 각인:'슬롯', 승급:'연마', 보석:row.name.split(' · ')[1]}[row.kind] || row.kind;
  const targets = item.controls.filter(c => row.kind === '옵션 변환' ? c.name.endsWith('번') : c.name === field);
  const selection = Object.fromEntries(targets.map(c => [c.id, row.promotion ? 2 : row.kind === '연마' ? c.choices.length : 1]));
  const actual = simulate(b, controls, selection, referencePrices);
  const expected = evaluate(b, row, referencePrices);
  assert.equal(actual.gold, expected.gold, row.name + field);
  assert.equal(actual.result.gain, expected.gain, row.name + field);
}
console.log(pieces.length + ' guide and simulator comparisons passed');

// Paired simulation / armory totals, not in-game before-and-after measurements.
const makeOrb = (Name, season, value) => ({ Type: '보주', Name, Tooltip: JSON.stringify({
  part: { type: 'ItemPartBox', value: { Element_001: '<br>시즌' + season + ' 달성 최대 낙원력 : ' + value } },
}) });
for (const [name, season, paradise, points, stats, reduced, observed] of [
  ['운율의 파도 보주', 3, '22,078,052', 90.28, 3667, 7013.79, 9065.08],
  ['생명의 대지 보주', 3, 18001889, 75.61, 3667, 1744.48, 2238.93],
  ['확산하는 안개의 보주', 4, 35500432, 164.16, 3492, 12498.38, 16275.12],
  ['타오르는 태양의 보주', 4, 35859169, 165.71, 3667, 7212.93, 9300.87],
  ['뇌운의 보주', 5, 301624, 0, 3659, 17433.35, 22606.13],
]) {
  const item = makeOrb(name, season, paradise);
  const effect = orbEffect(item);
  near(effect.points, points);
  assert.equal(effect.fixed, season === 5 ? 4361 : 0);
  const model = baseline({...reference, equipment: reference.equipment.map(x => x.Type === '보주' ? item : x)});
  assert.equal(model.fixed, b.fixed + effect.fixed);
  assert.equal(model.orb, effect.points);
  near(project({...model, power: reduced, stats: stats - 1600}, [{stats: 1600}]).after, observed, .011);
}
for (const [p, amount] of [[0,4250],[2702,4250],[2703,4251],[5406,4252],[10000000,7950]]) {
  assert.equal(orbEffect(makeOrb('뇌운의 보주', 5, p)).fixed, amount);
}
for (const bad of [makeOrb('뇌운의 보주',4,1),makeOrb('뇌운의 보주',5,'미확인'),
  makeOrb('뇌운의 보주',5,-1),makeOrb('미등록 보주',4,1000)]) {
  assert.ok(Number.isNaN(orbEffect(bad).points));
}

{
const {outcomes,scrollEstimate} = await import('../public/scroll-model.js');
// Independent binomial checks: at least one qualifying power plus
// two damage-or-power lines, or two distinct power lines.
const a=.045*.055, b=.045*.16, c=.115*.16, d=.045*.68;
const expected=[c**3-(c-a)**3,3*a*a-2*a**3,c**3-(c-b)**3,
  1-(1-a)**3-3*a*(1-d)**2,1-(1-b)**3-3*b*(1-d)**2];
for (let i=0;i<5;i++) {
  const p=expected[i], rank=i+1;
  assert.ok(Math.abs(outcomes(rank,0)[0]-p)<1e-14);
  const direct=scrollEstimate(rank,1);
  assert.ok(Math.abs(scrollEstimate(rank,11).attempts-1/p)<1e-5);
  assert.ok(direct.attempts>=direct.phaseOnly && direct.attempts>=1/p-1e-5);
  for (let k=0;k<=3;k++) {
    const dist=outcomes(rank,k);
    assert.ok(Math.abs(dist.reduce((sum,x)=>sum+x,0)-1)<1e-12);
    assert.ok(scrollEstimate(rank,1,k).attempts<=direct.attempts);
  }
}
// For one phase left, sum the capped geometric distribution of phase
// completion times and the expected residual wait for the option.
const prob=expected[4];
let joint=0;
for(let n=1;n<=62;n++){
  const weight=.973**(n-1)*(n===62?1:.027);
  joint+=weight*(n+(1-prob)**n/prob);
}
assert.ok(Math.abs(scrollEstimate(5,2).attempts-joint)<1e-6);
assert.throws(()=>scrollEstimate(6));
assert.throws(()=>scrollEstimate(1,0));
}

// Independent check with ordered slots and all five grades. Use the three
// distinct pairings to match the two required power lines.
{
  const {scrollEstimate} = await import('../public/scroll-model.js');
  const weights = [.885,.07,.045], grades = [.32,.28,.24,.105,.055];
  const mass = weights.flatMap(w => grades.map(g => w*g));
  for (let rank=1; rank<=5; rank++) {
    const initial = [];
    const states = [];
    for(let id=0;id<15**3;id++) {
      const roll = [id%15,Math.floor(id/15)%15,Math.floor(id/225)];
      const ok = roll.some((x,i)=>{
        if(x < ([1,2,4].includes(rank) ? 14 : 13)) return false;
        const rest = roll.filter((_,j)=>i!==j);
        if(rank===1 || rank===3) return rest.every(v=>v>=5 && v%5>=3);
        return rest.some(v=>v>=(rank===2?14:11));
      });
      initial.push(+ok);
      states.push(roll);
    }
    let win = initial;
    let uses = initial.map(()=>0);
    for(let k=1;k<=3;k++) {
      const nextWin=[], nextUses=[];
      states.forEach((roll,id)=>{
        let best=initial[id], moves=0;
        if(!best) roll.forEach((x,i)=>{
          for(const odds of [weights,grades]) {
            let success=0, cost=1;
            odds.forEach((w,n)=>{
              const y = odds===weights ? n*5+x%5 : x-x%5+n;
              const to = id+(y-x)*15**i;
              success+=w*win[to];
              cost+=w*uses[to];
            });
            if(success>best+1e-14 || (Math.abs(success-best)<=1e-14 && cost<moves)) {
              best=success;
              moves=cost;
            }
          }
        });
        nextWin.push(best);
        nextUses.push(moves);
      });
      win=nextWin;
      uses=nextUses;
      const avg = values=>values.reduce((sum,v,id)=>{
        const [a,b,c] = states[id];
        return sum+mass[a]*mass[b]*mass[c]*v;
      },0);
      const result=scrollEstimate(rank,1,k);
      assert.ok(Math.abs(result.probability-avg(win))<1e-12);
      assert.ok(Math.abs(result.conversions-avg(uses)/avg(win))<1e-6);
    }
  }
}
