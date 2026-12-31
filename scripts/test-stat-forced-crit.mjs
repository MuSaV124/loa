import assert from 'node:assert/strict';
import {coreRanking,shareOptions} from '../public/core-optimizer.js';
import {dealerProfile,currentCritBreakdown} from '../public/dealer-stats.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);
const passive=(Name,Tooltip,IsLearned=true)=>({Name,Tooltip,IsLearned});
const tripod=(Name,Tooltip,IsSelected=true)=>({Name,Tooltip,IsSelected});
function model(job,style,skills,Styles=[],crit=50) {
  const data={profile:{CharacterClassName:job},arkPassive:{Title:style,Styles},skills,
    part2:{skills:skills.filter(s=>s.SkillType!==102).map(s=>({name:s.Name,api:20}))}};
  return {job,style,role:'dealer',dealer:dealerProfile(data,0,0),crit,cdr:10,
    points:[10,16,3,3],values:[1076,1835,377,379],spec:[],damage:[]};
}
const direct=(m,name,value=60)=>coreRanking(m,'111',[{name,value}]);
function multiplier(m,name) {
  const {result,status}=direct(m,name);
  assert.equal(status,'직접 입력',name);
  assert.equal(result.rows.length,5);
  const index=m.dealer.skills.findIndex(s=>s.name===name);
  assert.ok(index>=0);
  return result.applied.skills[index];
}

const draw=['궁니르','이그니션 드로우','스텔라 트레이스','트라이 벡터'];
const release=passive('퍼펙트 릴리즈','치명타 피해가 60.0% 감소하지만, 드로우 조작 스킬이 모든 치명타 발생 확률 1.0%당 적에게 주는 피해가 0.7% 증가하고, 치명타 적중률과 관계없이 항상 치명타가 발생한다.');
const skills=draw.map((Name,i)=>({Name,Level:10,Type:'드로우',SkillType:[102,1,0,0][i]}));
skills.push({Name:'블리츠 샷',Level:10,Type:'일반',SkillType:0});
const bow=model('트레이서','셀레스티얼 보우',skills,[release]);
assert.ok(!bow.dealer.timing.rows.some(s=>s.name==='궁니르'));
assert.equal(currentCritBreakdown(bow).rate,50);
assert.equal(currentCritBreakdown(bow).local.length,4);
assert.equal(direct(bow,'궁니르').applied[0].separate,true);
assert.equal(direct(bow,'이그니션 드로우').applied[0].separate,false);
for (const crit of [0,50,99.99,100,120]) {
  const m={...bow,crit};
  // Guaranteed critical hit, but the conversion uses the original rate in %.
  for(const name of [...draw,'드로우 조작 스킬']) near(multiplier(m,name),1.4*(1+crit*.007));
  near(direct(m,'블리츠 샷').result.applied.base,1+.4*crit/100);
}
assert.deepEqual(direct(bow,'궁니르',0).result.rows,direct(bow,'블리츠 샷',0).result.rows);
const preset=coreRanking(bow,'111');
assert.deepEqual(direct(bow,'드로우 조작 스킬',preset.applied[0].value).result.rows,preset.result.rows);
for(const name of draw) {
  const both=[{name:'드로우 조작 스킬',value:50},{name,value:20}];
  for(const rows of [both,[...both].reverse()]) assert.match(coreRanking(bow,'111',rows).result.reason,/묶음/);
}
const split=coreRanking(bow,'111',draw.map((name,i)=>({name,value:[60,15,12,8][i]})));
assert.equal(split.applied.length,4);
// At fixed identity frequency only 40% of the mix benefits from normal cooldowns.
// Verify the 60% identity hit term against an independent formula for each suggestion.
for(const row of direct(bow,'궁니르').result.rows) {
  const crit=bow.crit*row.stats[0]/bow.values[0];
  const hit=.6*(1+crit*.007)/1.35+.4*(1+crit*.004)/1.2;
  near(row.parts[0],hit*(1+row.stats[3]*.000286)/(1+bow.values[3]*.000286));
}
for(const [style,learned] of [['셀레스티얼 보우',false],['퀘이사 프로토콜',true]]) {
  const other=model('트레이서',style,skills,[{...release,IsLearned:learned}]);
  assert.ok(!other.dealer.skills.some(s=>s.forced));
}
const converted=structuredClone(skills);
converted[2].Tripods=[tripod('별빛 역류','일반 조작으로 변경되고, 재사용 대기 시간이 7.0 초 감소한다.')];
converted[0].Type=undefined;
converted[0].Tooltip=JSON.stringify({Element_001:{value:{name:'<font>드로우</font>'}}});
const changed=model('트레이서','셀레스티얼 보우',converted,[release]);
assert.ok(!changed.dealer.skills.some(s=>s.name==='스텔라 트레이스'&&s.forced));
near(multiplier(changed,'궁니르'),1.89);
const hawk=model('호크아이','죽음의 습격',[{Name:'데들리 애로우',SkillType:102}],
  [passive('날카로운 화살','모든 치명타 발생 확률 1.0% 당 데들리 애로우의 치명타 피해량이 2.5% 증가하고, 항상 치명타가 발생한다.')]);
near(multiplier(hawk,'데들리 애로우'),3.25);
assert.equal(hawk.dealer.skills.filter(s=>s.name==='데들리 애로우').length,1);

const convert=' 항상 치명타로 적중하며 모든 치명타 발생 확률 1% 당 피해량이 0.6% 증가한다.';
for(const [Name,pick,text,expected] of [
  ['퀵 스텝','급소 사격','모든 공격이 반드시 치명타로 적중하며, 치명타 피해량이 100.0% 증가한다.',3],
  ['사두룡격','그림자 찌르기','공격이'+convert,2*1.3],
  ['적룡필살','관통 필살','공격이'+convert,2*1.3],
  ...['굉열파','적룡포','유성강천'].map(s=>[s,s==='유성강천'?'강력한 마무리':'파괴하는 창','공격이'+convert+' 치명타 피해가 60.0% 증가한다.',2.6*1.3]),
  ['절룡세','급소 강타','찌르는 공격이'+convert,2*1.3],
  ['철량추','지면 강타','내려찍는 공격은 올려차는 공격과 동일한 피해를 입히고,'+convert,(1.5+2*1.3)/2],
]) {
  const gun=Name==='퀵 스텝';
  const pickModel=on=>model(gun?'건슬링어':'창술사',gun?'피스메이커':'절정',
    [{Name,Level:10,SkillType:Name==='적룡필살'?1:0,Tripods:[tripod(pick,text,on)]}]);
  const active=pickModel(true),off=pickModel(false);
  assert.ok(shareOptions(active,'').includes(Name));
  near(multiplier(active,Name),expected);
  assert.equal(currentCritBreakdown(active).rate,50);
  assert.ok(!off.dealer.skills.some(s=>s.name===Name));
  assert.deepEqual(direct(active,Name,0).result.rows,direct(off,Name,0).result.rows);
}
console.log('13 forced critical skills, independent hit checks, scope and manual shares passed');
