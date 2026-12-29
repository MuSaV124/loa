import { proficiency } from './part2-rules.js';

const pairs = {
  바드:[['천상의 연주',27,8],['음파 진동',24,6]],
  도화가:[['해그리기',27,8],['해우물',27,6]],
  홀리나이트:[['신의 분노',30,8],['천상의 축복',30,8]],
  발키리:[['숭고한 맹세',30,8],['숭고한 도약',30,8]]
};
const clean=x=>String(x??'').replace(/<[^>]*>|&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const read=(s,re)=>Number(clean(s).match(re)?.[1]??0);
const supportGem=s=>read(s?.DamageGem?.Tooltip,/지원 효과\s*([\d.]+)%/);
const round=x=>Math.round(x*10000)/10000;
function description(skill) {
  try {return clean(JSON.parse(skill.Tooltip).Element_005.value);}
  catch {return '';}
}

export function partyProfile(data,job) {
  if (!Object.hasOwn(pairs,job)) return null;
  const {arkPassive,profile,part2,arkGrid}=data;
  const skills=Array.isArray(data.skills)?data.skills:[];
  const styles=(arkPassive.Styles??[]).filter(x=>x.IsLearned).map(x=>clean(x.Tooltip)).join(' ');
  const effects=(arkGrid?.Effects??[]).map(x=>clean(x.Tooltip));
  for(const slot of arkGrid?.Slots??[]) {
    for(const [,point,line] of clean(slot.Tooltip).matchAll(/\[(\d+)P\]\s*([^[]+)/g)) {
      if (+point<=slot.Point && /^아군 (공격력|피해량) 강화 효과|^낙인력/.test(line)) effects.push(line.split('증가한다')[0]);
    }
  }
  const total=re=>round([styles,...effects].reduce((sum,x)=>sum+read(x,re),0));
  const attack=profile.Stats.find(x=>x.Type==='공격력');
  const base=read(attack?.Tooltip,/기본 공격력은\s*(\d+)/)||Number(attack?.Value)||1;
  const gem=skills.find(s=>/^(세레나데|신앙|음양) 스킬$/.test(s.Name));
  const mana=part2?.books?.find(x=>x.name==='마나의 흐름');
  const party={base,d1:base,d2:base,d3:base,delay:0,fixed:0,
    atk:total(/아군 공격력 강화 효과[가는]?\s*\+?([\d.]+)%/),
    brand:total(/낙인력[이가]?\s*\+?([\d.]+)%/),
    damage:round(total(/아군 피해량 강화 효과[가는]?\s*\+?([\d.]+)%/)+supportGem(gem)),
    passive:read(styles,/재사용 대기시간이\s*([\d.]+)%\s*감소하며,?\s*아군 공격력/),
    mana:read(mana?.description,/재사용 대기시간이 추가로\s*([\d.]+)%/),
    identityBase:10,brandBase:10,interval:0,active:0,skills:[]};
  function parse(s,fallback=0) {
    const tripod=(s?.Tripods??[]).filter(t=>t.IsSelected).map(t=>clean(t.Tooltip)).join(' ');
    const info=part2?.skills?.find(x=>x.name===s?.Name);
    const cd=Number(info?.api||info?.patch||fallback)-read(tripod,/재사용 대기시간이\s*([\d.]+)\s*초 감소/);
    return {cd,haste:read(s?.HasteGem?.Tooltip,/재사용 대기시간\s*([\d.]+)%/),tripod};
  }
  for(const [name,baseCd,time] of pairs[job]) {
    const s=skills.find(x=>x.Name?.endsWith(name));
    const desc=description(s);
    const {cd,haste,tripod}=parse(s,baseCd);
    const power=read(desc,/버프 시전자의 기본 공격력의\s*([\d.]+)%/);
    const duration=Number([...desc.split('버프 시전자')[0].matchAll(/([\d.]+)\s*초\s*(?:간|동안)/g)].at(-1)?.[1]);
    const extra=read(tripod,/기반한 공격력 증가 효과가\s*([\d.]+)%/);
    party.skills.push({name,cd,haste,time:duration||time,power:round((power||12)*(1+extra/100)),
      gem:supportGem(s),assumed:!power||!duration||/나만의 우물/.test(tripod)});
  }
  for(const s of skills) {
    const {cd,haste,tripod}=parse(s);
    const mark=tripod.match(/(?:([\d.]+)\s*초\s*간.{0,20}(?:낙인|빛의 흔적)|(?:낙인|빛의 흔적).{0,25}?([\d.]+)\s*초\s*간).{0,65}?(?:주는|받는) 피해(?:량)?가\s*([\d.]+)%\s*증가/);
    if (mark&&cd>0) {
      party.brandBase=Number(mark[3]);
      party.skills.push({name:s.Name,cd,haste,time:Number(mark[1]||mark[2])});
    }
  }
  if(party.skills.length===2) party.skills.push({name:'낙인 예시',cd:18,time:18,haste:0,assumed:true});
  return party;
}

// Each skill casts once per rotation, in sequence, with no stacking within a group.
export function cycle(p,cdr) {
  const factor=(1-cdr/100)*(1-p.passive/100)*(1-p.mana/100);
  const cooldowns=p.skills.map(s=>s.cd*(1-s.haste/100)*factor+p.delay);
  const group=(skills,cds)=>{
    const duration=skills.reduce((sum,s)=>sum+s.time,0);
    const period=Math.max(duration,...cds);
    return {coverage:duration/period,gap:period-duration};
  };
  return {cooldowns,attack:group(p.skills.slice(0,2),cooldowns.slice(0,2)),
    brand:group(p.skills.slice(2),cooldowns.slice(2))};
}

export function partyCalculator(model,config,plan,rates) {
  const p=config.party??model.party;
  const valid=(n,max=100,min=0)=>Number.isFinite(n)&&n>=min&&n<=max;
  if (!p||![p.base,p.d1,p.d2,p.d3].every(x=>valid(x,1e9,1))||
      ![p.atk,p.brand,p.damage].every(x=>valid(x,1000))||
      ![p.passive,p.mana].every(x=>valid(x,99))||
      ![p.fixed,p.delay,p.brandBase,p.identityBase].every(x=>valid(x))||
      !valid(p.interval,3600)||!valid(p.active,p.interval)||(!p.active!==!p.interval)||
      p.skills.length<3||p.skills.some((s,i)=>!valid(s.cd,600,0.01)||!valid(s.time,600,0.01)||!valid(s.haste,99)||
        (i<2&&(!valid(s.gem)||!valid(s.power))))) return null;
  const {values,cdr,points}=model;
  const cache=new Map();
  const get=reduction=>{
    if (!cache.has(reduction)) cache.set(reduction,cycle(p,reduction));
    return cache.get(reduction);
  };
  const current=get(cdr);
  const ratio=(p.base/p.d1+p.base/p.d2+p.base/p.d3)/3;
  const attacks=p.skills.slice(0,2);
  const duration=attacks[0].time+attacks[1].time;
  const power=(stats,mix)=>[
    ratio*attacks.reduce((sum,s)=>sum+s.time*s.power*(1+(p.atk+s.gem+proficiency(stats[3]).allyBuff)/100),0)/duration,
    (model.identity.unit?mix.base:p.identityBase)*(plan.projection.powerAt(stats[1])+mix.bonus)*(1+p.damage/100),
    p.brandBase*(1+p.brand/100)
  ];
  const factor=parts=>parts.reduce((v,x)=>v*(1+x/100),1);
  const strengths=power(values,plan.current);
  const reference=config.ceiling?[current.attack.coverage*100,p.interval?100*p.active/p.interval:100,current.brand.coverage*100]:rates;
  const contributions=strengths.map((x,i)=>x*reference[i]/100);
  const baseline=factor(contributions);
  const floors={attack:null,brand:null};
  for(let i=0;i<=16;i++){
    const swift=values[2]+(i-points[2])*config.step[2];
    const reduction=swift*cdr/values[2];
    if(swift<0||reduction>=100) continue;
    for(const key of Object.keys(floors)) if(floors[key]==null&&get(reduction)[key].gap===0) floors[key]=i;
  }
  function evaluate(stats,reduction,frequency) {
    const next=get(reduction);
    const coverage=(key,i)=>config.ceiling?100*next[key].coverage:
      Math.min(100,rates[i]*(next[key].coverage/current[key].coverage));
    const resource=frequency*plan.projection.gainAt(stats[1])/plan.projection.gainAt(values[1]);
    const gain=(1+(resource-1)*(1-p.fixed/100))*(plan.target.secondsPerUnit/plan.current.secondsPerUnit);
    const identity=config.ceiling&&!p.interval?100:Math.min(100,reference[1]*gain);
    const efficiencies=[coverage('attack',0),identity,coverage('brand',2)];
    const powers=power(stats,plan.target);
    const parts=powers.map((x,i)=>x*efficiencies[i]/100);
    const multiplier=factor(parts);
    return {parts,efficiencies,powers,multiplier,cycle:next,score:multiplier/baseline};
  }
  return {evaluate,details:{baseline,contributions,strengths,floors,current,reference}};
}
