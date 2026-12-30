import assert from 'node:assert/strict';
import { skillTiming, statTimings, projectTiming, timingCalculator } from '../public/stat-cycles.js';
import { optimizerProfile, rankStats, STAT_NAMES } from '../public/stat-optimizer.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
const selected=(Tooltip,Name='트포')=>({IsSelected:true,Tooltip,Name});
const skill=(Name,category,cd,haste=0,Tripods=[])=>({
  Name,SkillType:0,Level:10,Tripods,Tooltip:JSON.stringify({Element_001:{type:'CommonSkillTitle',
    value:{level:'['+category+' 스킬]',leftText:'재사용 대기시간 '+cd+'초'}}}),
  HasteGem:{Tooltip:'재사용 대기시간 <font>'+haste+'%</font> 감소 · 스킬 시전 속도 10% 증가'}
});
const punch=skill('파천섬광','충격',40,22,[selected('재사용 대기시간이 10.0초 감소한다.','전천극'),
  {IsSelected:false,Tooltip:'재사용 대기시간이 20초 증가한다.'}]);
const parsed=skillTiming(punch);
assert.deepEqual([parsed.base,parsed.cd,parsed.haste],[40,30,22]);
const parse=(...texts)=>skillTiming({Tripods:texts.map(t=>selected(t))},{api:20});
near(parse('재사용 대기시간이 5초 증가한다.','재사용 대기시간이 20% 감소한다.').cd,20);
near(parse('재사용 대기시간이 12초로 변경된다.').cd,12);
for(const t of ['55% 확률로 재사용 대기시간이 초기화된다.','마지막 공격 적중 시 재사용 대기시간이 50% 감소된다.',
  '적중 시 50% 확률로 재사용 대기시간이 4초 감소된다.','스킬 사용 시 급습 스킬들의 재사용 대기시간이 2초 감소한다.']) {
  assert.equal(parse(t).cd,20);
  assert.equal(parse(t).conditional,true);
}
const stats=[['치명타 적중률이 65.71% 증가합니다.'],[],['재사용 대기시간이 23.12% 감소합니다.'],[]];
const data={profile:{CharacterClassName:'브레이커',Stats:STAT_NAMES.map((Type,i)=>({Type,Value:[1836,75,1077,679][i],Tooltip:stats[i]}))},
  arkPassive:{Title:'수라의 길',Stats:STAT_NAMES.map((Name,i)=>({Name,Point:[16,0,10,6][i]})),
    Styles:[{Name:'수라의 길',IsLearned:true,Tooltip:'충격 스킬 사용 후 기력 스킬 사용 시 고정적으로 4.0% 획득한다.'},
      {Name:'무아지경',IsLearned:true,Tooltip:'수라결 강화'},
      {Name:'치명적인 주먹',IsLearned:true,Tooltip:'수라결 기본 공격은 모든 치명타 발생 확률 1.0% 당 적에게 주는 피해량이 2.0% 증가한다. 피해량 증가 효과는 최대 200.0%까지 적용된다.'}]},
  skills:[skill('권왕의 진격','기력',8,20),punch,{...skill('미사용','기력',4,20),Level:1},{...punch,SkillType:101}]};
const model=optimizerProfile(data);
const projection=projectTiming(model.dealer.timing,23.12);
assert.equal(projection.skills.length,2);
near(projection.skills[1].time,17.98992);
near(projection.period,17.98992*12.5+5.5);
const config={role:'dealer',step:[100,100,100,100],minimum:[11,0,16,5],shares:[100]};
const best=rankStats(model,config);
const next=30*.78*(1-.2312*1677/1077);
near(best.projection.best.period,next*12.5+5.5);
near(best.rows[0].parts[2],projection.period/(next*12.5+5.5));
near(rankStats(model,{...config,rotation:0}).rows[0].parts[2],1);
near(rankStats(model,{...config,minimum:model.points}).rows[0].score,1);
const unknown=structuredClone(data);
unknown.arkPassive.Styles.shift();
const estimated=rankStats(optimizerProfile(unknown),config);
// Missing resource evidence must not turn the whole identity into ordinary cooldown DPS.
near(estimated.rows[0].parts[2],1);
const noGem=structuredClone(data);
delete noGem.skills[1].HasteGem;
assert.notEqual(rankStats(optimizerProfile(noGem),config).rows[0].score,best.rows[0].score);
data.skills.push({...skill('천왕지무','기력',57,0,[selected('적중 시 수라 에너지를 32.0 획득한다.')]),Level:1,SkillType:1});
const hit=projectTiming(optimizerProfile(data).dealer.timing,23.12);
near(hit.period,100/(8/17.98992+32/(57*.7688))+5.5);
near(hit.alternatePeriod,projection.period);
function example(style,skills,text,job='') {
  return statTimings({profile:{CharacterClassName:job},arkPassive:{Title:style},skills},[{name:style,text}],0);
}
near(projectTiming(example('빛의 기사',[skill('A','정의',10),skill('B','성휘',10),skill('C','수호',2)],
  '정의 스킬 또는 성휘 스킬 사용 시 빛 게이지가 회복되며, 15 회 사용으로 100.0%가 된다.'),20).period,60);
near(projectTiming(example('죽음의 습격',[skill('A','활',10),skill('B','일반',1)],
  '데들리 애로우를 제외한 활 스킬 사용 시 애로우 게이지를 20.0% 획득한다.'),20).period,40);
const reaper=example('달의 소리',[skill('쉐도우 닷','단검',8,0,[selected('스킬 사용 시 급습 스킬들의 재사용 대기시간이 2초 감소한다.')]),
  skill('급습기','급습',20)],'','리퍼');
const calc=timingCalculator({dealer:{timing:reaper},cdr:0});
near(calc.current.skills[1].time,16);
near(calc.at(20).skills[1].time,16/(1+2/6.4));
assert.ok(calc.ratios(20).special>1.25);
const hawk=example('죽음의 습격',[skill('활 공격','활',10),{...skill('데들리 애로우','활',1),SkillType:102}],
  '데들리 애로우를 제외한 활 스킬 사용 시 애로우 게이지를 20.0% 획득한다.','호크아이');
near(projectTiming(hawk,20).period,40);
hawk.rows.find(x=>x.name==='데들리 애로우').type=0;
near(projectTiming(hawk,20).period,40);
hawk.rule.conversion=true;
near(projectTiming(hawk,20).period,0);
near(timingCalculator({dealer:{timing:hawk},cdr:0}).ratios(20).special,1);
const light={profile:{CharacterClassName:'발키리'},arkPassive:{Title:'빛의 기사'},
  skills:[skill('A','정의',10),skill('B','성휘',10)],arkGrid:{Slots:[
    {Name:'질서의 해 코어 : 종언',Point:14,Tooltip:"[14P] '운명' 발동 시 빛 게이지가 회복된다. 동일하게 회복된다."},
    {Name:'질서의 달 코어 : 종언의 기사',Point:14,Tooltip:"[14P] 빛의 기사 사용 시 '운명'이 발동한다."},
  ]}};
const lightPeriod=()=>projectTiming(statTimings(light,[{name:'빛의 기사',
  text:'정의 스킬 또는 성휘 스킬 사용 시 빛 게이지가 회복되며, 15회 사용으로 100.0%가 된다.'}]),20).period;
near(lightPeriod(),56);
light.arkGrid.Slots[0].Point=13;
near(lightPeriod(),60);
light.arkGrid.Slots[0].Point=14;
light.arkGrid.Slots[1].Tooltip='';
near(lightPeriod(),60);
console.log('Skill cooldowns, equipped tripods, gem slots, gauge sources and linked skills passed');
