import assert from 'node:assert/strict';
import {identityRule,castMix,identityPlan,supportProjection} from '../public/support-identity.js';
import {rankSupport,optimizerProfile} from '../public/stat-optimizer.js';
const approx=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b);
const cfg={attackEfficiency:98,identityEfficiency:85,brandEfficiency:99,step:[100,100,100,100],minimum:[0,0,0,0]};
const bard=identityRule('바드',[{IsLearned:true,Tooltip:'메이저 코드 : 용맹의 세레나데 기본 효과의 20.0%'}]);
const artist=identityRule('도화가',[{IsLearned:true,Tooltip:'소모된 조화 게이지의 5.0%를 돌려받는다.'}]);
assert.equal(castMix(bard,[2,0,1]).base,10);
assert.equal(castMix(bard,[2,0,1],[25,0,75]).base,12.5);
assert.equal(castMix(bard,[0,0,0]),null);
assert.equal(castMix(bard,[1,1,0],[10,10,80]),null);
assert.equal(castMix(bard,[1,1,1],[10,10,70]),null);
assert.equal(castMix(bard,[0,0,1],null,50).bonus,0.1);
assert.equal(castMix(identityRule('바드'),[0,0,1],null,100),null);
assert.equal(castMix(artist,[1,0]).secondsPerUnit,5);
approx(castMix(artist,[0,1]).secondsPerUnit,10/1.9);
assert.equal(castMix(identityRule('도화가'),[0,1]).secondsPerUnit,5);
for(const [job,style,p,g,stat,tooltip,gauge] of [
  ['바드','절실한 구원',0.13,0.12,1275,23.71,21.88],
  ['홀리나이트','축복의 오라',0.27,0.06,1675,64.69,14.37],
  ['발키리','해방자',0.28,0.06,75,3,0.64],
  ['도화가','만개',0.2,0.12,75,2.14,1.28]
]){
  const rule=identityRule(job);
  assert.equal(rule.power,p);
  assert.equal(rule.gain,g);
  const points=[16,0,12,4];
  const model=optimizerProfile({
    profile:{CharacterClassName:job,Stats:[
      {Type:'특화',Value:stat,Tooltip:['각성 스킬의 피해량이 10% 증가합니다.',rule.name+' 스킬 버프 효율이 '+tooltip+'% 증가합니다.',rule.resource+' 게이지 획득량이 '+gauge+'% 증가합니다.']},
      {Type:'신속',Value:1275,Tooltip:['스킬 재사용 대기시간이 27.37% 감소합니다.']},
      {Type:'치명',Value:1675},{Type:'기량',Value:475}]},
    arkPassive:{Title:style,Stats:['치명','특화','신속','기량'].map((Name,i)=>({Name,Point:points[i]}))}});
  assert.equal(model.role,'support');
  const projection=supportProjection(model);
  approx((projection.powerAt(stat)-1)*100,tooltip,0.011);
  approx((projection.gainAt(stat)-1)*100,gauge,0.011);
  approx(projection.powerAt(stat+100)-projection.powerAt(stat),p*0.14305);
  const result=rankSupport(model,cfg);
  for (const list of Object.values(result)) {
    assert.equal(list.rows.length,5);
    assert.ok(list.rows.every(r=>Number.isFinite(r.score)));
    assert.equal(list.count,3281);
  }
  if(job==='바드'){
    const low=rankSupport(model,{...cfg,counts:[1,0,0]});
    approx(low.measured.contributions[1],0.85*5*projection.powerAt(stat));
    assert.deepEqual(low.theoretical,result.theoretical);
    const full=rankSupport(model,{...cfg,counts:[0,0,1]});
    approx(full.measured.contributions[1],0.85*15*projection.powerAt(stat));
    assert.notDeepEqual(low.measured.rows,full.measured.rows);
    for(const counts of [[1,0,0],[0,1,0],[0,0,1],[2,0,1]]) {
      const plan=identityPlan(model,{counts});
      assert.equal(plan.coverageAt(stat),1);
      approx(plan.currentWeight,plan.weightAt(stat));
    }
    approx(identityPlan(model,{counts:[1,0,0],targetLevel:3}).coverageAt(stat),2/3);
    approx(identityPlan({...model,identity:bard},{counts:[0,0,1],major:100}).currentWeight,1);
  }
  if(job==='도화가'){
    const art={...model,identity:artist};
    for(const counts of [[1,0],[0,1],[4,3]]) {
      const plan=identityPlan(art,{counts});
      approx(plan.currentWeight,1);
      approx(plan.coverageAt(stat),1);
    }
    approx(identityPlan(art,{counts:[1,0],targetLevel:2}).coverageAt(stat),1/0.95);
    const changed=rankSupport(art,{...cfg,counts:[1,0],targetLevel:2,minimum:points});
    approx(changed.measured.rows[0].efficiencies[1],85/0.95);
    assert.equal(changed.theoretical.rows[0].score,1);
  }
}
console.log('4 support classes, identity coefficients, coverage, mixtures, refunds and ceiling passed');
