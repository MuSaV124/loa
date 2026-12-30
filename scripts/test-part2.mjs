import { transferredSlots, gemTransfer } from '../archive/transfer.js';
import { effectRanks } from '../public/character-view.js';
import { equipmentGrowth } from '../server/part2-armory.js';
import assert from 'node:assert/strict';
import handler, { parseCharacterArmory } from '../api/character.js';
import { part2Market } from '../api/market-prices.js';
import { infusionBudget, SLOTS, RULESET, VERSION, baseMana, gridPatch, skillOpportunity, proficiency, hitComparison, slotCount, slotHoning, manaBudget, fastCasting,
  gemName, gemFusion, incomingElement, classSkillChange } from '../public/part2-rules.js';
import { PATCH_COOLDOWNS, patchCooldown, cooldownEstimate, classChanges, SPECIALIZATION } from '../public/part2-cooldowns.js';

const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-8, a+' != '+b);
assert.equal(SLOTS.length,16);
assert.deepEqual(infusionBudget(2,3,100,15),{totalChanges:6,injection:200,conversion:90,total:290});
assert.equal(infusionBudget(2,0,50,NaN).total,100);
for(const values of [[0,1,1,1],[1,4,1,1],[1,1.5,1,1],[1,1,-1,0],[1,1,0,NaN]]) assert.equal(infusionBudget(...values),null);
const box = (title, effects) => ({type:'ItemPartBox',value:{Element_000:title,Element_001:effects}});
const growthTooltip = JSON.stringify({
  title:{type:'ItemTitle',value:{leftStr2:'아이템 레벨 1,810 (티어 4)'}},
  polish:box('[연마] <font>2단계</font>','기본 공격력 +1080<br>기본 공격력 +600'),
  phase:box('[마력 주입] 위상 6단계<br>위상 기본 효과','기본 공격력 +0.70%'),
  effects:box('마력 주입 효과','최대 마나 +87<BR/>스킬 위력 +2.17%')
});
assert.deepEqual(equipmentGrowth({Type:'팔찌',EnchantLevel:6,Tooltip:growthTooltip}),{
  itemLevel:1810,polishLevel:2,phase:6,polishEffects:['기본 공격력 +1080','기본 공격력 +600'],
  phaseEffects:['기본 공격력 +0.70%'],infusionEffects:['최대 마나 +87','스킬 위력 +2.17%']
});
assert.equal(equipmentGrowth({Type:'무기',EnchantLevel:0,Tooltip:growthTooltip}).phase,null);
assert.equal(equipmentGrowth({Type:'인장',EnchantLevel:11,Tooltip:'{'}).phase,11);
assert.equal(equipmentGrowth({Type:'성물',EnchantLevel:12}).phase,null);
for(const level of [5,6]) assert.equal(equipmentGrowth({Type:'무기',Tooltip:{a:box('[연마] '+level+'단계','')}}).polishLevel,level===5?5:null);
assert.equal(equipmentGrowth({Type:'반지',EnchantLevel:4}).polishLevel,null);
assert.equal(skillOpportunity(30,0,0,'스킬'),10);
assert.equal(skillOpportunity(30,20,1,'스킬'),13);
assert.equal(skillOpportunity(30,20,101,'초각성기'),null);
assert.equal(skillOpportunity(30,20,0,'기상기'),null);
assert.equal(gridPatch('현란한 공격',16,'고대'),null);
assert.deepEqual(gridPatch('현란한 공격',17,'유물'),{damage:1.2,critical:0.55});
assert.deepEqual(gridPatch('현란한 공격',17,'고대'),{damage:1.7,critical:1.1});
assert.equal(Object.keys(PATCH_COOLDOWNS).length,31);
assert.equal(patchCooldown('바드','아리아'),81);
assert.equal(patchCooldown('홀리나이트','아리아'),null);
assert.equal(patchCooldown('트레이서','기상기'),22);
assert.equal(patchCooldown('트레이서','이동기'),null);
assert.equal(patchCooldown('바드','아리아 강화'),null);
assert.equal(cooldownEstimate(22,'기상기',40),22);
assert.equal(cooldownEstimate(5,'이동기',40),5);
assert.equal(cooldownEstimate(20,'초풍각',40),12);
assert.equal(cooldownEstimate(20,'초풍각',100),null);
assert.equal(SPECIALIZATION.도화가['저무는 달 버프'],0.2);
assert.ok(classChanges('호크아이').some(x => x.includes('스나이프 -10.9%')));
assert.equal(classSkillChange('버서커','다크 러쉬'),'블러디 러쉬 보석');
assert.equal(classSkillChange('슬레이어','다크 러쉬'),'');
assert.equal(baseMana(54,'워로드'),null);
assert.equal(baseMana(71,'워로드'),null);
assert.equal(baseMana(70,'인파이터'),null);
assert.deepEqual(baseMana(55,'워로드'),{max:3267,recovery:141});
assert.deepEqual(baseMana(60,'워로드'),{max:3457,recovery:149});
assert.deepEqual(baseMana(70,'워로드'),{max:3697,recovery:160});
assert.deepEqual(baseMana(70,'바드'),{max:4066.7,recovery:176});
assert.equal(proficiency(-1),null);
near(proficiency(100).allyBuff,2.51);
const base = { current:0,target:0,crit:50,critDamage:200,direction:'BACK',rate:100 };
near(hitComparison(base).damageChange,5);
near(hitComparison({...base,direction:'HEAD'}).damageChange,10);
near(hitComparison({...base,direction:'HEAD',rate:50}).damageChange,5);
near(hitComparison({...base,direction:'HEAD',weakness:true}).position,1.10*1.07);
near(hitComparison({...base,resistance:true}).critical,1.59);
near(hitComparison({...base,rate:0,target:100}).damageChange,2.86);
near(hitComparison({...base,current:100,target:200,rate:0}).damageChange,100*(1.0572/1.0286-1));
assert.equal(hitComparison({...base,rate:101}),null);
assert.deepEqual([499,500,900,1340,1519,1520].map(slotCount),[1,2,3,4,4,5]);
assert.ok(fastCasting('드로우') && fastCasting('홀딩') && !fastCasting('차지'));
assert.deepEqual(transferredSlots(1,3),{count:1,level:5,extra:false});
assert.deepEqual(transferredSlots(3,3),{count:4,level:7,extra:false});
assert.deepEqual(transferredSlots(4,4),{count:5,level:7,extra:true});
assert.equal(transferredSlots(1.5,3),null);
assert.equal(gemTransfer(3,2),'교체 대상 아님');
assert.equal(gemTransfer(3,3),gemName(1));
assert.equal(gemTransfer(4,10),gemName(10));
assert.match(gemTransfer(4,8,true),/7레벨/);
assert.equal(gemFusion(10).count,3);
assert.equal(gemFusion(11).count,2);
assert.equal(gemFusion(11,true),null);
assert.equal(gemFusion(12),null);
assert.equal(gemName(13),null);
assert.equal(incomingElement(-15,-30),-30);
assert.equal(incomingElement(15,30),30);
assert.equal(incomingElement(-15,30),15);
assert.equal(incomingElement(-30,30),0);
const input = {level:24,chance:50,artisan:0,gain:50,gold:100};
const h = slotHoning(input);
near(h.attempts,1+0.5+0.25);
assert.equal(h.pity,3);
near(h.expectedGold,175);
assert.equal(slotHoning({...input,artisan:100,gain:0}).pity,1);
// 성공률 50%, 실패당 50%p. 3번째 확정 시도는 필수 비용만 소모.
const withExtra = slotHoning({...input,extraGold:20});
near(withExtra.expectedGold,205);
assert.equal(withExtra.maxGold,340);
assert.deepEqual(slotHoning({...input,artisan:100,chance:NaN,gain:NaN,extraGold:20}),
  {attempts:1,pity:1,expectedGold:100,maxGold:100});
