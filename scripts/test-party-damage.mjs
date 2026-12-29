import assert from 'node:assert/strict';
import { partyProfile,cycle,partyCalculator } from '../public/party-damage.js';
import { identityRule,identityPlan } from '../public/support-identity.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' != '+y);
const fixture={
  profile:{Stats:[{Type:'공격력',Value:'120',Tooltip:['기본 공격력은 100 입니다.']}]},
  arkPassive:{Styles:[{IsLearned:true,Tooltip:'재사용 대기시간이 5.0% 감소하며, 아군 공격력 강화 효과가 44.0% 증가한다.'},
    {IsLearned:false,Tooltip:'낙인력이 32.0% 증가한다.'}]},
  arkGrid:{Effects:[{Tooltip:'낙인력 +4%'}],Slots:[{Point:10,Tooltip:'[10P] 아군 공격력 강화 효과가 1.5% 증가한다. [14P] 아군 피해량 강화 효과가 6% 증가한다.'}]},
  part2:{skills:[{name:'천상의 연주',api:27},{name:'소나티네',api:18}],books:[{name:'마나의 흐름',description:'재사용 대기시간이 추가로 10.00% 감소한다.'}]},
  skills:[{Name:'천상의 연주',Tooltip:JSON.stringify({Element_005:{value:'8 초간 버프 시전자의 기본 공격력의 12.0% 만큼'}}),
    Tripods:[{IsSelected:true,Tooltip:'재사용 대기시간이 3.0 초 감소한다.'},{IsSelected:true,Tooltip:'기반한 공격력 증가 효과가 10.0% 추가로 증가한다.'}],
    HasteGem:{Tooltip:'재사용 대기시간 24% 감소'},DamageGem:{Tooltip:'지원 효과 11% 증가'}},
    {Name:'소나티네',Tripods:[{IsSelected:true,Tooltip:'18.0 초간 음표 낙인이 생겨 자신 및 파티원이 주는 피해가 10.0% 증가한다.'}]}]
};
const auto=partyProfile(fixture,'바드');
const paint = {
  ...fixture,part2:{skills:[{name:'묵법 : 난치기',api:24}]},
  skills:[{Name:'묵법 : 난치기',Tripods:[{IsSelected:true,Tooltip:'먹물 낙인을 남겨 18.0초 간 자신 및 파티원에게 받는 피해가 10.0% 증가한다.'}]}]
};
assert.deepEqual(partyProfile(paint,'도화가').skills[2],{name:'묵법 : 난치기',cd:24,time:18,haste:0});
paint.skills[0].Tripods[0].IsSelected=false;
assert.equal(partyProfile(paint,'도화가').skills[2].assumed,true);
const moon={IsLearned:true,Tooltip:'저무는 달 효과가 20.0%, 지속 시간이 20.0% 증가한다.'};
const enhancedMoon=identityRule('도화가',[moon]);
assert.deepEqual(enhancedMoon.damage,[12,12]);
assert.deepEqual(enhancedMoon.seconds,[6,12]);
assert.deepEqual(identityRule('도화가',[{...moon,IsLearned:false}]).damage,[10,10]);
assert.deepEqual(identityRule('바드',[moon]).damage,[5,10,15]);
assert.equal(auto.base,100);
assert.equal(auto.brand,4);
assert.equal(auto.damage,0);
assert.equal(auto.atk,45.5);
assert.deepEqual(auto.skills[0],{name:'천상의 연주',time:8,cd:24,haste:24,power:13.2,gem:11,assumed:false});
assert.equal(auto.skills[2].name,'소나티네');
near(cycle(auto,20).cooldowns[0],24*0.76*0.95*0.9*0.8);
for (const [job,first,base] of [['바드','천상의 연주',15],['홀리나이트','신의 분노',10],['발키리','숭고한 맹세',10],['도화가','해그리기',10]]) {
  const party=partyProfile({profile:fixture.profile,arkPassive:{}},job);
  assert.equal(party.skills[0].name,first);
  const skill={cd:20,time:8,haste:0,power:12,gem:0};
  party.skills=[skill,skill,{cd:20,time:15,haste:0}];
  const m={party,identity:identityRule(job),points:[0,16,16,0],values:[0,1600,1600,0],cdr:40};
  const plan=identityPlan(m,{});
  const config={step:[100,100,100,100]};
  const {evaluate,details}=partyCalculator(m,config,plan,[90,50,80]);
  assert.deepEqual(details.floors,{attack:8,brand:10});
  near(details.baseline,1.108*(1+base/200)*1.08);
  near(evaluate(m.values,40,1).score,1);
  const plateau=evaluate(m.values,25,0.8);
  near(plateau.efficiencies[0],90);
  near(plateau.efficiencies[1],40);
  near(plateau.efficiencies[2],80);
  const slow=evaluate(m.values,0,0.6);
  near(slow.efficiencies[0],72);
  near(slow.efficiencies[2],60);
  near(slow.score,1.0864*(1+0.003*base)*1.06/details.baseline);
  party.d1=party.d2=party.d3=200;
  party.interval=20;
  party.active=10;
  const ideal=partyCalculator(m,{...config,ceiling:true},plan,[100,100,100]);
  near(ideal.details.baseline,1.06*(1+base/200)*1.1);
  near(ideal.evaluate(m.values,25,0.8).efficiencies[1],40);
  party.delay=1;
  near(cycle(party,20).attack.gap,1);
  party.d1=0;
  assert.equal(partyCalculator(m,config,plan,[90,50,80]),null);
}
console.log('Party factors, class skills, tooltip extraction and rotation boundaries passed');
