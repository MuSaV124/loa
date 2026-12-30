import assert from 'node:assert/strict';
import { petProfile, petSettings, setPetSettings } from '../public/pet-effects.js';
import { baseline, project } from '../public/upgrade.js';
import {currentCritBreakdown} from '../public/dealer-stats.js';
import {STAT_NAMES,allocations,optimizerProfile,rankStats,rankSupport} from '../public/stat-optimizer.js';

const all = [...allocations()];
assert.equal(all.length,3281);
assert.equal(new Set(all.map(x=>x.join(','))).size,3281);
for (const a of all) {
  assert.equal(a.reduce((x,y)=>x+y),32);
  assert.ok(a.every(x=>Number.isInteger(x) && x>=0 && x<=16));
}
assert.deepEqual([...allocations([16,16,0,0])],[[16,16,0,0]]);
const mock = {
  profile:{CharacterClassName:'바드',Stats:[
    {Type:'치명',Value:'76',Tooltip:['치명타 적중률이 <font>2.72%</font> 증가합니다.']},
    {Type:'특화',Value:'1275',Tooltip:['세레나데 게이지 획득량이 21.88% 증가합니다.','용맹의 세레나데 버프 효율이 23.71% 증가합니다.',
      '각성 스킬의 피해량이 27.87% 증가합니다.','받는 피해량이 8% 증가합니다.']},
    {Type:'신속',Value:'1837',Tooltip:['공격 속도가 31.55% 증가합니다.','스킬 재사용 대기시간이 39.44% 감소합니다.']},
    {Type:'기량',Value:'479'}]},
  arkPassive:{Title:'절실한 구원', Stats:STAT_NAMES.map((Name,i)=>({Name,Point:[0,12,16,4][i]}))}
};
// One +160 pet in profile totals. Switching it never changes the 32P budget.
{
  const data=structuredClone(mock);
  data.profile.CombatPower='10,000';
  data.part2={stats:data.profile.Stats.map(x=>({name:x.Type,value:x.Value})),gear:[],gems:[]};
  const original=structuredClone(data);
  const base=baseline(data,100);
  assert.equal(petProfile(data).source,'신속');
  assert.deepEqual(optimizerProfile(data).values,[76,1275,1837,479]);
  const choose=to=>setPetSettings(data,{...petSettings(data),to});
  for(const to of STAT_NAMES) {
    assert.ok(choose(to));
    const model=optimizerProfile(data);
    assert.deepEqual(model.values,[76,1275,1677,479].map((v,i)=>v+(STAT_NAMES[i]===to?160:0)));
    assert.equal(model.crit, to==='치명'?2.72*236/76:2.72);
    assert.equal(model.cdr, to==='신속'?39.44:39.44*1677/1837);
    assert.equal(model.buff.value, to==='특화'?23.71*1435/1275:23.71);
    assert.equal(baseline(data,100).power,base.power);
    assert.equal(baseline(data,100).stats,base.stats);
  }
  assert.ok(choose(''));
  assert.equal(baseline(data,100).power,project(base,[{stats:-160}]).after);
  assert.ok(!choose('체력'));
  assert.ok(!setPetSettings(data,{...petSettings(data),from:'치명'}));
  assert.ok(setPetSettings(data,{...petSettings(data),mainPct:0,attackPct:.7,to:null}));
  assert.equal(baseline(data,100).mainPct,base.mainPct-1);
  assert.equal(baseline(data,100).bonus,.7);
  assert.deepEqual(data,original);
  assert.equal(petSettings(original).attackPct,1);
  original.profile.Stats[2].Value='1677';
  original.part2.stats[2].value='1677';
  const off=baseline(original,100);
  assert.equal(petProfile(original).source,'');
  assert.ok(setPetSettings(original,{...petSettings(original),to:'기량'}));
  assert.equal(baseline(original,100).power,project(off,[{stats:160}]).after);
  const unclear=structuredClone(data);
  unclear.profile.Stats[0].Value='236';
  assert.equal(petProfile(unclear).source,null);
  assert.ok(!setPetSettings(unclear,{...petSettings(unclear),to:'기량'}));
  const dex=structuredClone(original);
  dex.profile.Stats[3].Value='639';
  assert.equal(petProfile(dex).source,'기량');
}
const m=optimizerProfile(mock);
m.party.skills[0].cd=24;
m.party.skills[0].haste=m.party.skills[1].haste=24;
m.party.passive=5;
m.party.mana=10;
assert.equal(m.role,'support');
assert.equal(m.damage.length,1);
assert.equal(m.gauge.value,21.88);
assert.equal(m.buff.value,23.71);
assert.equal(m.cdr,39.44);
assert.equal(m.crit,2.72);
for(const [job,support,dealer] of [['바드','절실한 구원','진실된 용맹'],['도화가','만개','회귀'],['홀리나이트','축복의 오라','심판자'],['발키리','해방자','빛의 기사']]) {
  const model = title=>optimizerProfile({...mock,profile:{...mock.profile,CharacterClassName:job},arkPassive:{...mock.arkPassive,Title:title}});
  assert.equal(model(support).role,'support');
  assert.equal(model(dealer).role,'dealer');
}
assert.equal(optimizerProfile({...mock,part2:{legacy:true}}),null);
assert.equal(optimizerProfile({...mock,arkPassive:{Stats:[]}}),null);
const cfg={role:'support',step:[100,100,100,100],minimum:[0,0,0,0]};
const both={...cfg,attackEfficiency:98.5,identityEfficiency:85,brandEfficiency:99};
const {measured,theoretical}=rankSupport(m,both);
for (const list of [measured,theoretical]) {
  assert.equal(list.count,3281);
  assert.equal(list.rows.length,5);
  assert.ok(list.rank>0);
  assert.ok(list.rows[0].score>=1);
  assert.ok(list.rows.every(r=>r.efficiencies.every(x=>x>=0&&x<=100)));
  assert.equal(new Set(list.rows.map(x=>[x.allocation[1],x.allocation[3]].join(','))).size,5);
  assert.ok(list.rows.every((x,i,rows)=>!i||x.score<=rows[i-1].score));
}
assert.ok(theoretical.rows[0].allocation[2]>0);
assert.notDeepEqual(theoretical.rows[0].allocation,measured.rows[0].allocation);
assert.deepEqual(theoretical.rows[0].efficiencies.slice(1),[100,100]);
assert.ok(theoretical.rows[0].efficiencies[0]<100);
assert.ok(theoretical.rows[0].cycle.attack.gap>0);
for (const name of ['attackEfficiency','identityEfficiency','brandEfficiency']) {
  const changed=rankSupport(m,{...both,[name]:0});
  assert.deepEqual(changed.theoretical,theoretical);
  if(name!=='brandEfficiency') assert.notEqual(changed.measured.rows[0].score,measured.rows[0].score);
  else assert.notEqual(changed.measured.baseline,measured.baseline);
  for (const v of [null,undefined,NaN,Infinity,-1,101,'']) {
    const invalid=rankSupport(m,{...both,[name]:v});
    assert.ok(invalid.measured.reason);
    assert.deepEqual(invalid.theoretical,theoretical);
  }
}
const zeros={...cfg,attackEfficiency:0,identityEfficiency:0,brandEfficiency:0};
assert.ok(rankSupport(m,zeros).measured.reason);
const brandOnly=rankStats(m,{...zeros,brandEfficiency:100});
assert.equal(brandOnly.rows[0].score,1);
assert.equal(brandOnly.rank,1);
assert.equal(rankStats({...m,buff:null},both).count,201);
assert.ok(rankStats({...m,buff:null},both).rows.every(r=>r.allocation[1]===12));
assert.ok(rankSupport({...m,cdr:null},both).theoretical.reason);
assert.ok(rankSupport({...m,cdr:null},both).measured.reason);
const constrained=rankSupport(m,{...both,minimum:m.points});
for (const r of Object.values(constrained)) {
  assert.equal(r.rows[0].score,1);
  assert.equal(r.count,1);
}
const sample=rankStats(m,{...both,minimum:[0,13,15,4]}).rows[0];
const freq=(100-39.44)/(100-39.44*1737/1837);
const expected=[98.5,85*freq*(100+0.12*0.14305*1375)/(100+0.12*0.14305*1275),99];
assert.ok(expected.every((x,i)=>Math.abs(x-sample.efficiencies[i])<1e-9));
const identityFactor=(stat,rate)=>1+0.15*(1+0.13*0.14305*stat/100)*rate/100;
assert.ok(Math.abs(sample.score-identityFactor(1375,expected[1])/identityFactor(1275,85))<1e-10);
const slower={...m,points:[0,12,12,8],values:[76,1275,1437,879],cdr:30.85};
const capped=rankStats(slower,{...cfg,attackEfficiency:100,identityEfficiency:100,brandEfficiency:100,minimum:[0,12,16,4]});
assert.deepEqual(capped.rows[0].efficiencies,[100,100,100]);
const dealer={...cfg,role:'dealer',critical:200,rotation:100,extra:70,effect:0,share:50};
assert.equal(rankStats(m,dealer).count,3281);
for(const c of [both,dealer]) {
  const result=rankStats(m,{...c,minimum:m.points});
  assert.equal(result.count,1);
  assert.equal(result.rows[0].score,1);
  const rows=rankStats(m,c).rows;
  assert.ok(rows.every((x,i)=>!i||x.score<=rows[i-1].score));
}
const a=rankStats(m,{...dealer,rotation:0,minimum:[1,12,15,4]}).rows[0];
assert.ok(Math.abs(a.score-(1+(70+2.72*176/76)/100)/1.7272)<1e-10);
const b=rankStats(m,{...dealer,minimum:[0,13,15,4]}).rows[0];
assert.ok(Math.abs(b.parts[1]-(1+0.5*(27.87*100/1275)/127.87))<1e-10);
for(const invalid of [{minimum:[-1,0,0,0]},{minimum:[0,16,16,1]},{step:[0,100,100,100]}]) {
  const pair=rankSupport(m,{...both,...invalid});
  assert.ok(pair.measured.reason && pair.theoretical.reason);
}
assert.ok(rankStats(m,{...dealer,share:NaN}).reason);
assert.ok(rankStats({...m,cdr:undefined},dealer).reason);
// Percentage inputs below are percentage points. Skill weights are current damage shares.
const arcana={
  profile:{CharacterClassName:'아르카나',Stats:[
    {Type:'치명',Value:632,Tooltip:['치명타 적중률이 22.61% 증가합니다.']},
    {Type:'특화',Value:32,Tooltip:['루인 스킬 피해량이 1.60% 증가합니다.']},
    {Type:'신속',Value:1792,Tooltip:['이동 속도가 30.78% 증가합니다.','스킬 재사용 대기시간이 38.48% 감소합니다.']},
    {Type:'기량',Value:1036}]},
  arkPassive:{Title:'황제의 칙령',Stats:STAT_NAMES.map((Name,i)=>({Name,Point:[6,0,16,10][i]})),
    Styles:[{Name:'황제의 칙령',IsLearned:true,Tooltip:'각성기를 제외한 스킬의 재사용 대기시간이 10.0% 감소한다.'}]},
  part2:{books:[{name:'아드레날린',description:'최대 중첩 도달 시 치명타 적중률이 추가로 20.00% 증가한다.'},
    {name:'돌격대장',description:'이동속도 증가량의 48.00% 만큼 피해가 증가한다.'}],skills:[{name:'리턴',api:12}]},
  skills:[{Name:'리턴',HasteGem:{Tooltip:'재사용 대기시간 24% 감소'},Tripods:[
    {IsSelected:true,Tooltip:'대상의 치명타 저항률이 18.0초간 9.0% 감소한다.'},
    {IsSelected:true,Tooltip:'치명타 적중률이 40.0% 증가하고, 적중 시 7.0초간 적에게 주는 치명타 피해가 77.5% 증가한다.'},
    {IsSelected:false,Tooltip:'치명타 피해량이 100.0% 증가한다.'}]}]
};
const ar=optimizerProfile(arcana);
const options={...cfg,role:'dealer'};
const optimize=overrides=>rankStats(ar,{...options,...overrides});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' != '+b);
const theory=optimize({});
assert.equal(theory.count,153);
assert.deepEqual(theory.rows[0].allocation,[14,0,16,2]);
near(theory.applied.crit,51.61);
const stacked=structuredClone(arcana);
stacked.skills.push({Name:'스트림 오브 엣지',Tripods:[
  {IsSelected:true,Tooltip:'적중 시 마다 아르카나의 치명타 적중률이 3.0 초간 5.5% 씩 최대 27.6% 까지 증가한다.'},
  {IsSelected:false,Tooltip:'아르카나의 치명타 적중률이 최대 95% 증가한다.'}
]},{Name:'보조 스킬',Tripods:[{IsSelected:true,Tooltip:'치명타 저항률이 5초간 7% 감소한다.'}]});
const arcModel=optimizerProfile(stacked);
const critInfo=currentCritBreakdown(arcModel);
near(critInfo.rate,22.61+20+9+27.6);
for (const {stats} of theory.rows) {
  near(currentCritBreakdown(arcModel,stats).rate,22.61*stats[0]/632+20+9+27.6);
}
const gale={...arcModel,dealer:{...arcModel.dealer,passive:{msToCrit:50}}};
near(currentCritBreakdown(gale,[632,32,892,1936]).rate,critInfo.rate+30.78*892/1792*0.5);
assert.equal(currentCritBreakdown({...arcModel,values:[0,32,1792,1036]},ar.values),null);
assert.equal(currentCritBreakdown(arcModel,[NaN,32,1792,1036]),null);
assert.deepEqual(currentCritBreakdown(arcModel),critInfo);
assert.deepEqual(critInfo.rows.map(r=>r.name),['자치적','아드레날린','리턴','스트림 오브 엣지']);
assert.equal(critInfo.local[0].crit,40);
assert.deepEqual(rankStats(arcModel,options).rows,theory.rows);
assert.equal(currentCritBreakdown({...arcModel,crit:undefined}),null);
assert.equal(currentCritBreakdown({...arcModel,crit:NaN}),null);
assert.equal(currentCritBreakdown({...arcModel,crit:0}).rows[0].value,0);
near(theory.applied.critical,277.5);
near(theory.applied.captain,1+0.48*0.3078);
near(theory.rows[0].score,(1+(22.61*1432/632+29)*.01775)/(1+.5161*1.775)*(1+236*.000286)/(1+1036*.000286));
assert.equal(optimize({minimum:ar.points,shares:[30]}).rows[0].score,1);
near(optimize({minimum:[16,0,0,16]}).applied.critical,277.5);
const slow=optimize({minimum:[16,0,0,16],shares:[100]}).rows[0];
const timed=77.5*7/(12*.76*.9*(1-.3848*192/1792));
near(slow.parts[0],(1+(22.61*1632/632+69)*(100+timed)/10000)/(1+.9161*1.775)*(1+1636*.000286)/(1+1036*.000286));
near(slow.parts[3],(1+.48*.3078*192/1792)/theory.applied.captain);
near(optimize({minimum:[16,0,0,16],moveExtra:40}).rows[0].parts[3],1);
near(optimize({buffRates:[0,0]}).rows[0].score,1.004088530389212);
assert.equal(optimize({effect:0,share:30}).count,3281);
for(const invalid of [{effect:0,share:0},{shares:[101]},{uptime:-1},{buffRates:[100,NaN]},{stream:1}])
  assert.ok(optimize(invalid).reason);
