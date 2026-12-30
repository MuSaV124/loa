// Offline audit of saved /api/character responses. No character names in the report.
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {dealerProfile,currentCritBreakdown} from '../public/dealer-stats.js';
import {optimizerProfile} from '../public/stat-optimizer.js';
import {coreRanking,coreChoices,shareOptions} from '../public/core-optimizer.js';
import {statTripodCrit} from '../public/class-damage-rules.js';
import {coreIndex} from '../public/core-observations.js';

const dir=process.argv[2];
assert.ok(dir,'node scripts/audit-stat-crit.mjs <캐릭터 JSON 폴더>');
const jobs=new Map();
let responses=0,ranked=0,manual=0;
const clean=s=>String(s??'').replace(/<[^>]*>|&nbsp;/g,' ').replace(/\s+/g,' ').trim();
function check(rows,job) {
  assert.equal(rows.length,5,job);
  assert.ok(rows.every((r,i)=>Number.isFinite(r.score)&&(!i||rows[i-1].score>=r.score)),job);
}
for(const file of readdirSync(dir).filter(f=>f.endsWith('.json'))) {
  const data=JSON.parse(readFileSync(join(dir,file),'utf8').replace(/^\uFEFF/,''));
  const job=data?.profile?.CharacterClassName;
  if(!job||!data.arkPassive||!data.skills?.length) continue;
  if(!jobs.has(job)) jobs.set(job,{skills:new Set(),slots:new Set(),direct:new Set(),added:new Set(),conditional:new Set(),self:new Set(),marks:new Set()});
  const row=jobs.get(job);
  responses++;
  for(const skill of data.skills) {
    row.skills.add(skill.Name);
    for(const t of skill.Tripods??[]) {
      const id=[skill.Name,t.Tier,t.Slot,t.Name].join('/');
      row.slots.add(id);
      const text=clean(t.Tooltip);
      const mark=/치명타 저항률/.test(text);
      if(!mark&&!/치명타 (?:적중률|적중 확률|확률|발생 확률)|(?:항상|반드시) 치명타/.test(text)) continue;
      const key=job+'/'+id;
      const effect=statTripodCrit(job,skill.Name,t.Name,text);
      const profile=on=>dealerProfile({profile:data.profile,arkPassive:{Title:''},
        skills:[{...skill,Level:10,Tripods:[{...t,IsSelected:on}]}],part2:{skills:[{name:skill.Name,api:30}]}},0,0);
      const active=profile(true),off=profile(false);
      assert.equal(off.skills.length+off.conditionalCrit.length+off.marks.length,0,key);
      if(mark) {
        row.marks.add(id);
        assert.equal(active.marks.length,1,key);
        assert.equal(active.skills.length,0,key);
      } else if(effect.condition) {
        row.conditional.add(id);
        assert.equal(active.conditionalCrit.length,1,key);
        assert.equal(active.skills.length,0,key);
      } else if(effect.forced||effect.crit) {
        row.direct.add(id);
        // Baseline from 9dfc4f6. Check that no previously recognized skill was dropped.
        const before=text.match(/(?:^|변경되며, |변경되고, |증가하고, )치명타 적중률이 ([\d.]+)% 증가/);
        if(!before) row.added.add(id);
        else assert.equal(effect.crit,+before[1],key);
        const found=active.skills.find(s=>s.name===skill.Name);
        if(effect.forced) assert.ok(found?.forced,key);
        else assert.equal(found?.crit,Number(text.match(/치명타 (?:적중률|적중 확률|확률)이? ([\d.]+)%/)?.[1]),key);
        assert.equal(currentCritBreakdown({dealer:active,values:[100,100,100,100],crit:50}).rate,50,key);
      } else {
        assert.ok(active.stream>0||active.buffs.some(b=>b.kind==='selfCrit'),key);
        assert.equal(off.stream,0,key);
        assert.ok(!off.buffs.some(b=>b.kind==='selfCrit'),key);
        row.self.add(id);
      }
    }
  }
  const m=optimizerProfile(data);
  if(m?.role!=='dealer'||!coreIndex[m.style]) continue;
  const code=coreChoices(m,data.arkGrid?.Slots)[0].code;
  check(coreRanking(m,code).result.rows,job);
  ranked++;
  for(const name of shareOptions(m,code)) {
    check(coreRanking(m,code,[{name,value:35}]).result.rows,job+'/'+name);
    manual++;
  }
}
const fields=['skills','slots','direct','added','conditional','self','marks'];
const totals=fields.map(()=>0);
for(const [job,row] of [...jobs].sort(([a],[b])=>a.localeCompare(b,'ko'))) {
  const counts=fields.map((k,i)=>{totals[i]+=row[k].size;return row[k].size;});
  console.log('| '+job+' | '+counts.join(' | ')+' |');
}
console.log('| 합계 | '+totals.join(' | ')+' |');
console.log({responses,jobs:jobs.size,ranked,manual});
for(const {job} of Object.values(coreIndex)) assert.ok(jobs.has(job),job);
