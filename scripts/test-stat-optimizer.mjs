import assert from 'node:assert/strict';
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
console.log('32P combinations, profile tooltips, role selection, contribution, cooldown and error handling passed');