assert.equal(slotHoning({...input,chance:100,extraGold:20}).expectedGold,120);
assert.equal(slotHoning({...input,artisan:99.99,extraGold:20}).maxGold,220);
assert.equal(slotHoning({...input,extraGold:-1}),null);
assert.equal(slotHoning({...input,chance:100,gain:0}).pity,1);
assert.equal(slotHoning({...input,level:25}),null);
assert.equal(slotHoning({...input,gain:0}),null);
assert.equal(slotHoning({...input,chance:0}),null);
assert.equal(manaBudget([{count:1,mana:null}],3457,149),null);
assert.equal(manaBudget([{count:130,mana:400}],3697,160).deficit,303);
const raw = { ArmoryProfile:{CharacterName:'표본',CharacterClassName:'호크아이',CharacterLevel:70,ItemAvgLevel:'1,720.00',
  Stats:[{Type:'기량',Value:'1,000'},{Type:'제압',Value:'500'}]}, ArmoryEquipment:[{Type:'인장',Name:'표본 인장',EnhanceTier:4,EnhanceLevel:16,EnchantLevel:2}],
  ArkPassive:{Styles:[{Name:'활성',IsLearned:true},{Name:'미습득',IsLearned:false}],Stats:[{Name:'치명',Point:30}]},
  ArmoryEngraving:{Effects:[{Name:'원한',Grade:'유물',Level:0,EnhanceLevel:7}]} };
const skill = { Name:'스나이프',Type:'드로우', DamageGem:{Name:gemName(11),Level:'Lv.11'}, HasteGem:{Name:gemName(10),Level:10},Rune:{Name:'집중',Tooltip:'마나 소모 40% 감소'},
  Tooltip:JSON.stringify({Element_004:{value:'마나 400 소모'},Element_005:{value:'공격 타입 : 백 어택'}}) };