const breaker=structuredClone(arcana);
breaker.profile.CharacterClassName='브레이커';
breaker.arkPassive.Styles=[
  {Name:'전면전',IsLearned:true,Tooltip:'치명타 적중률이 15% 증가한다.'},
  {Name:'무아지경',IsLearned:true,Tooltip:'수라결 : 공격속도 및 이동속도가 15.0% 증가한다.'},
  {Name:'치명적인 주먹',IsLearned:true,Tooltip:'수라결 기본 공격은 모든 치명타 발생 확률 1.0% 당 적에게 주는 피해량이 2.0% 증가한다. 피해량 증가 효과는 최대 200.0%까지 적용된다.'}
];
breaker.skills=[];
breaker.part2.books.push({name:'예리한 둔기',description:'치명타 피해량이 52.00% 증가한다.'});
const sura=optimizerProfile(breaker);
const punch=rankStats(sura,{...options,shares:[100],extra:90});
near(punch.applied.skills[0],(1+1.3261*1.52)*3);
assert.equal(sura.dealer.passive.crit,15);
const asuraCrit=currentCritBreakdown({...sura,crit:65.71});
near(asuraCrit.rate,100.71);
assert.deepEqual(asuraCrit.rows.map(r=>[r.name,r.value]),[['자치적',65.71],['전면전',15],['아드레날린',20]]);
near(currentCritBreakdown({...sura,crit:65}).rate,100);
const projected={...sura,crit:65.71,values:[1836,75,1677,79]};
near(currentCritBreakdown(projected,[1336,75,1677,579]).rate,65.71*1336/1836+35);
near(currentCritBreakdown({...projected,values:[1736,75,1677,179]},projected.values).rate,65.71*1836/1736+35);
breaker.arkPassive.Styles[0].IsLearned=false;
assert.equal(optimizerProfile(breaker).dealer.passive.crit,0);
breaker.profile.CharacterClassName='아르카나';
assert.equal(optimizerProfile(breaker).dealer.skills.length,0);
console.log('32P combinations, profile tooltips, role selection, contribution, cooldown and error handling passed');
