// Minimal tooltip fixture reconstructed from public equipment stats, without raw character data.
import {parseCharacterArmory} from '../api/character.js';
import {MATERIALS} from '../public/part2-rules.js';
export const referencePrices=Object.fromEntries(MATERIALS.slice(0,7).map((name,i)=>[name,[26,2,111,524,310,697,251][i]]));
const box=(title,value)=>({type:'ItemPartBox',value:{Element_000:title,Element_001:value}});
const gear=[];
function gearItem(type,stat,grade,polish,honing,amp,options=[],phase,bonus,effects=[]) {
  const weapon=['무기','완갑','성물','인장'].includes(type);
  const tooltip={
    title:{type:'ItemTitle',value:{leftStr2:'아이템 레벨 '+((grade==='고대'?1800:1775)+polish*5)+' (티어 4)'}},
    base:box('기본 효과',(weapon?'무기 공격력':'힘')+' +'+stat)
  };
  if(amp) tooltip.honing=box('[재련] '+honing+'단계','공격 증폭력 +'+amp);
  if(polish) tooltip.polish=box('[연마] '+polish+'단계',options.join('<br>'));
  if(phase) {
    tooltip.phase=box('[마력 주입] 위상 '+phase+'단계','기본 공격력 +'+bonus+'%');
    const colors = ({
      '팔찌':['00b5ff','ce43fc','fe9600'],
      '인장':['fe9600','00b5ff','91fe02'],
      '성물':['00b5ff','fe9600','fe9600'],
    })[type] || ['fe9600','91fe02','ffffff'];
    tooltip.effects=box('마력 주입 효과',effects.map((line,i)=>
      '<font color="#'+colors[i]+'">'+line+'</font>').join('<br>'));
  }
  gear.push({Type:type,Name:'표본 '+type,Grade:grade,EnhanceTier:4,EnhanceLevel:honing,EnchantLevel:phase??0,Tooltip:JSON.stringify(tooltip)});
}
const flat='기본 공격력 +600';
gearItem('무기',141933,'고대',3,25,2679,['무기 공격력 +0.90%',"최대 생명력 <font color='fe9600'>+1500</font>",'최대 마나 +36']);
gearItem('완갑',135341,'고대',2,18,1573,[flat,flat]);
gearItem('투구',171750,'유물',3,20,609);
gearItem('상의',145722,'유물',5,20,609);
gearItem('하의',145653,'유물',2,20,609);
gearItem('장갑',217528,'고대',0,21,662);
gearItem('견갑',194297,'유물',5,21,662);
gearItem('허리띠',167501,'고대',2,19,566,['무기 공격력 +0.30%','무기 공격력 +0.30%']);
for(const [type,value,p] of [['목걸이',190320,2],['귀걸이',169753,3],['귀걸이',165074,2],['반지',135943,2],['반지',139796,3]]) {
  gearItem(type,value,'유물',p,0,0,[],5,.31,['스킬 위력 +0.80%','스킬 위력 +0.24%','스킬 피해 +0.12%']);
}
gearItem('팔찌',205468,'고대',2,0,0,['무력화 피해 +0.05%','기본 공격력 +200'],6,.39,
  ['힘 / 민첩 / 지능 +2467','스킬 피해 +0.64%','스킬 위력 +0.87%']);
gearItem('인장',129981,'고대',2,0,0,[flat,flat],5,.93,['스킬 위력 +2.40%','스킬 피해 +0.64%','스킬 피해 +0.51%']);
gearItem('성물',132661,'고대',2,0,0,['기본 공격력 +1080',flat],4,.70,['마법 방어력 +696','스킬 위력 +2.17%','최대 마나 +87']);
gear.push({Type:'보주',Name:'운율의 파도 보주',Tooltip:{wave:box('효과','3갈래 각각 108,337,192의 고정 피해 (재사용 대기시간 30초)')}});
const skills=[9,8,8,8,8,8,9,9,8,8,10].map((level,i)=>({Name:'표본 스킬 '+(i+1),Level:10,SkillType:1,
  DamageGem:{Level:level,Name:level+'레벨 광휘의 보석',Tooltip:{common:box('공용','기본 공격력 '+({8:.8,9:1,10:1.2})[level]+'% 증가')}}}));
export const reference=parseCharacterArmory({
  ArmoryProfile:{CharacterName:'효율표본',CharacterClassName:'브레이커',CharacterLevel:70,CombatPower:'8,921.96',Stats:[
    {Type:'공격력',Value:'876321',Tooltip:['기본 공격력은 855532 입니다.']},{Type:'기량',Value:'1079'},
    {Type:'치명',Value:'1836'},{Type:'특화',Value:'75'},{Type:'신속',Value:'677'}]},
  ArmoryEquipment:gear,ArmoryAvatars:['무기','머리','상의','하의'].map(type=>({Type:type+' 아바타',Tooltip:'힘 +2.00%'})),
  ArmoryEngraving:{Effects:['원한','결투의 대가','돌격대장','예리한 둔기','아드레날린'].map((Name,i)=>({Name,Grade:'유물',Level:4,EnhanceLevel:i<2?7:0}))},
  ArkGrid:{Slots:[{Name:'혼돈의 별 코어 : 무기',Point:17,Tooltip:{effect:box('코어 옵션',
    '[10P] 무기 공격력이 1300 증가한다.[14P] 무기 공격력이 0.75% 증가한다.[17P] 무기 공격력이 2.25% 증가하고, 추가로 3900 증가한다.[18P] 무기 공격력이 0.23% 증가한다.')}}]}
},{combatSkills:{data:skills}});