const current = parseCharacterArmory(raw,{combatSkills:{data:[skill,{Name:'DM-42'}]}});
assert.equal(current.ruleset,RULESET);
assert.equal(current.apiVersion,VERSION);
assert.ok(!('powerSnapshot' in current));
assert.equal(current.part2.proficiency,1000);
assert.equal(current.part2.stats.length,1);
assert.equal(current.part2.gear[0].type,'인장');
assert.deepEqual(current.part2.gems.map(x => [x.skill,x.slot,x.level]),[['스나이프','피해',11],['스나이프','가속',10]]);
assert.equal(current.part2.gear[0].enchantLevel,2);
assert.equal(current.part2.gear[0].enhanceLevel,16);
assert.equal(current.part2.gear[0].enhanceTier,4);
assert.deepEqual(current.part2.enlightenment,['활성']);
assert.deepEqual(current.part2.combatStats,[{name:'치명',point:30}]);
assert.equal(current.part2.books[0].level,0);
assert.equal(current.part2.books[0].enhanceLevel,7);
assert.equal(parseCharacterArmory({...raw,ArmorySkills:[skill]}).part2.gems.length,2);
assert.equal(current.part2.skills.length,1);
assert.equal(current.part2.skills[0].mana,400);
assert.equal(current.part2.skills[0].patch,27);
assert.ok(current.part2.skills[0].fast);
assert.deepEqual(current.part2.skills[0].attackDirections,['백']);
assert.equal(parseCharacterArmory({...raw,ArkPassive:{Points:[{Name:'진화'}]}}).part2.legacy,true);
assert.equal(parseCharacterArmory({...raw,ArmoryEquipment:null}).part2.gear.length,0);
assert.throws(() => parseCharacterArmory(null),{status:404});
assert.equal(parseCharacterArmory({...raw,ArmorySkills:[{...skill,DamageGem:{Name:'불명',Level:'Lv.13'}}]}).part2.gems[0].level,null);
const original = globalThis.fetch;
const originalKey = process.env.LOSTARK_API_KEY;
try {
  const urls = [];
  process.env.LOSTARK_API_KEY = 'test';
  globalThis.fetch = async (url,opts) => {
    urls.push(url);
    if (url.endsWith('/combat-skills')) return Response.json([skill]);
    if (url.endsWith('/arkgrid')) return Response.json({});
    if (url.includes('?filters=')) return Response.json(raw);
    if (url.endsWith('/markets/options')) return Response.json({Categories:[{Code:50000,CodeName:'재련 재료'},{Code:99,CodeName:'보석'},{Code:77,CodeName:'마력 주입 주문서'}]});
    if (url.endsWith('/markets/items') && JSON.parse(opts.body).CategoryCode === 77) {
      const page = JSON.parse(opts.body).PageNo;
      return Response.json({PageSize:4,TotalCount:8,Items:[
        {Id:50,Name:'1등급 반지 마력 주입 주문서',CurrentMinPrice:400,BundleCount:1},
        {Id:51,Name:'6등급 귀걸이 마력 주입 주문서',CurrentMinPrice:40,BundleCount:1},
        {Id:52,Name:'2등급 목걸이 마력 주입 주문서',CurrentMinPrice:0,BundleCount:1},
        {Id:page,Name:page+'등급 반지 마력 주입 주문서',CurrentMinPrice:300,BundleCount:1}]});
    }
    if (url.endsWith('/markets/items')) return Response.json({Items:JSON.parse(opts.body).CategoryCode === 99 ? [
      {Id:3,Name:gemName(11),CurrentMinPrice:10,BundleCount:1},
      {Id:4,Name:gemName(1),CurrentMinPrice:88,BundleCount:1}] : [
      {Id:1,Name:'운명의 파괴석',CurrentMinPrice:1,BundleCount:10},
      {Id:2,Name:'생명의 파괴석',CurrentMinPrice:150,BundleCount:10}]});
    throw new Error('unexpected URL '+url);
  };
  const result = await handler({query:{name:'표본',force:'1'}},{setHeader(){},status(code){return {json:body=>({code,body})}}});
  assert.equal(result.code,200);
  assert.equal(result.body.part2.gems[0].level,11);
  assert.equal(urls.length,3);
  assert.ok(urls.every(url => !/gems|cards|auctions/.test(url)));
  assert.equal((await part2Market('test',{kind:'gem',level:1})).item.price,88);
  assert.equal((await part2Market('test',{kind:'gem',level:12})).item,null);
  assert.equal((await part2Market('test',{kind:'material',name:'생명의 파괴석'})).item.unitPrice,15);
  assert.deepEqual((await part2Market('test',{kind:'scroll'})).items.map(r=>r.id),[1,2]);
  await assert.rejects(part2Market('test',{kind:'material',name:'운명의 파괴석'}));
} finally {
  globalThis.fetch = original;
  if (originalKey === undefined) delete process.env.LOSTARK_API_KEY;
  else process.env.LOSTARK_API_KEY = originalKey;
}
console.log('KR Part 2 patch, armory, cooldowns, comparison, growth and market checks passed');

const rankSample = {a: { type: 'ItemPartBox', value: {
  Element_000: '[연마] 5단계',
  Element_001: ['fe9600','#CE43FC','00b5ff','91fe02','#FFFFFF'].map(c =>
    "기본 공격력 <FONT COLOR='" + c + "'>+200</FONT>").join('<br>'),
}}};
assert.deepEqual(effectRanks(JSON.stringify(rankSample)).polish, ['최상','상','중','하','최하']);
assert.deepEqual(effectRanks('invalid'), {});
