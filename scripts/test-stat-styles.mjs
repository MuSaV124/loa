import assert from 'node:assert/strict';
import { engravings } from '../public/home-ranking-data.js';
import { optimizerProfile,rankStats,rankSupport,compareStatShares,STAT_NAMES } from '../public/stat-optimizer.js';
import { dealerSettings } from '../public/dealer-stats.js';
import { coreChoices,coreRanking } from '../public/core-optimizer.js';
import { coreIndex,observations } from '../public/core-observations.js';

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,actual+' vs '+expected);
const base={step:[100,100,100,100],minimum:[0,0,0,0],role:'dealer'};
function sample(job,style,passives={},spec=[]) {
  const values=[1836,75,1077,679];
  const tooltips=[['치명타 적중률이 65.71% 증가합니다.'],spec,
    ['공격 속도가 18.50% 증가합니다.','이동 속도가 18.50% 증가합니다.','재사용 대기시간이 23.12% 감소합니다.'],[]];
  return optimizerProfile({
    profile:{CharacterClassName:job,Stats:STAT_NAMES.map((Type,i)=>({Type,Value:values[i],Tooltip:tooltips[i]}))},
    arkPassive:{Title:style,Stats:STAT_NAMES.map((Name,i)=>({Name,Point:[16,0,10,6][i]})),
      Styles:Object.entries(passives).map(([Name,Tooltip])=>({Name,IsLearned:true,Tooltip}))}
  });
}
assert.equal(engravings.length,58);
assert.equal(Object.keys(coreIndex).length,58);
const seen=new Set();
for (const [style,code,target,rows] of observations) {
  const id=style+code;
  assert.ok(!seen.has(id),id);
  seen.add(id);
  assert.ok(coreIndex[style].codes.includes(code),id);
  const names=[target].flat();
  assert.equal(new Set(names).size,names.length,id);
  assert.ok(rows.length>0,id);
  for (const [post,mode,...values] of rows) {
    assert.ok(Number.isInteger(post)&&mode,id);
    assert.equal(values.length,names.length,id);
    assert.ok(values.every(x=>x>0)&&values.reduce((a,b)=>a+b,0)<=100,id);
  }
}
assert.equal(new Set(engravings.map(x=>x.job)).size,31);
for(const {job,name} of engravings) {
  const m=sample(job,name);
  assert.equal(m.role,'dealer',name);
  const catalog=coreIndex[name];
  assert.equal(catalog.job,job);
  assert.equal(catalog.names.length,9);
  assert.ok(catalog.codes.length>0);
  assert.equal(coreChoices(m,[])[0].code,'');
  for(const code of catalog.codes) {
    assert.match(code,/^[123]{3}$/);
    const slots=Array.from(code,(n,i)=>({Name:'질서의 '+'해달별'[i]+' 코어 : '+catalog.names[3*i+Number(n)-1]})).reverse();
    const choices=coreChoices(m,[{Name:'혼돈의 해 코어 : 공격'},...slots]);
    assert.equal(choices[0].code,code,name);
    assert.ok(choices[0].equipped);
    assert.equal(choices.filter(c=>c.code===code).length,1);
    assert.equal(coreChoices(m,slots.slice(1))[0].code,'');
    const targets=observations.find(x=>x[0]===name&&x[1]===code)?.[2];
    const skills=targets?[targets].flat().map(name=>({name})):[];
    const testModel={...m,dealer:{...m.dealer,skills}};
    const {result,applied}=coreRanking(testModel,code);
    assert.equal(applied.length,skills.length,name);
    assert.equal(result.rows.length,5,name);
    assert.ok(result.rows.every((x,i)=>Number.isFinite(x.score)&&(!i||x.score<=result.rows[i-1].score)));
  }
  const config={...base,...dealerSettings(m)};
  const cases=compareStatShares(m,config);
  assert.deepEqual(cases.map(x=>x.share),[0,25,50,75,100],name);
  for(const r of cases) {
    assert.equal(r.allocation.reduce((a,b)=>a+b),32);
    assert.ok(Number.isFinite(r.score)&&r.score>=1-1e-10,name);
  }
}
for(const [job,style] of [['바드','절실한 구원'],['도화가','만개'],['홀리나이트','축복의 오라'],['발키리','해방자']]){
  const m=sample(job,style);
  assert.equal(m.role,'support');
  assert.equal(rankSupport(m,base).theoretical.rows.length,5);
}
const sura=sample('브레이커','수라의 길',{
  '전면전':'치명타 적중률이 15.0% 증가한다.',
  '치명적인 주먹':'수라결 기본 공격은 모든 치명타 발생 확률 1.0% 당 적에게 주는 피해량이 2.0% 증가한다. 피해량 증가 효과는 최대 200.0%까지 적용된다.'
},['권왕태세 시 충격 스킬의 피해량이 6.92% 증가합니다.']);
assert.equal(sura.damage.length,0);
assert.equal(coreRanking(sura,'322').applied.length,0);
assert.deepEqual(coreRanking(sura,'322').result.rows,rankStats(sura,base).rows);
const hawkSample=sample('호크아이','죽음의 습격',{
  '날카로운 화살':'치명타 발생 확률 1%당 데들리 애로우의 치명타 피해량이 1% 증가하며 항상 치명타',
});
const hawk222=coreRanking(hawkSample,'222');
near(hawk222.applied[0].value,21.39);
near(coreRanking(hawkSample,'311').applied[0].value,45.94);
assert.deepEqual(hawk222.result.rows,coreRanking(hawkSample,'222').result.rows);
assert.notDeepEqual(hawk222.result.rows,coreRanking(hawkSample,'311').result.rows);
assert.equal(coreRanking(hawkSample,'333').applied.length,0);
assert.equal(coreRanking({...hawkSample,job:'브레이커'},'222').applied.length,0);
const choices=over=>rankStats(sura,{...base,minimum:[11,0,16,5],extra:35,...over});
const freq=(100-23.12)/(100-23.12*1677/1077);
const crit=35+65.71*1336/1836;
const normal=(1+crit/100)/(1+1.0071)*(1+579*.000286)/(1+679*.000286);
const special=normal*(1+2*crit/100)/3;
near(choices({shares:[0]}).rows[0].score,normal*freq);
near(choices({shares:[100]}).rows[0].score,special);
// No skills in this fixture. The special portion stays fixed without cooldown evidence.
near(choices({shares:[50]}).rows[0].score,.5*normal*freq+.5*special);
near(choices({fixed:100}).rows[0].score,normal);
assert.equal(choices({shares:[100]}).projection,null);
assert.ok(choices({fixed:51,shares:[50]}).reason);
assert.ok(choices({rotation:101}).reason);
const rain=sample('기상술사','이슬비',{'단련':'우산 스킬 사용 후 치명타 적중률이 8.0 초간 5.0% 증가하고, 기상 스킬 사용 후 치명타 피해량이 8.0 초간 20.0% 증가한다.'});
assert.ok(rankStats(rain,{...base,shares:[70,40]}).reason);
assert.deepEqual(rain.dealer.skills.map(x=>[x.crit||0,x.damage||0]),[[5,0],[0,20]]);
const wind=sample('기상술사','질풍노도',{'기민함':'기본 공격 속도 증가량 %의 120.0% 만큼 치명타 피해량이 증가하고 기본 이동 속도 증가량 %의 30.0% 만큼 치명타 적중률이 증가한다.'});
near(rankStats(wind,base).applied.crit,65.71+18.5*.3);
near(rankStats(wind,base).applied.critical,200+18.5*1.2);
const deadeye=sample('데빌헌터','핸드거너',{},['핸드건 스킬의 치명타 피해량이 8.00% 증가합니다.','샷건 스킬의 피해량이 5.00% 증가합니다.']);
assert.equal(deadeye.damage.length,0);
assert.equal(rankStats(deadeye,{...base,shares:[100],effect:-2}).count,3281);
assert.ok(rankStats(deadeye,{...base,shares:[0],effect:-2}).reason);
const hawk=sample('호크아이','죽음의 습격',{'날카로운 화살':'모든 치명타 발생 확률 1.0%당 데들리 애로우의 치명타 피해량이 2.5% 증가하고, 항상 치명타가 발생한다.'});
near(rankStats(hawk,base).applied.skills[0],2+.6571*2.5);
console.log('31 classes, 62 styles, cycle weighting, passive scope, crit conversion and skill shares passed');
