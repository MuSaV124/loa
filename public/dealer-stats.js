import { statTimings } from './stat-cycles.js';
import { forcedControlEffect, statClassEffects, statScope, statTripodEffects, statTripodCrit, timedSkillCrit } from './class-damage-rules.js';
import { expectedCriticalDamage } from './damage-math.js';

const clean = x=>String(x??'').replace(/<[^>]*>|&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const read = (s,re)=>Number(clean(s).match(re)?.[1]??0);
function passiveText(row) {
  try { return clean(JSON.parse(row.Tooltip).Element_002.value); }
  catch { return clean(row.Tooltip); }
}

function controlType(s) {
  if (s.Type) return clean(s.Type);
  try { return clean(JSON.parse(s.Tooltip).Element_001.value.name); }
  catch { return ''; }
}

function skillDescription(tooltip) {
  try {
    const elements=Object.values(JSON.parse(tooltip));
    return clean(elements.find(e=>typeof e?.value==='string' && /스킬 시전 시|슈르디는/.test(e.value))?.value);
  } catch { return clean(tooltip); }
}

// Timed party and self buffs are separate from the critical bonuses of the casting skill.
export function dealerProfile(data,move,attackSpeed,spec=[]) {
  const job=data.profile.CharacterClassName;
  const books=data.part2?.books??[];
  const book=(name,re)=>read(books.find(x=>x.name===name)?.description,re);
  const learned=(data.arkPassive.Styles??[]).filter(x=>x.IsLearned).map(x=>({name:x.Name,text:passiveText(x)}));
  const identitySkills=(data.skills??[]).filter(s=>Number(s.SkillType)===102);
  const identity=identitySkills.filter(s=>s.DamageGem).map(s=>s.Name);
  const {trait:passive,scope,other}=statScope(job,data.arkPassive.Title,learned,identity,statClassEffects(job,learned),spec);
  const adrenaline=book('아드레날린',/치명타 적중률이 (?:추가로 )?([\d.]+)%/);
  const keen=book('예리한 둔기',/치명타 피해(?:량이|가) ([\d.]+)%/);
  const captain=book('돌격대장',/이동\s*속도 증가량의 ([\d.]+)%/);
  const skills=scope?[scope,...other]:other;
  const timing=statTimings(data,learned,passive.cooldown);
  const buffs=[];
  const marks=[];
  const conditionalCrit=[];
  let stream=0;
  for(const s of data.skills??[]) {
    const picks=(s.Tripods??[]).filter(t=>t.IsSelected).map(t=>({name:t.Name,text:clean(t.Tooltip)}));
    const cd=timing.rows.find(x=>x.name===s.Name)?.seconds;
    if(cd>0 && ['청룡진','용맹의 포효','번개의 속삭임','슈르디','천상의 연주'].includes(s.Name)) {
      const self=timedSkillCrit(job,s.Name,skillDescription(s.Tooltip),picks);
      if(self) buffs.push({...self,cd});
    }
    const skill={name:s.Name,crit:0,damage:0};
    if (scope?.control) Object.assign(skill,forcedControlEffect(scope,controlType(s),picks));
    for(const {name,text} of picks) {
      const mark=text.match(/치명타 저항률이 ([\d.]+)\s*초\s*간 ([\d.]+)% 감소/);
      if (mark) {
        const effect={name:s.Name,kind:'crit',duration:+mark[1],value:+mark[2]};
        marks.push(effect);
        if (cd>0) buffs.push({...effect,cd});
      }
      const specific=statTripodEffects(job,s.Name,text);
      if (specific.buff && cd>0) buffs.push({...specific.buff,cd});
      if (specific.stream) stream=specific.stream;
      const effect=statTripodCrit(job,s.Name,name,text);
      if(effect.extra) conditionalCrit.push({name:s.Name,...effect.extra});
      if(effect.condition) {
        if(effect.crit || effect.forced) conditionalCrit.push({name:s.Name,...effect});
        continue;
      }
      if(effect.forced || effect.equalSecondHit) {
        const {damage=0,...modifiers}=effect;
        Object.assign(skill,modifiers);
        skill.damage+=damage;
        continue;
      }
      skill.crit+=effect.crit||0;
      // A paired local bonus can share the final verb. Do not pick up
      // a later on-hit buff such as Return's timed critical damage.
      const paired=effect.crit && read(text,/치명타 (?:적중률|적중 확률|확률)이? [\d.]+%\s*(?:증가하고)?\s*,?\s*치명타 피해(?:량이|가) ([\d.]+)% 증가/);
      skill.damage+=paired||read(text,/(?:^|변경되며, |변경되고, |증가하고, )치명타 피해(?:량이|가) ([\d.]+)% 증가/);
    }
    if ((skill.crit || skill.damage || skill.forced || skill.equalSecondHit) && Number(s.SkillType)!==101 && s.Name!==scope?.name) {
      if (Number(s.SkillType)===102) skill.separate=true;
      skills.push(skill);
    }
  }
  return {adrenaline,keen,captain,move,attackSpeed,passive,skills,buffs,marks,stream,scope,timing,identity,conditionalCrit,
    identityNames:identitySkills.map(s=>s.Name)};
}

// Full stacks for current or proposed stats, separate from the rotation-weighted ranking.
// Values are percentages. An attack-specific modifier never raises the common rate.
export function currentCritBreakdown({dealer:d,crit,values},stats=values) {
  const scaled = (value,i) => {
    if (!Number.isFinite(value) || value<0 || !Number.isFinite(stats[i]) || stats[i]<0) return null;
    if (stats[i]===values[i]) return value;
    return values[i]>0 ? value*stats[i]/values[i] : null;
  };
  const base=scaled(crit,0);
  if (base==null) return null;
  const rows=[{name:'자치적',note:'치명 '+stats[0].toLocaleString('ko-KR'),value:base}];
  function add(name,note,value) {
    if (Number.isFinite(value) && value>0) rows.push({name,note,value});
  }
  add(d.passive.critName,'아크 패시브',d.passive.crit);
  if (d.passive.msToCrit>0) {
    const move=scaled(d.move,2);
    if (move==null) return null;
    add('기민함','이동 속도 환산',move*d.passive.msToCrit/100);
  }
  add('아드레날린','',d.adrenaline);
  const marks=d.marks.filter(m=>m.duration>0 && Number.isFinite(m.value) && m.value>0);
  if (marks.length) {
    const best=Math.max(...marks.map(m=>m.value));
    const names=new Set(marks.filter(m=>m.value===best).map(m=>m.name));
    add([...names].join(' / '),'치명타 저항 감소',best);
  }
  add('스트림 오브 엣지','',d.stream);
  for (const buff of d.buffs) if(buff.kind==='selfCrit') add(buff.name,'자신에게 적용',buff.value);
  const total=rows.reduce((sum,row)=>sum+row.value,0);
  const local=d.skills.filter(s=>!s.control && (s.forced || s.equalSecondHit || (Number.isFinite(s.crit)&&s.crit>0)));
  if(d.scope?.control && !local.some(s=>s.memberOf===d.scope.name)) local.push(d.scope);
  return {rows,local,rate:total};
}

export function dealerSettings(m) {
  const d=m.dealer;
  return {effect:-1,share:0,extra:d.passive.crit,critical:200+d.keen+d.passive.damage,rotation:100,fixed:0,
    uptime:100,moveExtra:d.passive.speed,moveCap:40,stream:0,
    shares:d.skills.map(()=>0),buffRates:d.buffs.map(()=>100)};
}

const valid=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max;
export function dealerCalculator(m,c) {
  const d=m.dealer;
  if (!valid(c.fixed,100)||!valid(c.uptime,100)||!valid(c.moveExtra,200)||!valid(c.moveCap,200)||!valid(c.stream,d.stream)||
      !Array.isArray(c.shares)||c.shares.length!==d.skills.length||!c.shares.every(x=>valid(x,100))||
      !Array.isArray(c.buffRates)||c.buffRates.length!==d.buffs.length||!c.buffRates.every(x=>valid(x,100))) return null;
  const share=c.shares.reduce((a,b)=>a+b,0);
  if (share+c.fixed>100+1e-8) return null;
  const rate=m.crit/m.values[0], speed=(d.move??0)/m.values[2];
  function value(stats,reduction) {
    // Repeated applications of one critical resistance debuff do not stack.
    let synergy=0, bonus=0, selfCrit=0;
    d.buffs.forEach((b,i)=>{
      const coverage=Math.min(1,b.duration/(b.cd*(1-reduction/100)))*c.buffRates[i]/100;
      if(b.kind==='crit') synergy=Math.max(synergy,b.value*coverage);
      else if(b.kind==='selfCrit') selfCrit+=b.value*coverage;
      else bonus+=b.value*coverage;
    });
    const movement=Math.min(c.moveCap,c.moveExtra+speed*stats[2]);
    const attack=(d.attackSpeed??0)*stats[2]/m.values[2];
    const crit=rate*stats[0]+c.extra+synergy+selfCrit+c.stream+speed*stats[2]*(d.passive.msToCrit||0)/100;
    const critical=c.critical+bonus+attack*(d.passive.asToDamage||0)/100;
    const hit=(skill={})=>{
      function at(add) {
        const chance=crit+add+(skill.crit||0);
        const perCrit=skill.perCrit??d.passive.perCrit??0;
        const factor=1+Math.min(skill.cap??d.passive.cap??Infinity,perCrit*chance)/100;
        const critDamage=critical+(skill.damage||0)+chance*(skill.critDamageRate||0)+
          (skill.specDamage||0)*(m.values[1]?stats[1]/m.values[1]:1);
        const params={critRate:chance,critDamage,critHitMultiplier:1+((d.passive.onCrit||0)+(skill.onCrit||0))/100};
        if (skill.equalSecondHit) {
          const first=expectedCriticalDamage(params).multiplier;
          const second=expectedCriticalDamage({...params,forcedCrit:true,critRateToDamage:perCrit}).multiplier;
          return (first+second)/2;
        }
        return factor*expectedCriticalDamage({...params,forcedCrit:!!skill.forced}).multiplier;
      }
      const plain=at(0);
      return plain+(at(d.adrenaline)-plain)*c.uptime/100;
    };
    const captain=1+d.captain*movement/10000;
    return {base:hit(),skills:d.skills.map(s=>hit(s)*(s.speed?
        (1+d.captain*Math.min(c.moveCap,movement+s.speed)/10000)/captain:1)),captain,
      crit:crit+d.adrenaline*c.uptime/100,critical,movement,synergy,bonus};
  }
  const current=value(m.values,m.cdr);
  return {current, evaluate(stats,reduction,frequency,special=1,byName) {
    const next=value(stats,reduction);
    // Shares are observed damage fractions, not raw skill coefficients.
    const common=next.base/current.base;
    const regular=1+(frequency-1)*c.rotation/100;
    const gated=1+(special-1)*c.rotation/100;
    let hit=common*(1-share/100);
    let weighted=common*((100-share-c.fixed)*regular+c.fixed)/100;
    for(let i=0;i<c.shares.length;i++) {
      const part=c.shares[i]/100*(next.skills[i]/current.skills[i]);
      hit+=part;
      const skill=d.skills[i];
      const own=byName?.get(skill.name);
      const multiplier=skill.fixedCycle?1:skill.separate?gated:own==null?regular:1+(own-1)*c.rotation/100;
      weighted+=part*multiplier;
    }
    return {hit,cycle:weighted/hit,captain:next.captain/current.captain};
  }};
}
