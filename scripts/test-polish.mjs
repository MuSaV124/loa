import assert from 'node:assert/strict';
import { polishLine, polishEstimate } from '../public/polish-model.js';
import { reference } from './upgrade-fixture.mjs';
import { candidates } from '../public/upgrade.js';

function near(actual,expected) {
  assert.ok(Math.abs(actual-expected)<1e-8, actual+' vs '+expected);
}

// Sum the probability of still needing another roll after the initial
// opening, keeping ordinary and permanent-flash states separate.
function forward(typeChance, acceptable) {
  let ordinary=1, locked=0, paid=0;
  for(let n=0;n<1500;n++) {
    locked=(locked+ordinary*.05)*(1-typeChance);
    ordinary*=.95*(1-typeChance*acceptable/6);
    paid+=ordinary+locked;
  }
  return paid;
}
const cases=[
  ['무기',1,'무기 공격력 +0.90%',.05,0],
  ['완갑',2,'기본 공격력 +600',.08,6],
  ['성물',4,'무기 공격력 +0.36%',.05,5],
  ['투구',3,'극대화 +9',.05,2],
  ['허리띠',5,'가호 +15',.05,0],
  ['인장',5,'성흔 +30',.05,1],
  ['팔찌',3,'숙련도 +6',.05,5],
  ['하의',4,'힘 / 민첩 / 지능 +1820',.12,4],
  ['장갑',4,'최대 생명력 +262',.25,3],
  ['무기',3,'최대 마나 +36',.25,3],
  ['반지',3,'무력화 피해 +0.33%',.25,0],
  ['귀걸이',5,'무기 공격력 +0.18%',.08,4],
];
for(const [slot,pos,text,p,k] of cases) {
  near(polishLine(slot,pos,text,'recreate').attempts,forward(p,k));
  near(polishLine(slot,pos,text,'same').attempts,k===0 ? 0 : 19+1/p);
}
near(polishLine('무기',2,'최대 생명력 +1500','recommended').gold,20000);
near(polishLine('상의',1,'기본 공격력 +200','recommended').gold,11700);
assert.equal(polishLine('인장',3,'최대 마나 +72','recommended',true).goal,'성흔 +45');
assert.equal(polishLine('무기',3,'가호 +24','same').goal,'가호 +45');
for(const bad of ['무기 공격력 +0.33%','무기 공격력 +0.9','극대화 +15','최대 마나 +1.1','']) {
  assert.equal(polishLine('무기',1,bad,'same'),null);
}
assert.equal(polishLine('무기',6,'최대 마나 +9','same'),null);
assert.equal(polishLine('반지',3,'가호 +15','same'),null);
assert.ok(polishEstimate({grade:'고대',polishLevel:2,polishEffects:[]},'same').reason);
assert.ok(polishEstimate({grade:'유물',polishLevel:5},'recommended').reason);
const guide=candidates(reference).filter(x=>x.kind==='옵션 변환');
for(const item of reference.part2.gear.filter(x=>x.grade==='고대' && x.polishLevel>0)) {
  const estimate=polishEstimate(item,'recommended');
  near(estimate.gold,guide.find(x=>x.name===item.type).gold);
  const changed={...item,enhanceLevel:1,enhanceTier:1};
  assert.deepEqual(polishEstimate(changed,'recommended'),estimate);
}
console.log('Polish: independent roll distribution, target costs, slot and line restrictions passed');
