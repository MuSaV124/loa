import assert from 'node:assert/strict';
import { statAttackDamage, proficiencyRates } from '../public/damage-math.js';
import { statGrid, gridModifiers, selectedGrid } from '../public/stat-grid.js';
import { dealerProfile, dealerSettings, dealerCalculator, currentCritBreakdown } from '../public/dealer-stats.js';
import { coreRanking } from '../public/core-optimizer.js';
import { statTripodDamage, statCoreTargets } from '../public/class-damage-rules.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
// Percent units. 50% crit, 230% + 20% crit damage, two crit-only
// effects, an independent target debuff, then capped rate conversion.
const hit={chance:50,critical:230,skill:{damage:20,onCrit:10,perCrit:2,cap:80},weakness:8,amplification:6};
near(statAttackDamage(hit),(.5+.5*2.5*1.10*1.08)*1.06*1.8);
near(statAttackDamage({...hit,chance:0}),1.06);
near(statAttackDamage({...hit,chance:150}),(2.5*1.10*1.08+.5*1.5)*1.06*1.8);
near(statAttackDamage({chance:120,critical:200,skill:{forced:true,critDamageRate:2.5}}),5);
near(statAttackDamage({chance:30,critical:140,skill:{forced:true,perCrit:.7}}),1.4*1.21);
near(statAttackDamage({chance:60,critical:200,skill:{equalSecondHit:true,perCrit:1}}),(1.6+2*1.6)/2);
const rates=proficiencyRates(70,1379,39.48,34.54);
for(const [stat,dmg,atk] of [[28,.8,.7],[79,2.26,1.97],[679,19.44,17.01],[1379,39.48,34.54],[1835,52.54,45.97]]) {
  near(Math.floor(rates.damage*stat*100)/100,dmg);
  near(Math.floor(rates.allyBuff*stat*100)/100,atk);
}
for(const args of [[69,79,2.26,1.97],[70,79,2.25,1.97],[70,0,0,0],[70,79,2.26,undefined]])
  assert.equal(proficiencyRates(...args),null);

function core(Name,Point,text) {
  const value={Element_000:'코어 옵션',Element_001:text};
  return {Name,Point,Tooltip:JSON.stringify({a:{value},b:{value:{...value,Element_000:'젬 효과'}}})};
}
const sun=core('혼돈의 해 코어 : 현란한 공격',17,
  '[10P] 치명타 시 적에게 주는 피해가 0.55% 증가한다. [17P] 적에게 주는 피해가 1.70% 추가로 증가하고, 치명타 시 적에게 주는 피해가 1.10% 추가로 증가한다.');
const moon=core('혼돈의 달 코어 : 부수는 일격',17,
  '[14P] 치명타 적중률이 0.65% 증가한다. [17P] 치명타 적중률이 2.60% 증가하며, 부위 파괴 공격의 재발동 대기시간이 15.0 초 감소한다. [18P] 치명타 적중률이 0.21% 증가한다.');
const quick=core('혼돈의 해 코어 : 재빠른 공격',17,
  '[14P] 치명타 피해가 1.40% 증가한다. [17P] 공격 속도가 2.00% 증가하고, 치명타 피해가 2.80% 증가한다.');
const order=core('질서의 별 코어 : 수라',17,
  '[17P] 수라결 기본 공격이 치명타로 적중 시 적에게 주는 피해가 5.5% 증가한다.');
const locked=core('질서의 해 코어 : 회오리',17,"[17P] '운명: 회오리' : 효과가 강화되어 허리케인 소드의 치명타 피해량이 60.0% 증가한다.");
const grid=statGrid([sun,moon,order,locked,null,{...order,Point:NaN},{...order,Tooltip:'bad'}]);
near(gridModifiers(grid).crit,3.25);
near(gridModifiers(statGrid([quick])).damage,4.2);
assert.equal(gridModifiers(grid,{name:'허리케인 소드'}).damage,0);
near(gridModifiers(statGrid([{...sun,Point:16}])).onCrit[0],.55);
const skill={name:'수라결 기본 공격'};
const on=gridModifiers(grid,skill).onCrit;
near(on[0],1.65);
near(on[1],5.5);
assert.equal(gridModifiers(grid,{name:'파천섬광'}).onCrit.length,1);
const catalog={names:['','','','','','','다른 코어','수라','']};
assert.equal(gridModifiers(selectedGrid(grid,catalog,'322'),skill).onCrit.length,2);
assert.equal(gridModifiers(selectedGrid(grid,catalog,'321'),skill).onCrit.length,1);
const one=statGrid([core('질서의 달 코어 : 불영세',17,'[17P] 무상신권의 피해량이 16.0% , 치명타 피해량이 20.0% 증가한다.')]);
const child=statCoreTargets('무상신공',{name:'무상신공'},one)[0];
near(gridModifiers(one,child).damage,20);
near(gridModifiers(one,{name:'무상신공'}).damage,0);
near(statTripodDamage('몰아치기','우레','공격이 [뇌] 속성으로 변경되고 치명타 피해가 180.0% 증가한다.'),180);
near(statTripodDamage('몰아치기','다른 트포','치명타 피해가 180.0% 증가한다.'),0);

const data={profile:{CharacterClassName:'브레이커'},arkPassive:{Title:'수라의 길',Styles:[]},
  arkGrid:{Slots:[sun,moon,order]},part2:{books:[{name:'정밀 단도',description:'치명타 적중률이 21.75% 증가하지만, 치명타 피해가 6.00% 감소한다.'}]}};
const dealer=dealerProfile(data,0,0);
const model={dealer,job:'브레이커',style:'수라의 길',role:'dealer',crit:25,cdr:0,damage:[],spec:[],
  points:[8,16,0,8],values:[875,1835,75,879]};
near(currentCritBreakdown(model).rate,50);
near(dealerSettings(model).critical,194);
const edit=[{name:skill.name,value:100}];
const run=code=>coreRanking(model,code,edit).result;
near(run('322').applied.skills[0],.5+.5*1.94*1.0165*1.055);
near(run('333').applied.skills[0],.5+.5*1.94*1.0165);
near(run('322').applied.base,.5+.5*1.94*1.0165);
assert.equal(run('322').rows.length,5);

dealer.buffs=['weakness','weakness','amplification'].map((kind,i)=>({kind,cd:10,duration:5,value:i===0?6:8}));
const calculator=dealerCalculator(model,{...dealerSettings(model),shares:[60]});
near(calculator.current.weakness,4);
near(calculator.current.amplification,4);
const before=calculator.evaluate(model.values,0,1);
near(before.hit,1);
const after=calculator.evaluate(model.values,50,1);
const expected=extra=>1.08*(.5+.5*1.94*1.0165*extra*1.08)/(1.04*(.5+.5*1.94*1.0165*extra*1.04));
near(after.hit,.6*expected(1.055)+.4*expected(1));
console.log('Part 2 damage groups, core gating, skill shares and proficiency passed');
