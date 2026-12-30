import assert from 'node:assert/strict';
import {statTripodCrit,statScope} from '../public/class-damage-rules.js';
import {dealerProfile,currentCritBreakdown,dealerCalculator,dealerSettings} from '../public/dealer-stats.js';
import {coreRanking} from '../public/core-optimizer.js';

// Percent units. An 85% common rate plus a 20% skill bonus gives 105%
// for that skill, or 5% probability of a second critical tier.
function model(job,style,name,tripods,Tooltip='',api=20) {
  const skill={Name:name,Level:10,SkillType:name==='성운멸쇄권'?1:0,Tooltip,
    Tripods:tripods.map(([Name,Tooltip,IsSelected=true])=>({Name,Tooltip,IsSelected}))};
  const data={profile:{CharacterClassName:job},arkPassive:{Title:style},skills:[skill],part2:{skills:[{name,api}]}};
  return {job,style,role:'dealer',dealer:dealerProfile(data,0,0),crit:85,cdr:20,
    points:[16,0,10,6],values:[1836,75,1077,679],spec:[],damage:[]};
}
const evaluate=m=>dealerCalculator(m,dealerSettings(m)).current;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);
const explosion='성운멸쇄권 스킬 시전 시 치명타 적중률이 <font>20.0%</font> 증가하고 보유한 충격에너지를 모두 소모한다.';
const ruler=on=>model('브레이커','권왕파천무','성운멸쇄권',[['충격 폭발',explosion,on],['사방 타격','적에게 주는 피해가 86.0% 증가한다.',!on]]);
const active=ruler(true),inactive=ruler(false);
assert.equal(currentCritBreakdown(active).rate,85);
assert.equal(currentCritBreakdown(active).local[0].crit,20);
assert.deepEqual(currentCritBreakdown(inactive).local,[]);
near(evaluate(active).base,1.85);
near(evaluate(active).skills.at(-1),2.05);
const rank=(m,value)=>coreRanking(m,'331',[{name:'성운멸쇄권',value}]).result.rows;
assert.equal(rank(active,60).length,5);
assert.deepEqual(rank(active,0),rank(inactive,0));
// At 85% all five candidates can keep 16 crit points. Also test the
// crossover where moving crit into prowess is competitive.
const at70=m=>rank({...m,crit:70},60);
assert.notDeepEqual(at70(active).map(x=>x.allocation),at70(inactive).map(x=>x.allocation));
for(const skill of ['천기심권','파천섬광','연의붕권'])
  assert.equal(statTripodCrit('브레이커',skill,'한계 돌파','포스 건틀릿을 강화시켜 치명타 적중률이 15.0% 증가한다.').crit,15);
assert.deepEqual(statTripodCrit('인파이터','천지파권','충격 폭발',explosion),{});
assert.equal(statTripodCrit('브레이커','성운멸쇄권','충격 폭발',explosion.replace(/<[^>]*>/g,'').replace('20.0','12.3')).crit,12.3);
for(const [job,skill,name,text,rate] of [
  ['아르카나','셀레스티얼 레인','급소 타격','스킬 및 스택트 효과의 치명타 적중률이 45.0% 증가한다.',45],
  ['블래스터','미사일 폭격','급소 폭격','치명타 적중률이 40.0% , 적에게 주는 피해가 30.0% 증가한다.',40],
  ['호크아이','스파이럴 애로우','동료','치명타 확률이 40.0% 증가한다.',40],
  ['블래스터','공중 폭격','전기 폭격','[뇌] 속성으로 변경되고, 치명타 적중 확률이 60.0% 증가한다.',60],
  ['데모닉','님블컷','뇌전 공격','[뇌] 속성으로 변경되고 치명타 적중률 70.0% 증가한다.',70]
]) assert.equal(statTripodCrit(job,skill,name,text).crit,rate);
for(const [skill,name,text] of [
  ['마운틴 크래쉬','지진파','추가 타격은 치명타 적중률이 20.0% 증가한다.'],
  ['진 용출권','작렬하는 주먹','내려찍는 추가 공격의 치명타 적중률이 80.0% 증가하고, 치명타 피해가 100.0% 증가한다.'],
  ['스나이프','동료','퍼펙트 존 성공 시 치명타 적중률이 40.0% 증가한다.'],
  ['철량추','지면 강타','내려찍는 공격은 항상 치명타로 적중한다.']
]) {
  const sample=model('창술사','절제',skill,[[name,text]]);
  assert.equal(currentCritBreakdown(sample).local.length,0);
  assert.equal(sample.dealer.conditionalCrit.length,1);
}
for(const join of [' 증가하고, ',' 증가하고 ',' , ']) {
  const dagger=model('리퍼','갈증','스피닝 대거',[['치명적인 단검','치명타 적중률이 15.0%'+join+'치명타 피해가 100.0% 증가한다.']]);
  near(evaluate(dagger).skills.at(-1),3);
}
const conditionalDamage=model('리퍼','갈증','피니쉬 스텝',[['그림자 맹수','치명타 적중률이 30.0% 증가한다. 페르소나 상태에서 공격 적중 시 치명타 피해가 15.0% 증가한다.']]);
assert.equal(conditionalDamage.dealer.skills.at(-1).damage,0);
const forced=model('창술사','절정','적룡포',[['파괴하는 창','공격이 항상 치명타로 적중하며 모든 치명타 발생 확률 1% 당 피해량이 0.6% 증가한다. 치명타 피해가 60.0% 증가한다.']]);
near(evaluate(forced).skills.at(-1),2.6*(1+85*.006));
const roar=model('배틀마스터','초심','용맹의 포효',[
  ['급소 노출','공격 적중 시 대상의 치명타 저항률이 24.0 초간 9.0% 감소한다.'],
  ['패왕의 잔상','용맹의 포효 효과의 지속시간이 4.0 초 증가한다.']
],'스킬 시전 시 8.0 초 동안 치명타 적중률이 20.0% 증가한다.');
near(currentCritBreakdown(roar).rate,85+20+9);
near(evaluate(roar).crit,85+20*12/16+9);
const pet=model('서머너','상급 소환사','슈르디',[['빛의 성장','소환 중 마스터의 치명타 적중률을 11.8% 증가시킨다.']],'슈르디는 20 초 동안 이동한다.',30);
near(evaluate(pet).crit,85+11.8*20/24);
const bard=model('바드','진실된 용맹','천상의 연주',[['나를 위한 연주','자신의 치명타 적중률이 20.0 초 동안 20.0% 증가한다.']]);
near(evaluate(bard).crit,105);
const peace=statScope('건슬링어','피스메이커',[
  {name:'피스메이커 - 샷건',text:'치명타 적중률이 10.0% 증가'},
  {name:'평화주의자',text:'평화주의자로 변경되고 모든 스탠스에서 치명타 적중률 15.0% 증가'}
],[],{},[]);
assert.equal(peace.scope.crit,15);
console.log('스킬 전용·조건부·확정 치명, 자기 버프 및 TOP 5 검증 통과');
