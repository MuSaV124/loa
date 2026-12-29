import { statClassEffects, statTripodEffects, tripodCritCoversPartialHits } from './class-damage-rules.js';
import { expectedCriticalDamage } from './damage-math.js';

const clean = x=>String(x??'').replace(/<[^>]*>|&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const read = (s,re)=>Number(clean(s).match(re)?.[1]??0);
function passiveText(row) {
  try { return clean(JSON.parse(row.Tooltip).Element_002.value); }
  catch { return clean(row.Tooltip); }
}

// Timed party and self buffs are separate from the critical bonuses of the casting skill.
export function dealerProfile(data,move) {
  const job=data.profile.CharacterClassName;
  const books=data.part2?.books??[];
  const book=(name,re)=>read(books.find(x=>x.name===name)?.description,re);
  const learned=(data.arkPassive.Styles??[]).filter(x=>x.IsLearned).map(x=>({name:x.Name,text:passiveText(x)}));
  const passive=statClassEffects(job,learned);
  const adrenaline=book('아드레날린',/치명타 적중률이 (?:추가로 )?([\d.]+)%/);
  const keen=book('예리한 둔기',/치명타 피해(?:량이|가) ([\d.]+)%/);
  const captain=book('돌격대장',/이동\s*속도 증가량의 ([\d.]+)%/);
  const skills=passive.asura?[passive.asura]:[];
  const buffs=[];
  let stream=0;
  for(const s of data.skills??[]) {
    const picks=(s.Tripods??[]).filter(t=>t.IsSelected);
    const info=data.part2?.skills?.find(x=>x.name===s.Name);
    const fast=read(picks.map(t=>t.Tooltip).join(' '),/재사용 대기시간이 ([\d.]+)\s*초 감소/);
    const haste=read(s.HasteGem?.Tooltip,/재사용 대기시간 ([\d.]+)%/);
    const cd=(Number(info?.api||info?.patch||0)-fast)*(1-haste/100)*(1-passive.cooldown/100);
    const skill={name:s.Name,crit:0,damage:0};
    for(const t of picks) {
      const text=clean(t.Tooltip);
      const mark=text.match(/치명타 저항률이 ([\d.]+)\s*초\s*간 ([\d.]+)% 감소/);
      if (mark && cd>0) buffs.push({name:s.Name,kind:'crit',duration:+mark[1],value:+mark[2],cd});
      const specific=statTripodEffects(job,s.Name,text);
      if (specific.buff && cd>0) buffs.push({...specific.buff,cd});
      if (specific.stream) stream=specific.stream;
      if (tripodCritCoversPartialHits(s.Name,t.Name)) continue;
      // Require a direct, skill-local clause. Do not promote conditional or timed bonuses.
      skill.crit+=read(text,/(?:^|변경되며, |변경되고, |증가하고, )치명타 적중률이 ([\d.]+)% 증가/);
      skill.damage+=read(text,/(?:^|변경되며, |변경되고, |증가하고, )치명타 피해(?:량이|가) ([\d.]+)% 증가/);
    }
    if (skill.crit || skill.damage) skills.push(skill);
  }
  return {adrenaline,keen,captain,move,passive,skills,buffs,stream};
}

export function dealerSettings(m) {
  const d=m.dealer;
  return {effect:-1,share:0,extra:d.passive.crit,critical:200+d.keen,rotation:100,
    uptime:100,moveExtra:d.passive.speed,moveCap:40,stream:0,
    shares:d.skills.map(()=>0),buffRates:d.buffs.map(()=>100)};
}

const valid=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max;
export function dealerCalculator(m,c) {
  const d=m.dealer;
  if (!valid(c.uptime,100)||!valid(c.moveExtra,200)||!valid(c.moveCap,200)||!valid(c.stream,d.stream)||
      !Array.isArray(c.shares)||c.shares.length!==d.skills.length||!c.shares.every(x=>valid(x,100))||
      !Array.isArray(c.buffRates)||c.buffRates.length!==d.buffs.length||!c.buffRates.every(x=>valid(x,100))) return null;
  const share=c.shares.reduce((a,b)=>a+b,0);
  if (share>100+1e-8) return null;
  const rate=m.crit/m.values[0], speed=(d.move??0)/m.values[2];
  function value(stats,reduction) {
    // Repeated applications of one critical resistance debuff do not stack.
    let synergy=0, bonus=0;
    d.buffs.forEach((b,i)=>{
      const coverage=Math.min(1,b.duration/(b.cd*(1-reduction/100)))*c.buffRates[i]/100;
      if(b.kind==='crit') synergy=Math.max(synergy,b.value*coverage);
      else bonus+=b.value*coverage;
    });
    const crit=rate*stats[0]+c.extra+synergy+c.stream;
    const critical=c.critical+bonus;
    const hit=(skill={})=>{
      function at(add) {
        const chance=crit+add+(skill.crit||0);
        const factor=skill.perCrit?1+Math.min(skill.cap,skill.perCrit*chance)/100:1;
        return factor*expectedCriticalDamage({critRate:chance,critDamage:critical+(skill.damage||0)}).multiplier;
      }
      const plain=at(0);
      return plain+(at(d.adrenaline)-plain)*c.uptime/100;
    };
    const movement=Math.min(c.moveCap,c.moveExtra+speed*stats[2]);
    return {base:hit(),skills:d.skills.map(hit),captain:1+d.captain*movement/10000,
      crit:crit+d.adrenaline*c.uptime/100,critical,movement,synergy,bonus};
  }
  const current=value(m.values,m.cdr);
  return {current, evaluate(stats,reduction) {
    const next=value(stats,reduction);
    // Shares are observed damage fractions, not raw skill coefficients.
    const common=next.base/current.base;
    const hit=common+c.shares.reduce((sum,w,i)=>sum+w/100*(next.skills[i]/current.skills[i]-common),0);
    return {hit,captain:next.captain/current.captain};
  }};
}
